import * as THREE from 'three';
import { DT } from '../sim/traffic';
import type { TimeName } from '../world/atmosphere';
import type { World } from '../world/world';
import { Cameras } from '../view/cameras';
import type { Pipeline } from '../view/pipeline';
import { TrafficView } from '../view/traffic';
import { Recorder, type Lens } from './recorder';
import { FRAME, findScene, framesOf, trafficOf, type Scene } from './scenes';

/** Plays the scenes of the finished film, frame by frame. */
export class Player {
  private readonly recorder: Recorder;
  constructor(private readonly world: World, private readonly pipe: Pipeline, private readonly camera: THREE.PerspectiveCamera, private readonly canvas: HTMLCanvasElement, private readonly light: (name: TimeName) => Promise<void>) { this.recorder = new Recorder(world, pipe, camera); }

  /** `early`: begins so many seconds before the scene, for its sound. */
  async open(s: Scene, early = 0) {
    const found = findScene(s); if (!found) throw new Error(`${s.name}: its moment never comes`);
    const { world, camera, recorder } = this, warmUp = Math.min(6, found.begins - early), sim = trafficOf(s);
    await this.light(s.time); this.pipe.exposure *= 2 ** (s.stops ?? 0);
    while (sim.time < found.begins - early - warmUp - DT / 2) sim.step();
    // the last seconds before the scene are played, so that smoke, windsocks and wheels are in full swing
    const view = new TrafficView(world, sim), frames = framesOf(s), plane = sim.planes.find((p) => p.id === found.id)!;
    for (let n = Math.round(warmUp / DT); n > 0; n--) { view.tick(); world.update(DT); }
    const cameras = s.window ? new Cameras(camera, this.canvas, world.stage, view) : null;
    if (cameras) { cameras.set('wing', plane, false); if (s.window!.side < 0) cameras.set('wing', plane, false); }
    let t = -early, n = 0, look = s.look({ t: 0, u: 0, w: view.where(plane), p: plane, sim });
    const focus = world.stage.focus, at = new THREE.Vector3(), eye = new THREE.Vector3();
    const move = (dt: number) => {
      t += dt; const u = t / s.seconds, w = view.where(plane);
      const line = s.line?.(u) ?? 1.1; world.setLineWeight(line, clamp01((line - 1.2) / 1));
      if (cameras) { cameras.update(dt); return; }
      look = s.look({ t, u, w, p: plane, sim });
      if (look.inside) view.setVisible(plane, false);
      camera.position.set(...look.eye); camera.up.set(...(look.up ?? [0, 1, 0])); camera.lookAt(...look.at); if (look.inside) camera.rotateZ(-w.roll);
      camera.fov = look.fov; camera.near = look.eye[1] > 200 ? 40 : look.inside ? 1 : 0.6; camera.updateProjectionMatrix();
      if (s.shadow) { focus.center.set(...s.shadow.center); focus.radius = s.shadow.radius; focus.height = s.shadow.height; }
      else { focus.center.set(w.x, w.y < 60 ? w.y * 0.4 : w.y, w.z); focus.radius = 68 + Math.min(40, w.y); focus.height = 36 + Math.min(60, w.y); }
    };
    const lens = (): Lens => {
      const w = view.where(plane), open = cameras ? 0 : look.open ?? 0, to = look.focus;
      if (to) at.set(...to); else { const f = plane.spec.wheelbase * 0.45; at.set(w.x + Math.cos(w.heading) * f, w.y + 6, w.z + Math.sin(w.heading) * f); }
      return { aperture: open, distance: Math.max(3, eye.copy(camera.position).distanceTo(at)) };
    };
    recorder.cut();
    return {
      frames, plane, sim, view, camera,
      get at() { return n * FRAME; },
      /** Draws the next frame. */
      async frame(samples: number) { n++; await recorder.frame(view, move, lens, samples, s.shutter); },
      /** Moves on by one frame without drawing. */
      skip() { n++; recorder.step(view, move); world.update(DT); },
      close() { view.setVisible(plane, true); cameras?.set('fixed'); },
    };
  }
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

import * as THREE from 'three';
import { Atmosphere, TIMES, type TimeOfDay } from './atmosphere';
import { createBuildings } from './buildings';
import { createGround } from './ground';
import { createLights } from './lights';
import { createMarkings } from './markings';
import { mixPalette } from './palette';
import { createHills, createTrees } from './scenery';
import { bakeGroundOcclusion } from '../view/occlusion';
import type { Stage } from '../view/pipeline';
import { createNarrowbody, type Aircraft, type AircraftPose } from '../aircraft/narrowbody';
import { STANDS } from '../sim/layout';

/** Aircraft are drawn slightly larger than life so they read well from above. */
export const PLANE_SCALE = 1.25;
const AO_SIZE = 56;

export interface Placed { craft: Aircraft; /** Heading in radians, 0 = to the right, growing clockwise from above. */ heading: number }
export interface World {
  stage: Stage;
  planes: Placed[];
  setTime(name: keyof typeof TIMES): TimeOfDay;
  setSketchColours(k: number): void;
  /** Puts aircraft i on the ground plan. y is the height of the main wheels. */
  place(i: number, x: number, z: number, heading: number, y?: number, pitch?: number, roll?: number, pose?: Partial<AircraftPose>): void;
  /** Thinnest a painted line may look, in pixels. `bold` keeps far lines at full strength, as on the drawing. */
  setLineWeight(px: number, bold?: boolean): void;
  update(dt: number): void;
}

export async function createWorld(renderer: THREE.WebGLRenderer, base: string, planeCount: number, progress: (s: string) => void): Promise<World> {
  const scene = new THREE.Scene();
  const atmosphere = new Atmosphere(renderer, scene);
  progress('Loading sky and ground photos');
  const [, ground, trees] = await Promise.all([atmosphere.load(base, ['day', 'sunset', 'dusk']), createGround(renderer, base), createTrees(base)]);
  progress('Building the airport');
  const marks = createMarkings(ground.noise);
  const lights = createLights();
  const buildings = createBuildings();
  const hills = createHills();
  scene.add(ground.mesh, marks.mesh, lights.group, buildings.group, hills, trees);
  await new Promise((r) => setTimeout(r, 0));
  progress('Building the aircraft');
  const first = createNarrowbody();
  const planes: Placed[] = [];
  for (let i = 0; i < planeCount; i++) {
    const craft = i === 0 ? first : createNarrowbody();
    craft.root.scale.setScalar(PLANE_SCALE);
    scene.add(craft.root);
    planes.push({ craft, heading: 0 });
  }
  progress('Shading');
  const g = ground.uniforms;
  const rect = [-1290, -970, 770, -470] as const;
  g.uAO!.value = bakeGroundOcclusion(renderer, buildings.group, rect, 2048, 512, 60);
  g.uAORect!.value.set(rect[0], rect[1], 1 / (rect[2] - rect[0]), 1 / (rect[3] - rect[1]));
  g.uAOOn!.value = 1;
  const r0 = first.root;
  r0.scale.setScalar(1);
  r0.updateMatrixWorld(true);
  const h = AO_SIZE / 2;
  const hidden: THREE.Object3D[] = [];
  r0.traverse((o) => { if (o.userData.lamps && o.visible) { o.visible = false; hidden.push(o); } });
  g.uPlaneAO!.value = bakeGroundOcclusion(renderer, r0, [-h, -h, h, h], 512, 512, 14);
  for (const o of hidden) o.visible = true;
  r0.scale.setScalar(PLANE_SCALE);

  const setSketchColours = (k: number) => { const p = mixPalette(k); ground.setPalette(p); marks.setPalette(p); };
  setSketchColours(0);
  const stage: Stage = {
    scene, atmosphere, ground,
    notReflected: [ground.mesh, marks.mesh, atmosphere.dome, trees, hills],
    pixelScaled: [marks.uniforms, lights.uniforms, ...planes.map((p) => p.craft.lamps)],
    focus: { center: new THREE.Vector3(), radius: 100, height: 40 },
  };
  const slots = g.uPlane!.value as THREE.Vector4[], ks = g.uPlaneK!.value as THREE.Vector2[];
  const world: World = {
    stage, planes, setSketchColours,
    setTime(name) {
      const t = TIMES[name];
      atmosphere.set(t);
      g.uWet!.value = t.wet; marks.uniforms.uWet!.value = t.wet;
      buildings.uniforms.uIndoor!.value = name === 'day' ? 0.35 : name === 'sunset' ? 1.1 : 0.32;
      return t;
    },
    place(i, x, z, heading, y = 0, pitch = 0, roll = 0, pose = {}) {
      const p = planes[i]!;
      p.heading = heading;
      p.craft.root.position.set(x, y, z);
      p.craft.root.rotation.y = -heading;
      p.craft.body.rotation.set(roll, 0, pitch, 'ZXY');
      p.craft.setPose(pose);
      p.craft.root.visible = true;
      if (i < 8) { slots[i]!.set(x, z, Math.cos(heading), Math.sin(heading)); ks[i]!.set(Math.exp(-y / 5), AO_SIZE * PLANE_SCALE); }
    },
    setLineWeight(px, bold = false) { marks.uniforms.uMinPx!.value = px; marks.uniforms.uFade!.value = bold ? 0.04 : 0.32; },
    update(dt) { for (const p of planes) p.craft.update(dt); },
  };
  // park the spare aircraft at the gates, nose towards the terminal
  const gates = STANDS.filter((s) => s.kind === 'passenger');
  planes.forEach((_, i) => { if (i > 0 && gates[i - 1]) parkAt(world, i, gates[i - 1]!.x, gates[i - 1]!.stopZ); });
  return world;
}

/** Distance from the main wheels to the nose wheel. */
export const WHEELBASE = 12.64 * PLANE_SCALE;
export function parkAt(w: World, i: number, x: number, stopZ: number): void {
  w.place(i, x, stopZ + WHEELBASE, -Math.PI / 2, 0, 0, 0, { gear: 1, flaps: 0, lights: 0.4, landing: 0, fan: 0 });
}

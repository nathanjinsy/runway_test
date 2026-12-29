import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Plane } from '../sim/plane';
import type { Stand } from '../sim/layout';
import { SHOTS, type Shot } from '../film/shots';
import { papiX } from '../sim/layout';
import { Director, leftToStand, nextAtGate, nextOnRunway, type Cut, type Kind } from './director';
import type { Stage } from './pipeline';
import { atCrews, atRescue, atStand, besideRunway, onTower } from './spots';
import type { TrafficView } from './traffic';
import { WindowFrame } from './window';

export type Mode = 'auto' | 'sketch' | Kind | 'fixed';
const UP = new THREE.Vector3(0, 1, 0), DEG = Math.PI / 180;

/**
 * Moves the live camera. With `auto` a director picks picture after picture; every other mode stays until the viewer
 * chooses again. The mouse turns the view and its wheel zooms, everywhere.
 */
export class Cameras {
  mode: Mode = 'fixed';
  /** What is shown right now; differs from `mode` only while the director is at work. */
  kind: Kind | 'sketch' | 'fixed' = 'fixed';
  plane: Plane | null = null;
  /** Which of several angles. */
  angle = 0;
  readonly director: Director;
  /** Called just before the picture jumps, so that the old one can fade out. `soft` is false for the director's cuts. */
  onCut: (soft: boolean) => void = () => {};
  private readonly orbit: OrbitControls;
  private readonly frame = new WindowFrame();
  private yaw = 0;
  /** Field of view from the cockpit in degrees; the mouse wheel zooms like binoculars. */
  private zoom = 40;
  /** The viewer looks aside or closer than the camera would by itself. */
  private aside = { yaw: 0, pitch: 0, near: 1 };
  private readonly eye = new THREE.Vector3(); private readonly aim = new THREE.Vector3(); private fresh = true;
  private stand: Stand | null = null;
  private landing = false;
  private clock = 0;
  private lost = 0;

  constructor(readonly camera: THREE.PerspectiveCamera, canvas: HTMLElement, private stage: Stage, private traffic: TrafficView) {
    this.director = new Director(traffic.sim);
    stage.scene.add(this.frame.mesh); stage.notReflected.push(this.frame.mesh);
    const o = this.orbit = new OrbitControls(camera, canvas);
    o.maxPolarAngle = Math.PI * 0.6; // may look slightly upwards; update() keeps the camera above the ground
    o.enableDamping = true; o.zoomToCursor = false; o.screenSpacePanning = false; o.maxDistance = 9000; o.minDistance = 8;
    let down: { x: number; y: number } | null = null;
    canvas.addEventListener('pointerdown', (e) => { if (!this.orbit.enabled) { down = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); } });
    canvas.addEventListener('pointermove', (e) => {
      if (!down || this.orbit.enabled) return;
      const k = (this.camera.fov * DEG) / canvas.clientHeight;
      this.aside.yaw = clamp(this.aside.yaw - (e.clientX - down.x) * k, -2.6, 2.6); this.aside.pitch = clamp(this.aside.pitch + (e.clientY - down.y) * k, -0.7, 0.7);
      down = { x: e.clientX, y: e.clientY };
    });
    for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { down = null; });
    canvas.addEventListener('wheel', (e) => {
      if (this.orbit.enabled) return;
      e.preventDefault();
      const k = Math.exp(e.deltaY * 0.0012);
      if (this.kind === 'pilot') this.zoom = clamp(this.zoom * k, 4, 62); else this.aside.near = clamp(this.aside.near * k, 0.12, 2.2);
    }, { passive: false });
  }

  // ---- what the viewer chooses

  /** Changes the camera. Choosing the same one again gives the next angle. */
  set(mode: Mode, plane: Plane | null = this.plane, soft = true) {
    const again = mode === this.mode && plane === this.plane;
    this.onCut(soft);
    this.mode = mode;
    if (mode === 'auto') { const c = this.director.skip() ?? this.director.now; this.show(c); return; }
    if (mode === 'fixed') { this.leave(); return; }
    this.angle = again ? this.angle + 1 : 0;
    if (mode === 'sketch') this.sketch(); else this.show({ kind: mode, plane: this.suits(mode, plane), angle: this.angle });
  }
  /** Follows another aircraft, keeping the kind of camera if it shows aircraft. */
  choose(plane: Plane) { this.set(this.mode === 'auto' || this.mode === 'sketch' || this.mode === 'air' || this.mode === 'fixed' || this.mode === 'tower' ? (this.mode === 'tower' ? 'tower' : 'follow') : this.suits(this.mode, plane) === plane ? this.mode : 'follow', plane); }
  /** The aircraft before or after the present one. */
  step(way: 1 | -1) { const l = this.worth(); if (!l.length) return; const i = l.indexOf(this.plane!); this.choose(l[(i < 0 ? 0 : i + way + l.length) % l.length]!); }
  /** All aircraft in a sensible order: in the air and on a runway first. */
  worth(): Plane[] { const near = (p: Plane) => (p.phase === 'parked' ? 2 : p.landing > 0.9 ? 0 : 1); return this.traffic.sim.planes.filter((p) => p.phase !== 'gone').sort((a, b) => near(a) - near(b) || a.id - b.id); }

  follow(plane: Plane) { this.set('follow', plane); }
  pilot(plane: Plane) { this.set('pilot', plane); }

  /** A prepared viewpoint, for checks and the film. */
  fixed(shot: Shot) {
    this.leave();
    this.mode = this.kind = 'fixed';
    this.camera.fov = shot.fov; this.camera.up.set(0, 1, 0);
    this.camera.position.set(...shot.position); this.orbit.target.set(...shot.target); this.orbit.enabled = true; this.orbit.enableRotate = true;
    this.near(shot.position[1] > 200 ? 40 : 0.6);
    this.focus(shot.shadow.center, shot.shadow.radius, shot.shadow.height);
    this.camera.updateProjectionMatrix();
  }

  /** The best aircraft for a kind of camera: the one chosen, if it can be shown from there. */
  private suits(kind: Kind, p: Plane | null): Plane | null {
    const { sim } = this.traffic, here = p && p.phase !== 'gone' ? p : null;
    if (kind === 'air' || kind === 'crew' || kind === 'rescue') return here;
    if (kind === 'runway') return here && nextOnRunway(sim) && ['approach', 'flare', 'rollout', 'line-up', 'take-off', 'climb'].includes(here.phase) ? here : nextOnRunway(sim) ?? here;
    if (kind === 'gate') return here && (here.stand && (['parked', 'pushback', 'tow-in', 'start-up'].includes(here.phase) || leftToStand(here) < 400)) ? here : nextAtGate(sim) ?? here;
    if (kind === 'pilot' || kind === 'follow' || kind === 'tower') return here ?? this.worth()[0] ?? null;
    // cabin windows: not in freighters
    return here && here.spec.stand === 'passenger' ? here : this.worth().find((q) => q.spec.stand === 'passenger') ?? null;
  }

  // ---- how it is shown

  private leave() {
    if (this.kind === 'pilot' && this.plane) this.traffic.setVisible(this.plane, true);
    this.frame.mesh.visible = false; this.camera.up.set(0, 1, 0);
    this.orbit.enableRotate = true; this.orbit.mouseButtons.LEFT = THREE.MOUSE.ROTATE; this.orbit.autoRotate = false;
    this.aside.yaw = this.aside.pitch = 0; this.aside.near = 1; this.fresh = true; this.lost = 0;
  }
  private show(c: Cut) {
    this.leave();
    const kind: Kind = c.plane || c.kind === 'air' || c.kind === 'crew' || c.kind === 'rescue' ? c.kind : 'air';
    this.kind = kind; this.angle = c.angle; if (c.plane) this.plane = c.plane;
    const p = this.plane;
    if (kind === 'air') {
      const from = AIR[c.angle % AIR.length]!;
      this.camera.fov = 30; this.camera.position.set(...from[0]); this.orbit.target.set(...from[1]); this.orbit.enabled = true; this.near(40);
      this.orbit.autoRotate = this.mode === 'auto'; this.orbit.autoRotateSpeed = c.angle % 2 ? 0.28 : -0.28;
      this.focus([60, 0, -100], 1500, 80);
    } else if (kind === 'follow') {
      const w = this.traffic.where(p!), side = (p!.id + c.angle) % 2 ? 1 : -1, front = c.angle % 4 > 1;
      this.yaw = w.heading; this.orbit.target.set(w.x, w.y + 6, w.z); this.orbit.enabled = true;
      // behind and to one side, or ahead of it
      const a = w.heading + (front ? side * 0.52 : Math.PI - side * 0.62), far = p!.spec.length * 1.62 * (front ? 1.05 : 1);
      this.camera.position.set(w.x + Math.cos(a) * far, w.y + (front ? 6 : 21), w.z + Math.sin(a) * far);
      this.camera.fov = 34; this.near(0.6);
    } else {
      this.orbit.enabled = false;
      if (kind === 'pilot') { this.zoom = 40; this.camera.fov = 40; this.near(1); }
      else if (kind === 'gate') { this.stand = p!.phase === 'pushback' || p!.phase === 'start-up' ? this.traffic.sim.tugs.find((t) => t.plane === p)?.stand ?? p!.stand : p!.stand; this.near(0.6); }
      else if (kind === 'crew') { this.eye.set(...atCrews(c.angle)); this.near(0.6); }
      else if (kind === 'rescue') { const t = this.traffic.sim.rescue.trucks[0]!; this.eye.set(...atRescue(t.x, t.z, this.traffic.sim.scenario?.star ?? null)); this.near(0.6); }
      else if (kind === 'runway') { this.eye.set(...besideRunway(p!, c.angle)); this.near(0.6); }
      else if (kind === 'wing') { this.camera.fov = 52; this.near(0.35); this.frame.mesh.visible = true; }
      else this.near(0.6);
    }
    this.camera.updateProjectionMatrix();
  }
  /** Straight down on the whole airport, framed like Nathan's drawing. */
  private sketch() {
    this.leave();
    this.kind = 'sketch';
    const s = SHOTS.sketch!, half = Math.tan((s.fov * DEG) / 2) * s.position[1], wide = half * s.aspect;
    // the whole drawing has to fit into the window, above the control bar
    const high = Math.max(half * 1.19, wide / this.camera.aspect), down = Math.min(half * 0.19, Math.max(0, high - half)), [x, y, z] = s.position;
    this.camera.fov = 2 * Math.atan(high / y) / DEG;
    this.camera.position.set(x, y, z + down); this.orbit.target.set(s.target[0], 0, s.target[2] + down); this.orbit.enabled = true; this.orbit.enableRotate = false; this.orbit.mouseButtons.LEFT = THREE.MOUSE.PAN;
    this.near(40); this.focus(s.shadow.center, s.shadow.radius, s.shadow.height);
    this.camera.updateProjectionMatrix();
  }
  private near(n: number) { if (this.camera.near !== n) { this.camera.near = n; this.camera.updateProjectionMatrix(); } }
  private focus(c: readonly number[], radius: number, height: number) { const f = this.stage.focus; f.center.set(c[0]!, c[1]!, c[2]!); f.radius = radius; f.height = height; }

  update(dt: number) {
    this.clock += dt;
    if (this.mode === 'auto') { const c = this.director.update(dt); if (c) { this.onCut(false); this.show(c); } }
    else if (this.kind !== 'fixed' && this.kind !== 'sketch' && this.kind !== 'air' && this.kind !== 'crew' && this.kind !== 'rescue') {
      // the aircraft has left, or there is nothing more to see from here: on to the next one
      const p = this.plane, over = !p || p.phase === 'gone' || (this.kind === 'runway' && (p.phase === 'climb' ? p.y > 420 : p.phase === 'taxi-in' || p.phase === 'parked')) || (this.kind === 'gate' && (p.phase === 'taxi-out' || p.phase === 'line-up'));
      this.lost = over ? this.lost + dt : 0;
      if (over && (this.lost > 2.5 || p?.phase === 'gone')) { const n = this.suits(this.kind, null); if (n && n !== p) { this.onCut(true); this.show({ kind: this.kind, plane: n, angle: this.angle }); } else if (p?.phase === 'gone') this.set('air', null); }
    }
    const p = this.plane, cam = this.camera;
    if (this.kind === 'pilot' && p) {
      this.traffic.setVisible(p, false);
      if (this.landing && p.phase !== 'approach') this.zoom = Math.max(this.zoom, 40); // put the binoculars away
      this.landing = p.phase === 'approach';
      cam.fov += (this.zoom - cam.fov) * Math.min(1, dt * 7); cam.updateProjectionMatrix();
      this.aimFromCockpit(p); this.turnAside();
    } else if (this.kind === 'wing' && p) this.fromWindow(p);
    else if (this.kind === 'follow' && p) this.alongside(p, dt);
    else if ((this.kind === 'tower' || this.kind === 'runway' || this.kind === 'gate') && p) this.watch(p, dt);
    else if (this.kind === 'crew' || this.kind === 'rescue') this.onGround(dt);
    else {
      this.orbit.update(); this.keepInside();
    }
    if (this.orbit.enabled) {
      cam.position.y = Math.max(1.2, cam.position.y);
      if (this.kind !== 'follow') this.near(cam.position.y > 200 ? 40 : 0.6);
    }
  }
  /** Nobody gets lost far outside. */
  private keepInside() {
    const t = this.orbit.target, x = clamp(t.x, -5000, 5000), z = clamp(t.z, -5000, 5000), y = clamp(t.y, 0, 400);
    if (x !== t.x || z !== t.z || y !== t.y) { this.camera.position.add(V.set(x - t.x, y - t.y, z - t.z)); t.set(x, y, z); }
    if (this.kind === 'air' || this.kind === 'sketch') { const d = this.camera.position.distanceTo(t), r = Math.min(1500, Math.max(110, d * 0.6)); if (d < 1300) this.focus([t.x, 0, t.z], r, 80); }
  }

  /** Flies along with an aircraft; the mouse turns round it. */
  private alongside(p: Plane, dt: number) {
    const w = this.traffic.where(p), t = this.orbit.target;
    V.set(w.x - t.x, w.y + 6 - t.y, w.z - t.z); t.add(V); this.camera.position.add(V);
    // swing round with the aircraft in turns, a little behind it
    let turn = w.heading - this.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 0.8);
    this.yaw += turn;
    const drift = this.mode === 'auto' ? dt * 0.022 * (this.angle % 2 ? 1 : -1) : 0;
    this.camera.position.sub(t).applyAxisAngle(UP, -turn + drift).add(t);
    this.orbit.update();
    const f = this.stage.focus;
    f.center.set(w.x, w.y < 60 ? w.y * 0.4 : w.y, w.z); f.radius = w.y < 60 ? 62 + w.y : 60; f.height = 34 + Math.min(60, w.y);
  }

  /** Stands still and follows the aircraft through a long lens, like somebody with a camera on a stand. */
  private watch(p: Plane, dt: number) {
    const w = this.traffic.where(p), len = p.spec.length, cam = this.camera, ahead = (p.spec.wheelbase + p.spec.overhang) - len / 2;
    A.set(w.x + Math.cos(w.heading) * ahead, w.y + 6.5, w.z + Math.sin(w.heading) * ahead); // middle of the body
    if (this.kind === 'tower') this.eye.set(...onTower(w.x, w.z));
    let share = this.kind === 'tower' ? 0.42 : 0.62; // part of the picture's width that the aircraft fills
    if (this.kind === 'gate' && this.stand) {
      const s = atStand(this.stand, this.angle); this.eye.set(...s.eye);
      // the empty stand while the aircraft is still far away
      const off = Math.hypot(A.x - s.look[0], A.z - s.look[2]), stay = p.phase === 'taxi-in' ? THREE.MathUtils.smoothstep(off, 60, 240) * 0.6 : 0.6 * (1 - THREE.MathUtils.smoothstep(off, 15, 60)); V.set(...s.look); A.lerp(V, stay); share = 0.66;
    }
    const d = Math.max(20, this.eye.distanceTo(A)), wide = 2 * Math.atan((len / share / 2) / d), fov = clamp((2 * Math.atan(Math.tan(wide / 2) / cam.aspect)) / DEG, 3.2, this.kind === 'gate' ? 46 : 40) * this.aside.near;
    if (this.fresh) { this.aim.copy(A); cam.fov = clamp(fov, 1.5, 70); this.fresh = false; }
    else {
      // a person needs a moment to follow, and zooms slowly
      const moved = this.aim.distanceTo(A), k = 1 - Math.exp(-dt * (this.kind === 'tower' ? 5 : 7)); this.aim.lerp(A, moved > 400 ? 1 : k);
      cam.fov += (clamp(fov, 1.5, 70) - cam.fov) * (1 - Math.exp(-dt * 1.8));
    }
    cam.position.copy(this.eye); cam.up.set(0, 1, 0); cam.lookAt(this.aim);
    this.sway(this.kind === 'tower' ? 0.5 : 1); this.turnAside(); cam.updateProjectionMatrix();
    const f = this.stage.focus;
    if (this.kind === 'gate' && this.stand) { f.center.set(this.stand.x, 0, this.stand.stopZ + 24); f.radius = 78; f.height = 34; if (this.stand.way) f.center.set(A.x, 0, A.z); }
    else { f.center.set(w.x, w.y < 60 ? w.y * 0.4 : w.y, w.z); f.radius = 64 + Math.min(40, w.y); f.height = 34 + Math.min(60, w.y); }
  }
  /** Watches the teams at their station, or the fire trucks at work. */
  private onGround(dt: number) {
    const { sim } = this.traffic, cam = this.camera; let long = 12, high = 1.8;
    if (this.kind === 'crew') {
      const v = this.angle % 3 ? undefined : sim.yard.leaving;
      if (v && v.state === 'out') A.set(v.x, high, v.z); else if (v) { A.set(-171, 1.6, -719); long = 24; } else { A.set(this.angle % 3 ? -178 : -163, high, this.angle % 3 ? -704 : -718); long = this.angle % 3 === 2 ? 170 : this.angle % 3 ? 92 : 34; }
    } else {
      const r = sim.rescue, star = sim.scenario?.star ?? null, t = r.trucks[0]!; high = 3;
      const [x, y, z] = atRescue(t.x, t.z, star);
      if (Math.hypot(this.eye.x - x, this.eye.z - z) > 1) { this.onCut(false); this.eye.set(x, y, z); this.fresh = true; }
      if (z > 0 && star?.phase === 'stopped') { const w = this.traffic.where(star); A.set(w.x - Math.cos(w.heading) * 4, 4, w.z); long = 62; } else { A.set(t.x + Math.cos(t.heading) * 5, high, t.z + Math.sin(t.heading) * 5); long = r.state === 'alarm' ? 46 : r.state === 'standby' ? 56 : 27; if (r.state === 'standby') A.set(-655, 4, -112); }
    }
    const d = Math.max(8, this.eye.distanceTo(A)), wide = 2 * Math.atan(long / 0.62 / 2 / d), fov = clamp((2 * Math.atan(Math.tan(wide / 2) / cam.aspect)) / DEG, 5, 46) * this.aside.near;
    if (this.fresh) { this.aim.copy(A); cam.fov = fov; this.fresh = false; } else { this.aim.lerp(A, 1 - Math.exp(-dt * 4)); cam.fov += (clamp(fov, 1.5, 70) - cam.fov) * (1 - Math.exp(-dt * 1.4)); }
    cam.position.copy(this.eye); cam.up.set(0, 1, 0); cam.lookAt(this.aim); this.sway(1); this.turnAside(); cam.updateProjectionMatrix();
    this.focus([A.x, 0, A.z], Math.max(46, long * 0.9), 30);
  }
  /** Tiny movements of a hand-held camera; the longer the lens, the smaller the angle. */
  private sway(k: number) { const t = this.clock, a = this.camera.fov * DEG * 0.0045 * k; this.camera.rotateY(a * (Math.sin(t * 0.83) + 0.6 * Math.sin(t * 1.91 + 1) + 0.25 * Math.sin(t * 4.3 + 2))); this.camera.rotateX(a * (Math.sin(t * 0.67 + 2) + 0.5 * Math.sin(t * 2.23) + 0.2 * Math.sin(t * 5.1 + 1))); }
  private turnAside() { const { yaw, pitch } = this.aside; if (yaw || pitch) { this.camera.rotateOnWorldAxis(UP, yaw); this.camera.rotateX(pitch); } }

  /** Out of a cabin window behind the wing. */
  private fromWindow(p: Plane) {
    const craft = this.traffic.craftOf(p); if (!craft) return;
    const d = craft.def, side = this.angle % 2 ? -1 : 1, cam = this.camera, w = d.paint.windows, s = d.main + 4.6 * (d.body.length / 44.5);
    craft.root.updateMatrixWorld(true);
    const y = d.yc + (w?.y ?? 0.4) + 0.02, half = d.body.half(s), out = Math.sqrt(Math.max(0, 1 - (((w?.y ?? 0.4) / (d.body.top(s) || 1)) ** 2))) * half + 0.12;
    A.set(d.main - s, y, side * out).applyMatrix4(craft.body.matrixWorld);
    V.set(d.main - s + 7.5, y - 0.9, side * (out + 10.4)).applyMatrix4(craft.body.matrixWorld);
    cam.up.set(0, 1, 0).transformDirection(craft.body.matrixWorld); cam.position.copy(A); cam.lookAt(V);
    cam.fov = clamp(52 * this.aside.near, 12, 74); this.turnAside(); cam.updateProjectionMatrix();
    this.frame.update(cam, w !== null, side);
    // only the wing on this side needs sharp shadows
    V.set(d.main - s + 5, d.yc * 0.8, side * d.wing.stations[d.wing.stations.length - 1]![0] * 0.5).applyMatrix4(craft.body.matrixWorld);
    this.focus([V.x, V.y, V.z], p.spec.span * 0.36, 26);
  }

  /** Puts a camera at the pilot's eyes. */
  aimFromCockpit(p: Plane, camera = this.camera) {
    const w = this.traffic.where(p), [ahead, up] = p.spec.eye, f = this.stage.focus;
    const c = Math.cos(w.heading), s = Math.sin(w.heading), cp = Math.cos(w.pitch), sp = Math.sin(w.pitch);
    camera.position.set(w.x + c * (ahead * cp - up * sp), w.y + ahead * sp + up * cp, w.z + s * (ahead * cp - up * sp));
    let look = w.pitch - 0.075; // pilots look a little below the nose
    if (p.phase === 'approach' && p.route) {
      // through binoculars, straight at the PAPI lights
      const lights = Math.atan2(-camera.position.y, Math.max(300, Math.abs(papiX(p.route.runway, p.dir) - camera.position.x)));
      look += (lights - look) * THREE.MathUtils.smoothstep(40 - camera.fov, 4, 22);
    }
    camera.up.set(0, 1, 0);
    camera.lookAt(camera.position.x + c * Math.cos(look), camera.position.y + Math.sin(look), camera.position.z + s * Math.cos(look));
    camera.rotateZ(-w.roll);
    f.center.set(w.x + c * 160, 0, w.z + s * 160); f.radius = 190; f.height = 40;
  }
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const V = new THREE.Vector3(), A = new THREE.Vector3();
/** Views of the whole airport: from, and to. */
const AIR: readonly (readonly [readonly [number, number, number], readonly [number, number, number]])[] = [
  [[-1080, 330, 1330], [70, 10, -120]], [[1420, 300, 900], [80, 0, -200]], [[-1500, 210, -120], [0, 0, 60]], [[240, 520, -1750], [120, 0, 40]],
];

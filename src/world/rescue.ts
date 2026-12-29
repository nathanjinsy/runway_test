import * as THREE from 'three';
import type { Flock } from '../sim/birds';
import { BUILDINGS, FIRE_BAYS } from '../sim/layout';
import { wrapAngle } from '../sim/path';
import type { Rescue } from '../sim/rescue';
import { Shape, bar, box, prism, type Finish, type Fleet } from './parts';

/** The fire trucks with their crew, the doors of their station, and the geese. Vehicles and people are life size in metres, as in vehicles.ts. */
const K = 1.25;
// yellow-green can be seen best of all colours, by day and by night, so the FAA asks for it on fire trucks of airports
const LIME = '#c4d822', SILVER = '#b9bfc2', DARK = '#1b1d20', RUBBER = '#141416', GLASS = '#0d151a', WHITE = '#eceeec', RED = '#c01a16';
const PAINT: Finish = { rough: 0.28, metal: 0.05 }, MATT: Finish = { rough: 0.85 }, METAL: Finish = { rough: 0.35, metal: 0.8 }, PANE: Finish = { rough: 0.05 };

/** A crash tender with six driven wheels: origin on the ground below the middle of the two rear axles, front along +X. */
function striker(): [Shape, Shape] {
  const s = new Shape(), f = new Shape(), w = 3.05, h = w / 2;
  s.add(box(2.6, 0.95, 0, 10.4, 0.5, 1.3), DARK, MATT);
  for (const x of [-0.85, 0.85, 6.55]) for (const k of [-1, 1]) {
    s.add(new THREE.CylinderGeometry(0.7, 0.7, 0.46, 22).rotateX(Math.PI / 2).translate(x, 0.7, k * 1.24), RUBBER, MATT);
    s.add(new THREE.CylinderGeometry(0.36, 0.33, 0.48, 14).rotateX(Math.PI / 2).translate(x, 0.7, k * 1.25), SILVER, { rough: 0.4, metal: 0.6 });
    s.add(box(x, 1.5, k * 1.42, 1.75, 0.12, 0.34, 0.05), DARK, MATT);
  }
  // body with roller shutters, a red and white reflecting band, and the engine at the rear
  s.add(prism([[-2.75, 1.25], [-1.85, 1.0], [-1.85, 1.55], [1.85, 1.55], [1.85, 0.95], [5.45, 0.95], [5.45, 3.35], [-2.5, 3.35], [-2.75, 3.0]], w), LIME, PAINT);
  for (const k of [-1, 1]) {
    for (const [x, long] of [[2.75, 1.45], [4.4, 1.55]] as const) { s.add(box(x, 2.25, k * (h + 0.005), long, 1.75, 0.03, 0), SILVER, METAL); for (let y = 1.5; y < 3.1; y += 0.16) s.add(box(x, y, k * (h + 0.022), long, 0.02, 0.012, 0), '#8f969a', METAL); }
    s.add(box(-0.3, 2.45, k * (h + 0.005), 3.6, 1.1, 0.03, 0), '#aebf1c', PAINT); for (let i = 0; i < 5; i++) s.add(box(-1.6 + i * 0.62, 2.45, k * (h + 0.02), 0.42, 0.8, 0.02, 0), '#7f8a24', MATT);
    s.add(box(1.4, 1.78, k * (h + 0.018), 8.0, 0.2, 0.025, 0), WHITE, { rough: 0.25, glow: 0.12 }); s.add(box(1.4, 1.62, k * (h + 0.018), 8.0, 0.09, 0.025, 0), RED, { rough: 0.3, glow: 0.08 });
    s.add(bar([-2.3, 3.45, k * 1.3], [5.2, 3.45, k * 1.3], 0.035, 6), SILVER, METAL);
  }
  for (let i = 0; i < 6; i++) s.add(box(-2.77, 2.2, -1.25 + i * 0.5, 0.03, 1.5, 0.46, 0), i % 2 ? RED : WHITE, { rough: 0.3, glow: 0.1 });
  // cab: one huge curved windscreen, so that the crew sees the whole aircraft
  s.add(prism([[5.45, 0.95], [8.75, 0.95], [9.2, 1.25], [9.25, 1.62], [9.0, 1.72], [8.2, 3.3], [7.85, 3.48], [5.45, 3.48]], w), LIME, PAINT);
  s.add(prism([[9.035, 1.78], [8.24, 3.32], [8.14, 3.32], [8.92, 1.78]], w - 0.3), GLASS, PANE);
  for (const k of [-1, 1]) {
    s.add(prism([[7.15, 1.75], [8.88, 1.75], [8.14, 3.2], [7.15, 3.2]], 0.03, k * (h + 0.008)), GLASS, PANE); s.add(prism([[5.7, 1.95], [6.95, 1.95], [6.95, 3.2], [5.7, 3.2]], 0.03, k * (h + 0.008)), GLASS, PANE);
    s.add(box(8.55, 2.5, k * (h + 0.22), 0.1, 0.62, 0.24, 0.04), DARK, MATT); s.add(box(9.12, 1.42, k * 1.12, 0.22, 0.26, 0.5, 0.05), DARK, MATT); s.add(box(9.23, 1.42, k * 1.12, 0.05, 0.18, 0.36, 0.02), '#fff6e2', { rough: 0.15, glow: 1.4 }); s.add(box(-2.8, 1.45, k * 1.2, 0.04, 0.24, 0.3, 0.02), '#a01512', { rough: 0.3, glow: 0.6 });
  }
  s.add(box(9.0, 0.98, 0, 0.55, 0.3, w + 0.04), DARK, { rough: 0.6 });
  // water cannons on the bumper and on the roof, and the long arm that can reach into an aircraft
  s.add(box(9.32, 1.22, 0, 0.35, 0.26, 0.34), SILVER, METAL); s.add(bar([9.3, 1.3, 0], [9.95, 1.42, 0], 0.085, 10, 0.06), SILVER, METAL);
  s.add(new THREE.CylinderGeometry(0.34, 0.42, 0.24, 18).translate(6.9, 3.58, 0), SILVER, METAL); s.add(bar([6.9, 3.8, 0], [8.25, 3.98, 0], 0.11, 10, 0.075), SILVER, METAL); s.add(box(6.8, 3.82, 0, 0.5, 0.24, 0.4), DARK, MATT);
  s.add(box(1.6, 3.62, 0, 7.6, 0.3, 0.42, 0.04), LIME, PAINT); s.add(box(5.25, 3.68, 0, 0.5, 0.44, 0.6), SILVER, METAL); s.add(bar([-2.1, 3.62, 0], [-2.75, 3.5, 0], 0.07, 8), SILVER, METAL); s.add(box(-1.4, 3.55, 0, 1.4, 0.35, 2.3, 0.05), DARK, MATT);
  for (const [x, z] of [[8.0, 1.2], [8.0, -1.2], [-2.55, 1.35], [-2.55, -1.35]] as const) s.add(box(x, 3.5, z, 0.34, 0.14, 0.44, 0.03), '#5d1512', { rough: 0.25 });
  f.add(box(1.35, 2.2, 0, 8.2, 2.3, w, 0), LIME, PAINT); f.add(prism([[5.45, 0.95], [9.2, 1.1], [9.2, 1.7], [8.2, 3.4], [5.45, 3.45]], w), LIME, PAINT); f.add(prism([[9.05, 1.75], [8.25, 3.3], [7.2, 3.3], [7.2, 1.75]], w + 0.04), GLASS, PANE); f.add(box(2.6, 0.7, 0, 9.5, 0.8, 2.6, 0), RUBBER, MATT); f.add(box(1.4, 1.72, 0, 8, 0.28, w + 0.05, 0), WHITE, PAINT);
  return [s, f];
}
/** The red lamps, alight; the two halves take turns. */
function flash(k: 1 | -1): Shape {
  const s = new Shape(), on: Finish = { rough: 0.3, glow: 9 };
  for (const x of [8.0, -2.55]) s.add(box(x, 3.52, k * (x > 0 ? 1.2 : 1.35) * Math.sign(x), 0.37, 0.17, 0.47, 0.03), '#ff1d10', on);
  s.add(box(9.27, 1.72, k * 0.5, 0.05, 0.12, 0.3, 0.02), '#ff1d10', on);
  return s;
}
/** A firefighter in the silver suit that throws back heat. */
function firefighter(): [Shape, Shape] {
  const b = new Shape(), l = new Shape(), suit: Finish = { rough: 0.38, metal: 0.55 };
  b.add(box(0, 1.22, 0, 0.3, 0.68, 0.48, 0.1), '#c3c8ca', suit); b.add(box(0, 0.9, 0, 0.3, 0.26, 0.42, 0.08), '#b7bdbf', suit); b.add(box(-0.22, 1.26, 0, 0.2, 0.55, 0.3, 0.08), '#e6b71e', { rough: 0.5 });
  for (const k of [-1, 1]) b.add(bar([0, 1.48, k * 0.28], [0.12, 0.9, k * 0.31], 0.07, 7), '#c3c8ca', suit);
  b.add(new THREE.SphereGeometry(0.17, 12, 9).scale(1, 1.15, 1).translate(0, 1.76, 0), '#c9cdce', suit); b.add(box(0.13, 1.76, 0, 0.09, 0.16, 0.22, 0.03), '#a77b1c', { rough: 0.1, metal: 0.8 });
  l.add(bar([0, 0, 0], [0.01, -0.8, 0], 0.09, 7, 0.075), '#b4babc', suit); l.add(box(0.05, -0.83, 0, 0.3, 0.12, 0.13, 0.03), '#1c1a17', MATT);
  return [b, l];
}
/** A Canada goose: black neck, white cheeks, brown body. The wings are separate, and turn at the shoulder. */
function goose(): [Shape, Shape, Shape] {
  const b = new Shape(), feather: Finish = { rough: 0.9 };
  b.add(new THREE.SphereGeometry(1, 12, 8).scale(0.36, 0.14, 0.15), '#7a6650', feather); b.add(new THREE.SphereGeometry(1, 10, 6).scale(0.24, 0.1, 0.12).translate(0.12, -0.045, 0), '#c2b299', feather); b.add(new THREE.ConeGeometry(0.1, 0.26, 7).rotateZ(Math.PI / 2).scale(1, 0.4, 1).translate(-0.42, 0.0, 0), '#1a1815', feather); b.add(box(-0.3, -0.03, 0, 0.12, 0.06, 0.16, 0.02), '#ece9e1', feather);
  b.add(bar([0.26, 0.03, 0], [0.74, 0.05, 0], 0.06, 7, 0.035), '#141312', feather); b.add(new THREE.SphereGeometry(0.052, 8, 6).scale(1.3, 1, 0.9).translate(0.78, 0.06, 0), '#141312', feather); b.add(box(0.765, 0.03, 0, 0.05, 0.05, 0.08, 0.01), '#f1efe9', feather); b.add(new THREE.ConeGeometry(0.022, 0.08, 5).rotateZ(-Math.PI / 2).translate(0.875, 0.052, 0), '#0e0d0c', feather);
  const wing = (k: 1 | -1) => {
    const s = new Shape(), slab = (z0: number, z1: number, a0: number, a1: number, b0: number, b1: number, color: string) => {
      const y = 0.018, p = [[a0, 0, z0], [a1, 0, z1], [b1, 0, z1], [b0, 0, z0]].map(([x, , z]) => [x!, z! * k]), pos: number[] = [], idx: number[] = [];
      for (const e of [y, -y]) for (const [x, z] of p) pos.push(x!, e, z!);
      const quad = (q: number[]) => { idx.push(q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!, q[2]!, q[1]!, q[0]!, q[3]!, q[2]!, q[0]!); }; quad([0, 1, 2, 3]); quad([4, 5, 6, 7]);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? (i < 12 ? 1 : -1) : 0)), 3)); g.setIndex(idx); s.add(g, color, feather);
    };
    slab(0.08, 0.42, 0.2, 0.22, -0.16, -0.14, '#75624d'); slab(0.42, 0.85, 0.22, -0.06, -0.14, -0.2, '#4f4335');
    return s;
  };
  return [b, wing(1), wing(-1)];
}

const fire = BUILDINGS.find((b) => b.id === 'fire')!;
export const DOOR = { w: 7.7, h: 6.4 } as const;
export function defineRescue(fleet: Fleet) {
  const [near, far] = striker(), n = FIRE_BAYS.length, [body, leg] = firefighter(), [bird, right, left] = goose();
  fleet.define('striker', near, far, n); fleet.define('striker red', flash(1), null, n, false); fleet.define('striker red 2', flash(-1), null, n, false);
  fleet.define('firefighter', body, null, 4); fleet.define('fire leg', leg, null, 8);
  fleet.define('goose', bird, null, 20); fleet.define('goose wing r', right, null, 20); fleet.define('goose wing l', left, null, 20);
  // a door that rolls up: one metre high here, hanging down from y = 0
  const d = new Shape(); d.add(box(0, -0.5, 0, DOOR.w, 1, 0.14, 0), '#94211b', { rough: 0.4, metal: 0.2 });
  for (let i = 1; i < 8; i++) d.add(box(0, -i / 8, 0.075, DOOR.w, 0.012, 0.02, 0), '#7d1612', MATT);
  for (let i = 0; i < 5; i++) d.add(box(-DOOR.w / 2 + (i + 0.5) * (DOOR.w / 5), -0.42, 0.078, DOOR.w / 5 - 0.35, 0.16, 0.02, 0), '#ffe6b8', { rough: 0.1, glow: 0.35 });
  fleet.define('station door', d, null, n);
}

const M = new THREE.Matrix4(), R = new THREE.Matrix4(), V = new THREE.Vector3();
const at = (x: number, y: number, z: number, heading: number) => M.makeRotationY(-heading).scale(V.setScalar(K)).setPosition(x, y, z);
/** Lists everything for this picture. `k` lies between the last two steps of the simulation. */
export function drawRescue(fleet: Fleet, r: Rescue, flock: Flock | null, k: number, time: number) {
  for (const [i, t] of r.trucks.entries()) {
    const x = t.x0 + (t.x - t.x0) * k, z = t.z0 + (t.z - t.z0) * k, h = t.heading0 + wrapAngle(t.heading - t.heading0) * k;
    fleet.put('striker', at(x, 0, z, h));
    if (r.lights) fleet.put((time * 2.6 + i * 0.37) % 1 < 0.5 ? 'striker red' : 'striker red 2', at(x, 0, z, h));
    const open = r.door0 + (r.door - r.door0) * k;
    if (open < 0.99) fleet.put('station door', M.makeScale(1, DOOR.h * (1 - open), 1).setPosition(FIRE_BAYS[i]!, DOOR.h, fire.z + fire.d / 2 - 0.35));
  }
  for (const p of r.people()) {
    const swing = p.walking ? Math.sin(p.far * 3.2) * 0.5 : 0;
    fleet.put('firefighter', at(p.x, 0, p.z, p.heading));
    for (const e of [-1, 1]) { at(p.x, 0, p.z, p.heading); fleet.put('fire leg', M.multiply(R.makeRotationZ(swing * e).setPosition(0, 0.92, e * 0.12))); }
  }
  if (flock?.about(time)) for (const b of flock.list(time)) {
    fleet.put('goose', at(b.x, b.y, b.z, b.heading).multiply(R.makeRotationX(b.roll)));
    for (const e of [1, -1]) { at(b.x, b.y, b.z, b.heading).multiply(R.makeRotationX(b.roll - e * b.flap)); fleet.put(e > 0 ? 'goose wing r' : 'goose wing l', M); }
  }
}

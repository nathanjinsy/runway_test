import * as THREE from 'three';
import { Shape, bar, box, prism, type Finish, type Fleet } from './parts';

/**
 * Ground vehicles, life size in metres. The origin is on the ground below the rear axle (trailers and people: in their
 * middle), the front points along +X, the right-hand side along +Z.
 */
const WHITE = '#e6e7e6', YELLOW = '#dca416', DARK = '#1b1d20', RUBBER = '#141416', GREY = '#8d9196', STEEL = '#b3b8bc', GLASS = '#0d151a', ORANGE = '#ff7a10';
const PAINT: Finish = { rough: 0.32, metal: 0.05 }, MATT: Finish = { rough: 0.85 }, METAL: Finish = { rough: 0.38, metal: 0.8 }, PANE: Finish = { rough: 0.05 }, TINT: Finish = { rough: 0.32, metal: 0.05, tint: 1 };

/** Four or more wheels: `at` lists the axles, `half` the distance from the middle. */
function wheels(s: Shape, at: readonly number[], half: number, r: number, w = 0.26, seg = 18) {
  for (const x of at) for (const k of [-1, 1]) {
    s.add(new THREE.CylinderGeometry(r, r, w, seg).rotateX(Math.PI / 2).translate(x, r, k * half), RUBBER, MATT);
    s.add(new THREE.CylinderGeometry(r * 0.56, r * 0.5, w * 1.06, Math.max(8, seg - 6)).rotateX(Math.PI / 2).translate(x, r, k * half), STEEL, { rough: 0.4, metal: 0.6 });
  }
}
const rail = (s: Shape, pts: readonly (readonly [number, number, number])[], r = 0.025, color = YELLOW) => { for (let i = 1; i < pts.length; i++) s.add(bar(pts[i - 1]!, pts[i]!, r, 5), color, { rough: 0.45 }); };
const lampPair = (s: Shape, x: number, y: number, half: number, back: number) => {
  for (const k of [-1, 1]) { s.add(box(x, y, k * half, 0.06, 0.16, 0.26, 0.02), '#fff6e2', { rough: 0.15, glow: 1.2 }); s.add(box(back, y, k * half, 0.05, 0.14, 0.22, 0.02), '#a01512', { rough: 0.3, glow: 0.5 }); }
};
const beacon = (s: Shape, x: number, y: number, z: number) => s.add(new THREE.CylinderGeometry(0.08, 0.1, 0.18, 10).translate(x, y + 0.09, z), ORANGE, { rough: 0.25, glow: 1.6 });

/** The cab of a medium truck: bonnetless, with raked windscreen, side windows, mirrors and bumper. `x` is its back wall, `tail` the rear end of the truck. */
function truckCab(s: Shape, x: number, long: number, floor: number, high: number, w: number, tail: number, paint = TINT, color: string = WHITE) {
  const top = floor + high, f = x + long, belt = floor + high * 0.5;
  s.add(prism([[x, floor], [f - 0.02, floor], [f, belt - 0.05], [f - 0.32, top - 0.1], [f - 0.5, top], [x + 0.08, top], [x, top - 0.08]], w), color, paint);
  s.add(prism([[f + 0.012, belt + 0.02], [f - 0.29, top - 0.16], [f - 0.34, top - 0.16], [f - 0.05, belt + 0.02]], w - 0.22), GLASS, PANE);
  for (const k of [-1, 1]) {
    s.add(prism([[x + long * 0.34, belt + 0.02], [f - 0.12, belt + 0.02], [f - 0.4, top - 0.18], [x + long * 0.34, top - 0.18]], 0.03, k * (w / 2 + 0.004)), GLASS, PANE);
    s.add(box(f - 0.05, belt + 0.18, k * (w / 2 + 0.16), 0.08, 0.34, 0.18, 0.03), DARK, MATT);
    s.add(box(x + long * 0.6, floor + 0.05, k * (w / 2 + 0.01), long * 0.75, 0.05, 0.03, 0), DARK, MATT);
  }
  s.add(box(f - 0.02, floor + 0.02, 0, 0.22, 0.3, w + 0.02), DARK, { rough: 0.6 });
  s.add(box(f + 0.005, floor + high * 0.3, 0, 0.03, 0.2, w * 0.5, 0.01), DARK, { rough: 0.5 });
  lampPair(s, f + 0.02, floor + high * 0.29, w * 0.38, tail);
}
/** Crossed beams of a lift, one metre high; they are stretched to the height needed. */
const lift = (x0: number, x1: number, half: number, color = STEEL) => { const s = new Shape(); for (const k of [-1, 1]) { s.add(bar([x0, 0, k * half], [x1, 1, k * half], 0.07, 6), color, { rough: 0.5, metal: 0.3 }); s.add(bar([x1, 0, k * (half - 0.16)], [x0, 1, k * (half - 0.16)], 0.07, 6), color, { rough: 0.5, metal: 0.3 }); } return s; };
const person = (s: Shape, x: number, y: number, z: number, sit = false) => {
  // hi-vis vest, dark trousers, ear protectors
  if (sit) s.add(box(x + 0.22, y + 0.08, z, 0.5, 0.18, 0.36, 0.05), '#22262e', MATT);
  s.add(box(x, y + 0.36, z, 0.25, 0.58, 0.42, 0.09), '#cddc1c', { rough: 0.7, glow: 0.05 }); s.add(box(x, y + 0.3, z, 0.262, 0.05, 0.43, 0), '#d8d8d2', { rough: 0.4 });
  for (const k of [-1, 1]) s.add(bar([x, y + 0.58, z + k * 0.25], [x + (sit ? 0.36 : 0.05), y + (sit ? 0.28 : 0.02), z + k * 0.27], 0.055, 6), '#262b38', MATT);
  s.add(new THREE.SphereGeometry(0.115, 10, 8).scale(1, 1.18, 0.95).translate(x, y + 0.82, z), '#b98e72', { rough: 0.7 });
  s.add(new THREE.SphereGeometry(0.128, 10, 5, 0, 6.3, 0, 1.45).translate(x - 0.008, y + 0.845, z), '#e8e8e4', { rough: 0.4 });
  for (const k of [-1, 1]) s.add(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 8).rotateX(Math.PI / 2).translate(x, y + 0.82, z + k * 0.125), '#c4251c', { rough: 0.5 });
};

type Pair = [near: Shape, far: Shape | null];

function galley(): Record<string, Pair> {
  const s = new Shape(), f = new Shape();
  s.add(box(1.9, 0.72, 0, 8.2, 0.22, 0.95), DARK, MATT); wheels(s, [0, 4.75], 0.98, 0.48, 0.3); wheels(s, [0], 0.66, 0.48, 0.26);
  truckCab(s, 4.1, 1.95, 0.5, 1.62, 2.3, -2.22);
  s.add(box(3.1, 0.62, 1.02, 1.1, 0.5, 0.4), STEEL, METAL); s.add(box(1.5, 0.55, -1.02, 1.3, 0.5, 0.36), DARK, MATT);
  for (const k of [-1, 1]) { s.add(box(3.75, 0.35, k * 1.2, 0.22, 0.7, 0.22), YELLOW, PAINT); s.add(box(-1.6, 0.35, k * 1.1, 0.22, 0.7, 0.22), YELLOW, PAINT); }
  f.add(box(1.9, 0.6, 0, 8.4, 0.7, 2.1, 0), DARK, MATT); f.add(box(5.05, 1.3, 0, 1.9, 1.6, 2.3, 0), WHITE, TINT); f.add(box(5.95, 1.65, 0, 0.2, 0.6, 2, 0), GLASS, PANE);
  // body, with ribs, roller door and stripe
  const b = new Shape(), bf = new Shape();
  b.add(box(0.72, 1.28, 0, 6.55, 2.45, 2.45, 0.05), WHITE, PAINT); b.add(box(0.72, 0.06, 0, 6.6, 0.12, 2.5, 0), GREY, METAL);
  for (const k of [-1, 1]) { b.add(box(0.72, 0.62, k * 1.232, 6.5, 0.42, 0.012, 0), WHITE, TINT); for (let i = 0; i <= 6; i++) b.add(box(-2.45 + i * 1.06, 1.28, k * 1.236, 0.05, 2.36, 0.02, 0), '#cfd1d1', PAINT); }
  b.add(box(4.0, 1.12, 0, 0.03, 1.95, 1.7, 0), '#9aa0a5', { rough: 0.5, metal: 0.4 }); b.add(box(-2.56, 1.15, 0, 0.03, 2.0, 2.0, 0), '#aab0b4', { rough: 0.5, metal: 0.3 }); b.add(box(0.72, 2.53, 0, 6.3, 0.05, 2.2, 0), '#f1f1ee', PAINT);
  bf.add(box(0.72, 1.28, 0, 6.55, 2.5, 2.45, 0), WHITE, PAINT); bf.add(box(0.72, 0.62, 0, 6.56, 0.42, 2.48, 0), WHITE, TINT);
  // the platform that slides out to the aircraft door
  const d = new Shape();
  d.add(box(5.25, 0, 0, 2.7, 0.12, 2.3, 0.02), GREY, METAL); d.add(box(6.58, 0.02, 0, 0.1, 0.16, 2.2, 0.03), RUBBER, MATT);
  for (const k of [-1, 1]) rail(d, [[4.1, 0.05, k * 1.1], [4.1, 1.1, k * 1.1], [6.35, 1.1, k * 1.1], [6.35, 0.05, k * 1.1]], 0.028);
  for (const k of [-1, 1]) rail(d, [[4.1, 0.58, k * 1.1], [6.35, 0.58, k * 1.1]], 0.02);
  return { galley: [s, f], 'galley box': [b, bf], 'galley deck': [d, null], 'galley lift': [lift(-1.9, 2.6, 0.8), null] };
}

function belt(driver = true): Record<string, Pair> {
  const s = new Shape(), f = new Shape();
  s.add(box(0.95, 0.62, 0, 5.3, 0.36, 1.35, 0.06), WHITE, PAINT); s.add(box(0.95, 0.42, 0, 5.4, 0.16, 1.7, 0.03), DARK, MATT); wheels(s, [0, 2.6], 0.8, 0.36, 0.26);
  s.add(box(1.4, 0.95, 0.86, 1.3, 0.5, 0.52, 0.06), WHITE, PAINT); s.add(box(1.0, 1.12, 0.86, 0.12, 0.65, 0.5, 0.04), DARK, MATT); s.add(bar([1.95, 1.1, 0.86], [1.8, 1.42, 0.86], 0.03, 6), DARK, MATT); s.add(new THREE.TorusGeometry(0.17, 0.02, 5, 14).rotateY(Math.PI / 2).rotateZ(0.45).translate(1.79, 1.43, 0.86), DARK, MATT);
  s.add(box(3.55, 0.6, 0, 0.12, 0.34, 1.7), YELLOW, PAINT); s.add(box(-1.72, 0.6, 0, 0.1, 0.3, 1.5), YELLOW, PAINT); lampPair(s, 3.62, 0.72, 0.6, -1.78); beacon(s, -1.3, 0.8, -0.55); if (driver) person(s, 1.2, 1.12, 0.86, true);
  f.add(box(0.95, 0.55, 0, 5.3, 0.6, 1.6, 0), WHITE, PAINT); if (driver) f.add(box(1.4, 1.2, 0.86, 1.0, 0.9, 0.5, 0), '#cddc1c', MATT);
  // the belt, hinged near its rear end; it slopes up to the cargo door
  const b = new Shape(), bf = new Shape();
  b.add(box(4, 0, 0, 8.1, 0.08, 0.66, 0), '#25272a', { rough: 0.9 });
  for (const k of [-1, 1]) b.add(box(4, 0.0, k * 0.39, 8.15, 0.22, 0.09, 0.02), YELLOW, PAINT);
  for (const x of [0, 8]) b.add(new THREE.CylinderGeometry(0.09, 0.09, 0.68, 12).rotateX(Math.PI / 2).translate(x, -0.02, 0), STEEL, METAL);
  for (let i = 0; i < 9; i++) b.add(box(0.6 + i * 0.85, 0.045, 0, 0.05, 0.015, 0.64, 0), '#3b3e42', MATT);
  rail(b, [[2.6, 0.1, -0.44], [2.6, 0.75, -0.44], [7.4, 0.75, -0.44], [7.4, 0.1, -0.44]]); b.add(box(8.16, 0.02, 0, 0.12, 0.2, 0.8, 0.04), RUBBER, MATT);
  bf.add(box(4, 0, 0, 8.1, 0.2, 0.86, 0), '#6d5a22', PAINT);
  return { belt: [s, f], 'belt ramp': [b, bf], 'belt arm': [lift(0.2, 2.2, 0.42), null] };
}

function loader(driver = true): Record<string, Pair> {
  const s = new Shape(), f = new Shape();
  for (const k of [-1, 1]) { s.add(box(0.4, 0.5, k * 1.45, 8.6, 0.42, 0.5, 0.05), WHITE, PAINT); s.add(box(0.4, 0.74, k * 1.62, 8.6, 0.06, 0.2, 0.02), YELLOW, PAINT); }
  s.add(box(0.5, 0.4, 0, 8.2, 0.16, 2.6, 0), DARK, MATT); wheels(s, [-1.6, 0, 3.4], 1.4, 0.34, 0.32); lampPair(s, 4.74, 0.55, 1.4, -3.92); s.add(box(4.68, 0.42, 0, 0.12, 0.2, 3.3), YELLOW, PAINT);
  s.add(box(2.0, 1.02, -1.42, 1.5, 0.62, 0.55, 0.05), WHITE, PAINT); s.add(box(2.0, 1.02, -1.71, 1.2, 0.4, 0.02, 0), DARK, { rough: 0.5 });
  f.add(box(0.4, 0.5, 0, 8.6, 0.5, 3.4, 0), WHITE, PAINT);
  const deck = (x: number, long: number, side: boolean) => {
    const d = new Shape();
    d.add(box(x, -0.08, 0, long, 0.16, 3.2, 0.03), GREY, { rough: 0.45, metal: 0.5 });
    for (let i = 0; i < Math.floor(long / 0.42); i++) for (const k of [-1, 0, 1]) d.add(new THREE.CylinderGeometry(0.05, 0.05, 0.86, 6).rotateX(Math.PI / 2).translate(x - long / 2 + 0.3 + i * 0.42, 0.03, k * 0.98), STEEL, METAL);
    for (const k of [-1, 1]) d.add(box(x, 0.02, k * 1.62, long, 0.24, 0.06, 0.02), YELLOW, PAINT);
    if (side) { for (const k of [-1, 1]) rail(d, [[x - long / 2 + 0.2, 0, k * 1.75], [x - long / 2 + 0.2, 1.05, k * 1.75], [x + long / 2 - 0.2, 1.05, k * 1.75], [x + long / 2 - 0.2, 0, k * 1.75]], 0.026); d.add(box(x - 0.4, 0.62, -1.95, 0.5, 0.9, 0.4), WHITE, PAINT); d.add(box(x + long / 2 + 0.05, 0, 0, 0.12, 0.2, 2.9, 0.04), RUBBER, MATT); d.add(box(x - 0.2, -0.06, -1.95, 1.5, 0.08, 0.7, 0), GREY, METAL); if (driver) { person(d, x + 0.15, 0.62, -1.95); d.add(box(x + 0.15, 0.32, -1.95, 0.2, 0.66, 0.3, 0.05), '#262b38', MATT); } }
    return d;
  };
  const plain = (x: number, long: number) => new Shape().add(box(x, -0.06, 0, long, 0.24, 3.4, 0), GREY, PAINT);
  return { loader: [s, f], 'loader bridge': [deck(4.15, 2.3, true), plain(4.15, 2.3)], 'loader deck': [deck(-0.55, 6.9, false), plain(-0.55, 6.9)], 'loader lift': [lift(-3.2, 2.2, 1.3), null], 'loader arm': [lift(3.2, 5.1, 1.25), null] };
}

function fuel(): Record<string, Pair> {
  const s = new Shape(), f = new Shape();
  s.add(box(1.75, 0.7, 0, 7.5, 0.22, 0.9), DARK, MATT); wheels(s, [0, 4.3], 0.96, 0.46, 0.3);
  truckCab(s, 3.75, 1.85, 0.5, 1.6, 2.25, -2.02);
  s.add(box(1.0, 1.0, 0, 4.9, 0.42, 2.3, 0.05), WHITE, PAINT); s.add(box(1.0, 0.82, 0, 4.95, 0.1, 2.34, 0), WHITE, TINT);
  // hose reels, filter, and the lift platform for reaching the wing
  for (const k of [-0.62, 0.62]) { s.add(new THREE.CylinderGeometry(0.62, 0.62, 0.5, 22).rotateX(Math.PI / 2).translate(2.55, 1.78, k), '#26282b', { rough: 0.8 }); for (const e of [-0.28, 0.28]) s.add(new THREE.CylinderGeometry(0.72, 0.72, 0.04, 22).rotateX(Math.PI / 2).translate(2.55, 1.78, k + e), YELLOW, PAINT); }
  s.add(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 18).translate(1.2, 1.95, 0.45), WHITE, PAINT); s.add(new THREE.SphereGeometry(0.42, 16, 6, 0, 6.3, 0, 1.6).scale(1, 0.5, 1).translate(1.2, 2.7, 0.45), WHITE, PAINT);
  s.add(box(1.2, 1.55, -0.6, 0.9, 0.75, 0.9), STEEL, METAL); s.add(box(-0.9, 1.3, 0, 1.6, 0.16, 2.2), GREY, METAL);
  rail(s, [[-1.6, 1.35, -1.05], [-1.6, 2.4, -1.05], [-0.15, 2.4, -1.05], [-0.15, 2.4, 1.05], [-1.6, 2.4, 1.05], [-1.6, 1.35, 1.05]], 0.03); rail(s, [[-0.15, 1.35, -1.05], [-0.15, 2.4, -1.05]], 0.03); rail(s, [[-0.15, 1.35, 1.05], [-0.15, 2.4, 1.05]], 0.03);
  s.add(box(1.0, 1.02, 1.17, 1.2, 0.26, 0.02, 0), '#b3231a', PAINT); beacon(s, 4.4, 2.1, 0);
  f.add(box(1.75, 0.6, 0, 7.4, 0.6, 2.1, 0), DARK, MATT); f.add(box(4.65, 1.3, 0, 1.85, 1.55, 2.25, 0), WHITE, TINT); f.add(box(1.4, 1.5, 0, 3.4, 1.2, 2.1, 0), WHITE, PAINT);
  // the hose from the platform to the wing
  const h = new Shape(), path = new THREE.CatmullRomCurve3([[-0.9, 1.4, 0], [-1.3, 2.0, 0.1], [-1.9, 2.9, 0.2], [-2.3, 3.7, 0.2], [-2.4, 4.3, 0.2]].map((p) => new THREE.Vector3(...(p as [number, number, number]))));
  h.add(new THREE.TubeGeometry(path, 14, 0.06, 6), RUBBER, MATT); person(h, -0.6, 2.18, -0.4); h.add(box(-0.6, 1.8, -0.4, 0.2, 0.82, 0.3, 0.05), '#262b38', MATT);
  return { fuel: [s, f], 'fuel hose': [h, null] };
}

/** Stairs for the crew of a freighter; their top is 4 m above the ground. */
function stairs(): Record<string, Pair> {
  const s = new Shape(), f = new Shape(), top = 3.98;
  s.add(box(0.9, 0.6, 0, 5.6, 0.24, 1.0), DARK, MATT); wheels(s, [0, 2.9], 0.86, 0.38, 0.26); s.add(box(1.1, 0.86, 0, 5.4, 0.3, 1.9, 0.05), WHITE, PAINT);
  truckCab(s, 2.55, 1.2, 0.55, 1.35, 1.9, -1.92, PAINT);
  const steps = 19, x0 = -2.5, x1 = 3.7;
  for (let i = 0; i < steps; i++) s.add(box(x0 + ((x1 - x0) * i) / steps + 0.15, 0.75 + ((top - 0.75) * i) / steps, 0, 0.36, 0.05, 1.3, 0), STEEL, { rough: 0.6, metal: 0.4 });
  for (const k of [-1, 1]) {
    s.add(bar([x0, 0.6, k * 0.7], [x1, top - 0.1, k * 0.7], 0.09, 6), WHITE, PAINT);
    s.add(prism([[x0, 0.75], [x1, top], [x1, top + 1.0], [x0, 1.75]], 0.03, k * 0.72), '#c3ccd2', { rough: 0.15, metal: 0.1 });
    rail(s, [[x0, 1.8, k * 0.72], [x1, top + 1.05, k * 0.72], [4.95, top + 1.05, k * 0.72], [4.95, top, k * 0.72]], 0.03);
    s.add(bar([1.2, 0.9, k * 0.6], [2.4, top - 0.7, k * 0.6], 0.07, 6), STEEL, METAL); s.add(bar([4.3, 0.9, k * 0.55], [4.3, top - 0.05, k * 0.55], 0.06, 6), STEEL, METAL);
  }
  s.add(box(4.3, top - 0.05, 0, 1.4, 0.12, 1.5, 0.02), GREY, METAL); s.add(box(5.02, top, 0, 0.1, 0.18, 1.5, 0.03), RUBBER, MATT);
  f.add(box(0.9, 0.7, 0, 5.6, 0.7, 1.8, 0), WHITE, PAINT); f.add(prism([[x0, 0.6], [x1, top - 0.1], [5, top - 0.1], [5, top + 0.9], [x1, top + 0.9], [x0, 1.7]], 1.4), '#c9d0d4', PAINT);
  return { stairs: [s, f] };
}

function tractor(driver = true): Record<string, Pair> {
  const s = new Shape(), f = new Shape();
  s.add(prism([[-0.9, 0.35], [1.8, 0.35], [1.85, 0.8], [1.7, 0.98], [0.55, 1.06], [0.5, 0.72], [-0.1, 0.72], [-0.2, 1.0], [-0.9, 1.0]], 1.42), WHITE, TINT);
  s.add(box(0.45, 0.32, 0, 2.8, 0.16, 1.5, 0.03), DARK, MATT); wheels(s, [0, 1.35], 0.68, 0.32, 0.24, 16); s.add(box(-0.05, 1.02, 0, 0.14, 0.62, 1.1, 0.04), DARK, MATT); s.add(box(0.2, 0.78, 0, 0.5, 0.12, 1.1, 0.04), DARK, MATT);
  s.add(new THREE.TorusGeometry(0.18, 0.02, 5, 14).rotateY(Math.PI / 2).rotateZ(0.5).translate(0.62, 1.2, 0.3), DARK, MATT);
  for (const [x, z] of [[-0.78, -0.62], [-0.78, 0.62], [0.72, -0.62], [0.72, 0.62]] as const) s.add(bar([x, 0.9, z], [x * 0.96, 1.92, z * 0.98], 0.03, 6), DARK, MATT);
  s.add(box(-0.02, 1.96, 0, 1.75, 0.07, 1.42, 0.03), WHITE, PAINT); s.add(prism([[0.78, 1.05], [0.82, 1.05], [0.76, 1.88], [0.72, 1.88]], 1.24), '#4a5a62', { rough: 0.05 });
  s.add(box(1.88, 0.52, 0, 0.1, 0.26, 1.45, 0.03), DARK, MATT); lampPair(s, 1.86, 0.8, 0.5, -0.92); beacon(s, -0.6, 2.0, 0); if (driver) person(s, 0.12, 0.84, 0.28, true);
  f.add(box(0.45, 0.65, 0, 2.7, 0.7, 1.45, 0), WHITE, TINT); f.add(box(0, 1.92, 0, 1.75, 0.1, 1.42, 0), WHITE, PAINT); if (driver) f.add(box(0.1, 1.3, 0.2, 0.3, 0.7, 0.5, 0), '#cddc1c', MATT);
  return { tractor: [s, f] };
}

const frame = (s: Shape, long: number, half: number, y: number, r = 0.2) => { s.add(box(0, y, 0, long * 2, 0.12, half * 2, 0.02), GREY, { rough: 0.55, metal: 0.4 }); wheels(s, [-long * 0.72, long * 0.72], half * 0.86, r, 0.14, 12); s.add(bar([long, y - 0.05, 0], [long + 0.95, 0.42, 0], 0.035, 5), DARK, MATT); };
function trailers(): Record<string, Pair> {
  // covered baggage cart: roof, posts, bags inside behind half-open curtains
  const c = new Shape(), cf = new Shape();
  frame(c, 1.65, 0.75, 0.5); for (const x of [-1.6, 0, 1.6]) for (const k of [-0.72, 0.72]) c.add(bar([x, 0.55, k], [x, 1.92, k], 0.028, 5), STEEL, METAL);
  c.add(prism([[-1.7, 1.9], [1.7, 1.9], [1.7, 1.97], [0, 2.07], [-1.7, 1.97]], 1.6), WHITE, TINT);
  const colors = ['#1f2733', '#6d1f24', '#2f4a63', '#3b3b3e', '#7a6a4c', '#28493c', '#141518', '#8a8f94'];
  for (let i = 0; i < 10; i++) c.add(box(-1.35 + (i % 5) * 0.66, 0.82 + (i > 4 ? 0.52 : 0), (i % 2 ? 0.16 : -0.2), 0.58, 0.46, 0.8, 0.06), colors[(i * 3) % 8]!, { rough: 0.65 });
  for (const k of [-1, 1]) for (const x of [-1.25, 1.25]) c.add(box(x, 1.24, k * 0.76, 0.78, 1.3, 0.02, 0), '#27435f', MATT);
  cf.add(box(0, 1.2, 0, 3.3, 1.5, 1.45, 0), '#3a4654', MATT); cf.add(box(0, 1.98, 0, 3.4, 0.1, 1.55, 0), WHITE, TINT);
  // container on a dolly, and the container alone
  const ld3 = (s: Shape, y: number, x = 0) => { s.add(prism([[-1.0, 0.0], [0.56, 0.0], [1.0, 0.52], [1.0, 1.6], [-1.0, 1.6]], 1.5).rotateY(Math.PI / 2).translate(x, y, 0), '#c2c7ca', { rough: 0.42, metal: 0.6 }); s.add(box(x, y + 0.9, 0, 1.52, 0.04, 2.02, 0), '#8f969b', METAL); s.add(box(x - 0.76, y + 0.85, -0.2, 0.02, 1.3, 1.3, 0), WHITE, TINT); };
  const b = new Shape(), bf = new Shape(), one = new Shape();
  frame(b, 1.3, 1.15, 0.46); ld3(b, 0.55); ld3(one, 0.02);
  bf.add(box(0, 1.3, 0, 1.55, 1.55, 2.0, 0), '#b9bec1', { rough: 0.45, metal: 0.5 }); bf.add(box(0, 0.45, 0, 2.6, 0.16, 2.3, 0), GREY, PAINT);
  // large rounded container for the main deck, with the airline's colour
  const uld = (s: Shape, y: number) => { s.add(prism([[-1.55, 0], [1.55, 0], [1.55, 1.55], [1.2, 2.25], [0.55, 2.42], [-0.55, 2.42], [-1.2, 2.25], [-1.55, 1.55]], 2.2).rotateY(Math.PI / 2).translate(0, y, 0), '#c9ced1', { rough: 0.4, metal: 0.55 }); s.add(box(1.11, y + 1.0, 0, 0.02, 0.9, 2.3, 0), WHITE, TINT); s.add(box(-1.11, y + 1.0, 0, 0.02, 0.9, 2.3, 0), WHITE, TINT); for (const k of [-1, 1]) s.add(box(0, y + 0.85, k * 1.56, 1.7, 1.1, 0.02, 0), WHITE, TINT); };
  const p = new Shape(), pf = new Shape(), big = new Shape();
  frame(p, 1.75, 1.3, 0.46); uld(p, 0.55); uld(big, 0.02);
  pf.add(box(0, 1.75, 0, 2.25, 2.4, 3.0, 0), '#c0c5c8', { rough: 0.45, metal: 0.5 }); pf.add(box(0, 1.6, 0, 2.3, 0.9, 3.04, 0), WHITE, TINT); pf.add(box(0, 0.45, 0, 3.5, 0.16, 2.6, 0), GREY, PAINT);
  return { bags: [c, cf], boxes: [b, bf], pallets: [p, pf], box: [one, null], pallet: [big, null], bag: [new Shape().add(box(0, 0.17, 0, 0.7, 0.3, 0.46, 0.06), WHITE, { rough: 0.65, tint: 1 }), null] };
}

function people(): Record<string, Pair> {
  const b = new Shape(), l = new Shape();
  person(b, 0, 0.88, 0); b.add(box(0, 0.88, 0, 0.23, 0.2, 0.36, 0.06), '#262b38', MATT);
  l.add(bar([0, 0, 0], [0.01, -0.8, 0], 0.075, 7, 0.06), '#262b38', MATT); l.add(box(0.05, -0.83, 0, 0.27, 0.1, 0.11, 0.03), '#15130f', MATT);
  return { person: [b, null], leg: [l, null] };
}

// ---------------------------------------------------------------- road vehicles

function carLike(long: number, w: number, h: number, bonnet: number, boot: number, wheel: number, axles: readonly [number, number]): Pair {
  const s = new Shape(), f = new Shape(), belt = h * 0.56, a = -long / 2 - 0, hw = w / 2;
  const x0 = a, x1 = a + long, wa = x0 + boot, wb = x1 - bonnet;
  s.add(prism([[x0 + 0.05, 0.28], [x1 - 0.08, 0.28], [x1, 0.5], [x1 - 0.12, belt * 0.86], [wb + 0.1, belt], [wa - 0.05, belt], [x0 + 0.03, belt * 0.95], [x0, 0.55]], w), WHITE, { rough: 0.22, metal: 0.25, tint: 1 });
  s.add(prism([[wa, belt - 0.01], [wb, belt - 0.01], [wb - (h - belt) * 1.0, h], [wa + (h - belt) * 0.5, h]], w * 0.86), GLASS, PANE);
  s.add(prism([[wa + (h - belt) * 0.46, h - 0.02], [wb - (h - belt) * 0.95, h - 0.02], [wb - (h - belt) * 1.05, h + 0.02], [wa + (h - belt) * 0.55, h + 0.02]], w * 0.87), WHITE, { rough: 0.22, metal: 0.25, tint: 1 });
  wheels(s, [a + axles[0], a + axles[1]], hw - 0.1, wheel, 0.2, 14); lampPair(s, x1 - 0.05, belt * 0.7, hw * 0.72, x0 + 0.01);
  f.add(box(0, belt / 2 + 0.12, 0, long, belt - 0.1, w, 0), WHITE, { rough: 0.25, metal: 0.2, tint: 1 }); f.add(box((wa + wb) / 2 - 0.15, (belt + h) / 2, 0, (wb - wa) * 0.8, h - belt, w * 0.85, 0), '#2a3238', PANE);
  return [s, f];
}
function road(): Record<string, Pair> {
  const bus = new Shape(), busF = new Shape();
  bus.add(box(0, 1.75, 0, 12, 2.7, 2.5, 0.12), WHITE, TINT); for (const k of [-1, 1]) bus.add(box(0, 2.2, k * 1.255, 11.4, 1.05, 0.02, 0), GLASS, PANE); bus.add(box(6.0, 2.0, 0, 0.03, 1.5, 2.3, 0), GLASS, PANE); wheels(bus, [-3.6, 3.7], 1.12, 0.5, 0.3); lampPair(bus, 6.02, 0.8, 0.95, -6.0);
  busF.add(box(0, 1.7, 0, 12, 2.7, 2.5, 0), WHITE, TINT); busF.add(box(0, 2.2, 0, 12.02, 0.9, 2.52, 0), '#20272c', PANE);
  const truck = new Shape(), truckF = new Shape();
  truckCab(truck, 5.6, 2.2, 0.7, 2.6, 2.45, -4.56); truck.add(box(0.5, 2.55, 0, 10.6, 2.75, 2.55, 0.05), '#e9e9e6', PAINT); truck.add(box(1.5, 0.95, 0, 12, 0.25, 1.1, 0), DARK, MATT); wheels(truck, [-3.8, -2.5, 4.4, 5.6 + 1.3], 1.05, 0.52, 0.34);
  truckF.add(box(0.5, 2.3, 0, 10.6, 3.2, 2.55, 0), '#e4e4e0', PAINT); truckF.add(box(6.7, 1.9, 0, 2.1, 2.5, 2.45, 0), WHITE, TINT);
  const van = new Shape(), vanF = new Shape();
  van.add(prism([[-2.7, 0.35], [2.6, 0.35], [2.7, 0.75], [2.55, 1.1], [1.75, 1.35], [1.15, 2.2], [-2.6, 2.3], [-2.7, 2.1]], 1.95), WHITE, TINT); van.add(prism([[2.0, 1.3], [1.2, 2.12], [1.14, 2.12], [1.9, 1.28]], 1.72), GLASS, PANE);
  for (const k of [-1, 1]) van.add(prism([[0.45, 1.36], [1.68, 1.36], [1.1, 2.05], [0.45, 2.05]], 0.02, k * 0.98), GLASS, PANE); wheels(van, [-1.75, 1.8], 0.85, 0.36, 0.24, 16); lampPair(van, 2.62, 0.95, 0.72, -2.7); van.add(box(-0.7, 1.05, 0, 3.6, 0.16, 1.97, 0), YELLOW, PAINT); beacon(van, 0.2, 2.25, 0);
  vanF.add(box(-0.7, 1.3, 0, 3.9, 1.9, 1.95, 0), WHITE, TINT); vanF.add(box(1.9, 0.85, 0, 1.6, 1.0, 1.9, 0), WHITE, TINT);
  return { car: carLike(4.6, 1.8, 1.45, 1.15, 0.75, 0.33, [0.85, 3.7]), suv: carLike(4.8, 1.92, 1.78, 1.2, 0.18, 0.37, [0.9, 3.85]), bus: [bus, busF], truck: [truck, truckF], van: [van, vanF] };
}

/** All shapes by name, each with its simple version for far away; without drivers for what is parked. */
export const vehicleShapes = (drivers = true): Record<string, Pair> => ({ ...galley(), ...belt(drivers), ...loader(drivers), ...fuel(), ...stairs(), ...tractor(drivers), ...trailers(), ...people(), ...road() });
/** Everything the ground crews use; `stands` limits how many copies there can be. */
export function defineVehicles(fleet: Fleet, stands: number) {
  const all = { ...galley(), ...belt(), ...loader(), ...fuel(), ...stairs(), ...tractor(), ...trailers(), ...people() };
  const most: Record<string, number> = { bags: stands * 4, tractor: stands * 3, boxes: stands * 4, pallets: stands * 3, bag: 60, box: 24, pallet: 12, person: stands * 4 + 26, leg: stands * 8 + 52 };
  for (const [name, [near, far]] of Object.entries(all)) fleet.define(name, near, far, most[name] ?? stands * 3);
}
/** Cars, lorries, buses and vans; the numbers say how many there can be. */
export function defineRoad(fleet: Fleet, most: Record<string, number>) {
  const all = { ...road(), ...tractor() };
  for (const [name, n] of Object.entries(most)) fleet.define(name, all[name]![0], all[name]![1], n);
}

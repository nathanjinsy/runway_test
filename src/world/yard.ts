import * as THREE from 'three';
import { BUILDINGS, type Building } from '../sim/layout';
import { wrapAngle } from '../sim/path';
import type { Car, Yard } from '../sim/yard';
import { RANK_Z } from '../sim/yard';
import { merge } from '../aircraft/shape';
import { roomGlass } from './facades';
import { Shape, bar, box, prism, type Finish, type Fleet } from './parts';
import type { Signs } from './signs';
import { vehicleShapes } from './vehicles';

/** The ground crew station: the building, the vans that take the teams to the stands, the people on foot, and the equipment that waits for its turn. */
const K = 1.25, SOUTH = Math.PI / 2;
const PAINT: Finish = { rough: 0.45, metal: 0.1 }, METAL: Finish = { rough: 0.42, metal: 0.6 }, MATT: Finish = { rough: 0.85 }, PANE: Finish = { rough: 0.06, glow: 0.45 };
const WALL = '#d9dcdb', BLUE = '#24507a', YELLOW = '#e2a91b', DARK = '#26292d', STEEL = '#a9aeb2', WHITE = '#eceeec', WARM = '#ffdda8';

/** A hall for the vehicles on the left, with doors to the apron, and on the right two floors of rooms for the crews. The front faces the apron. */
export function crewStation(b: Building, s: Shape, signs: Signs): THREE.Group {
  const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, front = b.z + b.d / 2, back = b.z - b.d / 2, hall = -181, h = b.h, bays = [-231.5, -217.2, -202.9, -188.6], bw = 11, bh = 6.6;
  const wall = (xa: number, xb: number, ya: number, yb: number, z: number, color = WALL) => s.add(box((xa + xb) / 2, (ya + yb) / 2, z, xb - xa, yb - ya, 0.5, 0), color, PAINT);
  // hall: pillars, lintel, side and back walls, ribs on the outside
  const edges = [x0, ...bays.flatMap((x) => [x - bw / 2, x + bw / 2]), hall];
  for (let i = 0; i < edges.length; i += 2) wall(edges[i]!, edges[i + 1]!, 0, bh, front - 0.25);
  wall(x0, hall, bh, h, front - 0.25); wall(x0, x1, 0, h, back + 0.25);
  s.add(box(x0 + 0.25, h / 2, b.z, 0.5, h, b.d - 0.1, 0), WALL, PAINT); s.add(box(hall, h / 2, b.z, 0.5, h, b.d - 0.1, 0), WALL, PAINT);
  for (let x = x0 + 1.5; x < x1; x += 3) s.add(box(x, h / 2, back - 0.05, 0.14, h, 0.14, 0), '#c6cac9', PAINT); for (let z = back + 1.5; z < front; z += 3) s.add(box(x0 - 0.05, h / 2, z, 0.14, h, 0.14, 0), '#c6cac9', PAINT);
  s.add(box((x0 + hall) / 2, h + 0.1, b.z, hall - x0, 0.3, b.d, 0), '#b7bcbd', MATT);
  s.add(box((x0 + hall) / 2, h - 0.8, front + 0.05, hall - x0, 1.4, 0.2, 0), BLUE, PAINT); s.add(box((x0 + hall) / 2, h - 1.72, front + 0.06, hall - x0, 0.3, 0.22, 0), YELLOW, PAINT);
  // inside: floor, pale walls, lamps, work benches and shelves
  const cx = (x0 + hall) / 2, w = hall - x0 - 1;
  s.add(box(cx, 0.03, b.z, w, 0.06, b.d - 1, 0), '#83827d', { rough: 0.4 }); s.add(box(cx, h / 2, back + 0.56, w, h - 0.4, 0.1, 0), '#dcdad2', { rough: 0.7, glow: 0.12 }); s.add(box(cx, h - 0.25, b.z, w, 0.1, b.d - 1, 0), '#d2d0c8', { rough: 0.8, glow: 0.1 });
  for (const x of [x0 + 0.56, hall - 0.31]) s.add(box(x, h / 2, b.z, 0.1, h - 0.4, b.d - 1, 0), '#dcdad2', { rough: 0.7, glow: 0.12 });
  for (let x = x0 + 4; x < hall - 3; x += 4.6) { s.add(box(x, 0.5, back + 1.5, 3.8, 0.9, 1.2, 0.05), BLUE, PAINT); s.add(box(x, 1.0, back + 1.5, 4.0, 0.1, 1.4, 0.02), '#a78357', { rough: 0.7 }); s.add(box(x, 2.6, back + 0.75, 3.6, 1.5, 0.3, 0.02), '#8d959b', METAL); }
  bays.forEach((x, i) => {
    for (const z of [-11, -3, 5, 13]) s.add(box(x, h - 0.5, b.z + z, 6, 0.12, 0.5, 0), '#fff3dc', { rough: 0.4, glow: 3 });
    for (const e of [-1, 1]) { s.add(box(x + e * (bw / 2 + 0.12), bh / 2, front + 0.06, 0.3, bh, 0.2, 0), WHITE, PAINT); s.add(box(x + e * (bw / 2 + 0.45), 0.65, front + 1.2, 0.3, 1.3, 0.3), YELLOW, PAINT); }
    s.add(box(x, bh + 0.14, front + 0.06, bw + 0.55, 0.32, 0.2, 0), WHITE, PAINT); s.add(box(x, 7.25, front + 0.35, 0.9, 0.26, 0.6), WARM, { rough: 0.4, glow: 2.4 });
    // two doors stand open by day and night, because there is always something to repair
    const shut = i === 1 ? 0 : i === 2 ? 0.72 : 1;
    s.add(box(x, bh - 0.35, front - 0.55, bw, 0.7, 0.5, 0.05), STEEL, METAL);
    if (shut) { const high = bh * shut, y = shut < 1 ? bh - high / 2 : bh / 2; if (shut === 1) { s.add(box(x, y, front - 0.4, bw, high, 0.14, 0), '#c3c8ca', METAL); for (let k = 0.4; k < high; k += 0.42) s.add(box(x, k, front - 0.31, bw - 0.1, 0.05, 0.04, 0), '#9fa5a8', METAL); s.add(box(x, 4.3, front - 0.3, bw - 1.4, 0.7, 0.04, 0), '#26343c', PANE); } }
    signs.text(String(i + 1), { back: '#24507a', ink: '#ffffff', size: 0.8 }, [x - bw / 2 - 1.15, 5.4, front + 0.12], 1.1, 1.3, SOUTH, 48);
  });
  // rooms: glass in the ground floor, a row of windows above, a long roof over the pavement where the vans stop
  const rx = (hall + x1) / 2, rw = x1 - hall;
  s.add(box(rx, h / 2, b.z, rw - 0.2, h - 0.2, b.d - 0.6, 0), WALL, PAINT); s.add(box(rx, h + 0.35, b.z, rw + 0.6, 0.8, b.d + 0.6, 0.06), WHITE, PAINT);
  s.add(box(rx, 2.2, front + 0.02, rw - 4, 3.2, 0.12, 0), '#1c2a32', PANE); for (let x = hall + 2; x <= x1 - 1.9; x += 3.05) s.add(box(x, 2.2, front + 0.1, 0.12, 3.2, 0.12, 0), WHITE, PAINT); s.add(box(rx, 0.32, front + 0.06, rw, 0.64, 0.2, 0), '#8c8a84', MATT);
  for (let x = hall + 4.2; x < x1 - 3; x += 5.4) { s.add(box(x, 7.1, front + 0.02, 3.8, 1.9, 0.12, 0), '#1c2a32', PANE); s.add(box(x, 6.05, front + 0.12, 4.1, 0.14, 0.3), WHITE, PAINT); s.add(box(x, 7.1, front + 0.1, 0.08, 1.9, 0.08, 0), WHITE, PAINT); }
  for (let z = back + 5; z < front - 3; z += 5.4) for (const y of [2.6, 7.1]) s.add(box(x1 - 0.08, y, z, 0.12, 1.9, 3.6, 0), '#1c2a32', PANE);
  s.add(box(-157, 1.35, front + 0.12, 3.0, 2.7, 0.12, 0), '#31424c', PANE); s.add(box(-157, 1.35, front + 0.2, 0.08, 2.7, 0.06, 0), WHITE, PAINT); s.add(box(-157, 2.8, front + 0.2, 3.3, 0.16, 0.12, 0), YELLOW, PAINT);
  s.add(box(rx, 4.55, front + 3.1, rw - 1, 0.28, 6.6, 0.05), WHITE, PAINT); s.add(box(rx, 4.55, front + 6.42, rw - 0.9, 0.42, 0.12, 0), YELLOW, PAINT);
  for (let x = hall + 3; x < x1; x += 9.3) { s.add(bar([x, 0, front + 5.7], [x, 4.45, front + 5.7], 0.13, 10), WHITE, PAINT); s.add(box(x + 4.6, 4.38, front + 3, 2.6, 0.08, 0.4, 0), WARM, { rough: 0.4, glow: 2.6 }); }
  // benches, lockers for vests, bicycles of the night shift
  for (const x of [-175.5, -168.5, -146, -139]) { s.add(box(x, 0.5, front + 1.1, 3, 0.1, 0.7, 0.02), '#a78357', { rough: 0.7 }); for (const e of [-1.2, 1.2]) s.add(box(x + e, 0.24, front + 1.1, 0.12, 0.48, 0.6, 0), DARK, MATT); }
  s.add(box(rx, 0.06, front + 3.3, rw, 0.12, 6.4, 0), '#b9b7ae', MATT); // the raised pavement
  signs.text('GROUND CREW', { back: '#24507a', ink: '#ffffff', size: 0.64, lit: 0.9, spacing: 0.06 }, [cx, h - 0.8, front + 0.17], 17, 1.35, SOUTH, 80);
  signs.text('GROUND CREW', { back: '#24507a', ink: '#ffffff', size: 0.64, lit: 0.9, spacing: 0.06 }, [rx, 5.35, front + 6.5], 13, 1.15, SOUTH, 72);
  // on the roof: air conditioning, and solar panels over the hall
  for (const x of [-168, -150, -133]) { s.add(box(x, h + 1.6, b.z - 4, 5, 1.9, 3.6, 0.07), '#c3c8c9', PAINT); s.add(new THREE.CylinderGeometry(1.0, 1.0, 0.25, 16).translate(x - 1, h + 2.65, b.z - 4), DARK, MATT); }
  for (let r = 0; r < 5; r++) for (let x = x0 + 4; x < hall - 6; x += 7.4) s.add(new THREE.BoxGeometry(6.8, 0.1, 3.2).rotateX(0.3).translate(x + 2.5, h + 0.95, back + 5 + r * 5.6), '#142236', { rough: 0.12, metal: 0.3 });
  // the places for the equipment on the apron, painted in white
  for (const [xa, xb, za, zb, n] of YARD) for (let i = 0; i <= n; i++) s.add(box(xa + ((xb - xa) * i) / n, 0.025, (za + zb) / 2, 0.16, 0.02, zb - za, 0), '#e9e9e4', MATT);
  for (let i = 0; i <= 7; i++) s.add(box(-178 - 4.3 + i * 8.6, 0.025, RANK_Z, 0.16, 0.02, 3.6, 0), '#e9e9e4', MATT);
  // behind the glass: rooms with lamps and people
  const g = new THREE.Group(), pane = (x: number, y: number, pw: number, ph: number) => new THREE.PlaneGeometry(pw, ph).translate(x - rx, y, 0), up = [], low = [pane(-170.6, 2.2, 19.5, 3.0), pane(-138, 2.2, 32, 3.0)];
  for (let x = hall + 4.2; x < x1 - 3; x += 5.4) up.push(pane(x, 7.1, 3.7, 1.8));
  const glass = new THREE.Mesh(merge([...low, ...up]), roomGlass([6.1, 4.5, 8], '#101a1e')); glass.position.set(rx, 0, front + 0.09); g.add(glass);
  return g;
}

/** Rows of places south of the road: from and to in x and z, and how many. */
const YARD: readonly (readonly [number, number, number, number, number])[] = [[-262, -166, -688, -668, 16], [-150, -46, -688, -672, 13], [-262, -190, -660, -646, 9]];

/** A van with windows for the teams: white, with the blue and yellow of the station. Its middle is the origin. */
function crewVan(): [Shape, Shape] {
  const s = new Shape(), f = new Shape(), side: [number, number][] = [[-2.72, 0.34], [2.6, 0.34], [2.72, 0.78], [2.6, 1.12], [1.9, 1.34], [1.32, 2.28], [1.1, 2.4], [-2.58, 2.4], [-2.72, 2.2]];
  s.add(prism(side, 1.96), '#eef0ef', { rough: 0.28, metal: 0.1 }); s.add(prism([[2.06, 1.32], [1.42, 2.24], [1.34, 2.24], [1.94, 1.3]], 1.74), '#0d151a', { rough: 0.05 });
  for (const k of [-1, 1]) {
    s.add(prism([[0.62, 1.38], [1.76, 1.38], [1.26, 2.16], [0.62, 2.16]], 0.02, k * 0.985), '#0d151a', { rough: 0.05 }); for (const x of [-0.05, -1.15, -2.1]) s.add(box(x, 1.78, k * 0.985, x < -2 ? 0.7 : 0.96, 0.7, 0.02, 0), '#0d151a', { rough: 0.05 });
    s.add(box(-0.1, 1.02, k * 0.988, 5.0, 0.22, 0.02, 0), BLUE, PAINT); s.add(box(-0.1, 0.86, k * 0.988, 5.0, 0.08, 0.02, 0), YELLOW, PAINT); s.add(box(1.86, 1.42, k * 1.12, 0.1, 0.3, 0.2, 0.03), DARK, MATT);
    for (const x of [-1.75, 1.78]) { s.add(new THREE.CylinderGeometry(0.37, 0.37, 0.24, 16).rotateX(Math.PI / 2).translate(x, 0.37, k * 0.87), '#141416', MATT); s.add(new THREE.CylinderGeometry(0.2, 0.19, 0.26, 10).rotateX(Math.PI / 2).translate(x, 0.37, k * 0.875), '#b3b8bc', { rough: 0.4, metal: 0.6 }); }
    s.add(box(2.66, 0.92, k * 0.74, 0.06, 0.18, 0.3, 0.02), '#fff6e2', { rough: 0.15, glow: 1.2 }); s.add(box(-2.72, 1.2, k * 0.86, 0.05, 0.42, 0.14, 0.02), '#a01512', { rough: 0.3, glow: 0.5 });
  }
  s.add(new THREE.CylinderGeometry(0.09, 0.11, 0.17, 10).translate(0.2, 2.49, 0), '#ff7a10', { rough: 0.25, glow: 1.6 });
  f.add(prism(side, 1.96), '#eef0ef', { rough: 0.3 }); for (const x of [-1.75, 1.78]) f.add(box(x, 0.36, 0, 0.7, 0.7, 2.0, 0), '#141416', MATT); f.add(box(-0.5, 1.8, 0, 3.9, 0.7, 2.0, 0), '#1a2329', { rough: 0.05 }); f.add(box(-0.1, 0.98, 0, 5.0, 0.3, 2.0, 0), BLUE, PAINT);
  return [s, f];
}
/** A generator on wheels that gives an aircraft electricity, and a de-icing truck with its basket on a folded arm. */
function power(): Shape {
  const s = new Shape(); s.add(box(0, 0.95, 0, 2.9, 1.1, 1.5, 0.08), YELLOW, PAINT); s.add(box(0, 0.36, 0, 2.9, 0.14, 1.3, 0), DARK, MATT); for (const k of [-1, 1]) { for (let i = 0; i < 6; i++) s.add(box(-0.9 + i * 0.3, 1.0, k * 0.76, 0.2, 0.6, 0.02, 0), DARK, MATT); for (const x of [-0.9, 0.9]) s.add(new THREE.CylinderGeometry(0.27, 0.27, 0.18, 12).rotateX(Math.PI / 2).translate(x, 0.27, k * 0.66), '#141416', MATT); }
  s.add(bar([1.4, 0.4, 0], [2.3, 0.35, 0], 0.04, 6), STEEL, METAL); s.add(new THREE.TorusGeometry(0.34, 0.07, 6, 14).translate(-0.9, 1.1, 0.82), '#1a1a1c', MATT); s.add(bar([-1.1, 1.5, 0.4], [-1.1, 1.85, 0.4], 0.06, 8), DARK, METAL);
  return s;
}

/** What moves: vans and others on the road. People use the shapes of crews.ts. */
export function defineYard(fleet: Fleet) { const [n, f] = crewVan(), all = vehicleShapes(); fleet.define('crew van', n, f, 12); fleet.define('road van', all.van![0], all.van![1], 4); fleet.define('road suv', all.suv![0], all.suv![1], 4); }

const M = new THREE.Matrix4(), O = new THREE.Matrix4(), V = new THREE.Vector3(), PALE = new THREE.Color('#e8e9e8'), WHITE_CAR = new THREE.Color('#f1f2f0');
/** Equipment that waits in front of the station; put there once. */
export function parkYard(fleet: Fleet) {
  const all = vehicleShapes(false), need: Record<string, number> = { belt: 5, 'belt ramp': 5, loader: 3, 'loader bridge': 3, 'loader deck': 3, tractor: 9, bags: 27, pallets: 4, boxes: 6, stairs: 2, galley: 2, 'galley box': 2 };
  for (const [name, n] of Object.entries(need)) fleet.define(`yard ${name}`, all[name]![0], all[name]![1], n);
  fleet.define('yard power', power(), null, 8); fleet.define('yard van', ...crewVan(), 2);
  const put = (name: string, x: number, z: number, a: number, dx = 0, y = 0, tint = PALE) => fleet.put(`yard ${name}`, M.makeRotationY(-a).scale(V.setScalar(K)).setPosition(x, 0, z).multiply(O.makeTranslation(dx, y, 0)), tint), S = Math.PI / 2;
  // baggage trains, nose to the apron: a tractor and three carts each
  for (let i = 0; i < 9; i++) { const x = -259 + i * 6; if (i !== 4) put('tractor', x, -672.4, S); for (const d of [3.6, 7.5, 11.4]) if (i !== 6 || d < 5) put('bags', x, -672.4 - d * K, S); }
  for (let i = 0; i < 2; i++) for (const d of [0, 4.2]) put('pallets', -203 + i * 6, -674 - d * K, S, 0, 0, i ? new THREE.Color('#4a2c16') : new THREE.Color('#3b1a6e'));
  for (let i = 0; i < 3; i++) for (const d of [0, 3.5]) put('boxes', -190.5 + i * 6, -674.6 - d * K, S);
  // belt loaders, container loaders, stairs, catering
  for (let i = 0; i < 5; i++) { const x = -146 + i * 8; put('belt', x, -683, S); put('belt ramp', x, -683, S, -2.75, 0.95); }
  for (let i = 0; i < 3; i++) { const x = -106 + i * 8; put('loader', x, -683, S); put('loader bridge', x, -683, S, 0, 0.75); put('loader deck', x, -683, S, 0, 0.75); }
  for (let i = 0; i < 2; i++) { put('stairs', -82 + i * 8, -683, S); put('galley', -66 + i * 8, -684, S, 0, 0, new THREE.Color(i ? '#c8392b' : '#1f4e8c')); put('galley box', -66 + i * 8, -684, S, 0, 1.05, new THREE.Color(i ? '#c8392b' : '#1f4e8c')); }
  for (let i = 0; i < 8; i++) put('power', -258 + i * 8, -653, i % 3 === 1 ? S : -S);
  // under repair in the hall
  put('tractor', -217, -737, S); put('van', -203.5, -738, S); put('belt', -219, -748, 0.3);
}

const at = (x: number, z: number, heading: number, scale = K) => M.makeRotationY(-heading).scale(V.setScalar(scale)).setPosition(x, 0, z);
/** Lists what moves for this picture. `k` lies between the last two steps of the simulation. */
export function drawYard(fleet: Fleet, y: Yard, k: number) {
  const put = (name: string, c: Car, tint?: THREE.Color) => fleet.put(name, at(c.x0 + (c.x - c.x0) * k, c.z0 + (c.z - c.z0) * k, c.heading0 + wrapAngle(c.heading - c.heading0) * k), tint);
  for (const v of y.vans) put('crew van', v);
  for (const c of y.others) put(c.kind === 'tractor' ? 'tractor' : `road ${c.kind}`, c, WHITE_CAR);
  for (const w of y.walkers()) {
    const swing = w.walking ? Math.sin(w.far * 3.4) * 0.5 : 0;
    fleet.put('person', at(w.x, w.z, w.heading));
    for (const e of [-1, 1]) { at(w.x, w.z, w.heading); fleet.put('leg', M.multiply(O.makeRotationZ(swing * e).setPosition(0, 0.9, e * 0.1))); }
  }
}
export const CREW_STATION = BUILDINGS.find((b) => b.id === 'crew')!;

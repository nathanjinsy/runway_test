import * as THREE from 'three';
import { atmospheric, flatSky } from './atmosphere';
import { noiseMap, solid } from './facades';
import { Shape, box, prism } from './parts';
import type { LampKind, TownLamp } from './night';

/**
 * The land around the airport, laid out the way much of the American Midwest is: straight roads every mile or so,
 * north to south and east to west, with fields, farms, suburbs and warehouses between them, and a city on the horizon.
 */
/** Inside this rectangle lies the airport, drawn by ground.ts. */
export const AIRPORT = [-1745, -1230, 1745, 1370] as const;
type R4 = readonly [x0: number, z0: number, x1: number, z1: number];
const enum Land { Pasture, Wheat, Soil, Crop, Young, Road, Lawn, Yard, Lake, Woods, Pivot, Highway, Homes }

export interface TreeSpot { x: number; z: number; h: number }
/** Something with walls that throws a shadow: middle, half sizes, height. */
export interface Block { x: number; z: number; w: number; d: number; h: number }
export interface Country {
  group: THREE.Group;
  trees: TreeSpot[];
  blocks: Block[];
  /** Straight roads for cars, from one end to the other. */
  roads: { x0: number; z0: number; x1: number; z1: number; lanes: number }[];
  /** Street lamps, lit windows and yard lamps. */
  lamps: TownLamp[];
}
/** How brightly the windows of the city shine; set with the time of day. */
export const cityGlow = { value: 0 };

const seeded = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
/** Lines of the road grid. The innermost ones run just outside the airport fence. */
const XS = [-13000, -9800, -8200, -6600, -5000, -3400, -1800, 1800, 3400, 5000, 6600, 8200, 9800, 13000], ZS = [-13000, -9300, -7700, -6100, -4500, -2900, -1290, 1430, 3030, 4630, 6230, 7830, 9430, 13000];

export function createCountry(ground: Record<string, THREE.IUniform>): Country {
  const rnd = seeded(90210), group = new THREE.Group(), trees: TreeSpot[] = [], blocks: Block[] = [], roads: Country['roads'] = [];
  const pos: number[] = [], rect: number[] = [], look: number[] = [], idx: number[] = [];
  // the lamps have their own random numbers, so that the land stays as it was
  const lamps: TownLamp[] = [], rl = seeded(4711), lamp = (x: number, y: number, z: number, kind: LampKind) => { lamps.push({ x, y, z, kind }); };
  /** Street lamps along a line. */
  const lampRow = (x0: number, z0: number, x1: number, z1: number, gap: number, kind: LampKind, y = 7) => { const l = Math.hypot(x1 - x0, z1 - z0); for (let s = gap * 0.5; s < l; s += gap) lamp(x0 + ((x1 - x0) * s) / l, y, z0 + ((z1 - z0) * s) / l, kind); };
  const land = (r: R4, kind: Land, across = false, seed = rnd()) => {
    if (r[2] - r[0] < 0.5 || r[3] - r[1] < 0.5) return;
    const k = pos.length / 3;
    for (const [x, z] of [[r[0], r[1]], [r[0], r[3]], [r[2], r[3]], [r[2], r[1]]] as const) { pos.push(x, 0, z); rect.push(...r); look.push(kind, seed, across ? 1 : 0); }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  /** Low trees and houses only where approaching aircraft come in. */
  const inApproach = (x: number, z: number) => [0, 431, 943].some((r) => Math.abs(z - r) < 90) && Math.abs(x) < 3600;
  const tree = (x: number, z: number, h: number) => { if (!inApproach(x, z)) trees.push({ x, z, h: h * (0.85 + rnd() * 0.5) }); };
  const row = (x0: number, z0: number, x1: number, z1: number, h: number, gap: number, share = 1) => { const l = Math.hypot(x1 - x0, z1 - z0); for (let s = rnd() * gap; s < l; s += gap * (0.6 + rnd() * 0.8)) if (rnd() < share) tree(x0 + ((x1 - x0) * s) / l + (rnd() - 0.5) * 4, z0 + ((z1 - z0) * s) / l + (rnd() - 0.5) * 4, h); };

  // ---- buildings of the countryside
  const houses: { x: number; z: number; a: number; s: number; tone: number }[] = [], barns: { x: number; z: number; a: number }[] = [], big = new Shape();
  const house = (x: number, z: number, a: number) => { if (inApproach(x, z)) return; const s = 0.9 + rnd() * 0.35; houses.push({ x, z, a, s, tone: Math.floor(rnd() * 6) }); if (rl() < 0.62) lamp(x + Math.sin(a) * 6.4 * s, 1.9, z + Math.cos(a) * 6.4 * s, 'window'); blocks.push({ x, z, w: 8.5 * s, d: 6 * s, h: 6.5 * s }); };
  const farm = (x: number, z: number) => {
    if (inApproach(x, z)) return;
    house(x, z, Math.floor(rnd() * 4) * (Math.PI / 2)); const a = Math.floor(rnd() * 2) * (Math.PI / 2);
    lamp(x + 27, 6, z + 10, 'yard'); barns.push({ x: x + 42, z: z + 18, a }); blocks.push({ x: x + 42, z: z + 18, w: a ? 9 : 16, d: a ? 16 : 9, h: 10 });
    for (let i = 0; i < 9; i++) tree(x - 26 + rnd() * 90, z - 26 - rnd() * 12, 13);
    for (let i = 0; i < 4; i++) tree(x - 30 + rnd() * 6, z - 20 + rnd() * 50, 12);
  };
  const warehouse = (r: R4) => {
    const w = r[2] - r[0], d = r[3] - r[1], x = (r[0] + r[2]) / 2, z = (r[1] + r[3]) / 2, h = 9 + rnd() * 5, wall = ['#d9dad7', '#c9cdd0', '#dcd3c2', '#b9c3c9', '#e4e4e0'][Math.floor(rnd() * 5)]!, band = ['#1f4e8c', '#b3372c', '#3c6b4f', '#d18a1f', '#4c4f54'][Math.floor(rnd() * 5)]!;
    if (inApproach(x, z)) return;
    big.add(box(x, h / 2, z, w, h, d, 0), wall, { rough: 0.7 }); big.add(box(x, h - 0.8, z, w + 0.3, 1.2, d + 0.3, 0), band, { rough: 0.6 }); big.add(box(x, h + 0.1, z, w - 1.6, 0.4, d - 1.6, 0), '#cfd1cf', { rough: 0.8 });
    for (let i = 0; i < 3 + w / 40; i++) big.add(box(x + (rnd() - 0.5) * w * 0.8, h + 1, z + (rnd() - 0.5) * d * 0.7, 4 + rnd() * 3, 1.8, 3, 0), '#a5aaac', { rough: 0.6 });
    for (let q = -w / 2 + 6; q < w / 2 - 4; q += 8) big.add(box(x + q, 2.1, z + d / 2 + 0.06, 3.6, 4.2, 0.1, 0), '#6c7276', { rough: 0.6, glow: 0.02 });
    blocks.push({ x, z, w: w / 2, d: d / 2, h });
    lampRow(x - w / 2, z + d / 2 + 1, x + w / 2, z + d / 2 + 1, 34, rl() < 0.65 ? 'cool' : 'street', 6.5); if (rl() < 0.6) lampRow(x - w / 2 - 1, z - d / 2, x - w / 2 - 1, z + d / 2, 40, 'yard', 6.5);
  };

  // ---- kinds of blocks between the roads
  const fields = (r: R4, depth: number) => {
    const w = r[2] - r[0], d = r[3] - r[1];
    if (depth > 0 && Math.max(w, d) > 320 && rnd() < 0.93) {
      const t = [0.5, 0.5, 0.33, 0.67, 0.4][Math.floor(rnd() * 5)]!;
      if (w > d * (0.8 + rnd() * 0.4)) { const x = r[0] + w * t; fields([r[0], r[1], x, r[3]], depth - 1); fields([x, r[1], r[2], r[3]], depth - 1); if (rnd() < 0.3) row(x, r[1], x, r[3], 11, 13, 0.85); }
      else { const z = r[1] + d * t; fields([r[0], r[1], r[2], z], depth - 1); fields([r[0], z, r[2], r[3]], depth - 1); if (rnd() < 0.3) row(r[0], z, r[2], z, 11, 13, 0.85); }
      return;
    }
    const k = rnd(), square = w > 560 && d > 560;
    land(r, square && rnd() < 0.6 ? Land.Pivot : k < 0.2 ? Land.Pasture : k < 0.38 ? Land.Wheat : k < 0.5 ? Land.Soil : k < 0.82 ? Land.Crop : Land.Young, rnd() < 0.5);
  };
  /** Woods; far away there are fewer and larger trees. */
  const woods = (r: R4) => { land(r, Land.Woods); const near = Math.hypot((r[0] + r[2]) / 2, (r[1] + r[3]) / 2) < 4300, n = Math.round(((r[2] - r[0]) * (r[3] - r[1])) / (near ? 600 : 1900)); for (let i = 0; i < n; i++) tree(r[0] + 6 + rnd() * (r[2] - r[0] - 12), r[1] + 6 + rnd() * (r[3] - r[1] - 12), near ? 18 : 25); };
  /** Suburbs too far away to see single houses: roofs and streets are painted on the ground, only trees stand up. */
  const homes = (r: R4) => {
    for (let z = r[1] + 66; z < r[3]; z += 132) { lampRow(r[0], z, r[2], z, 66, 'street'); for (let x = r[0] + 15; x < r[2]; x += 30) for (const e of [-1, 1]) if (rl() < 0.42) lamp(x + rl() * 6, 1.9, z + e * 20, 'window'); }
    land(r, Land.Homes); const n = Math.round(((r[2] - r[0]) * (r[3] - r[1])) / 3600); for (let i = 0; i < n; i++) tree(r[0] + rnd() * (r[2] - r[0]), r[1] + rnd() * (r[3] - r[1]), 12); };
  const suburb = (r: R4) => {
    // streets along X, houses on both sides, one street across
    const mid = (r[0] + r[2]) / 2, step = 132, n = Math.floor((r[3] - r[1]) / step), rest = (r[3] - r[1] - n * step) / 2;
    for (const [a, b] of [[r[0], mid - 5], [mid + 5, r[2]]] as const) {
      land([a, r[1], b, r[1] + rest], Land.Lawn); land([a, r[3] - rest, b, r[3]], Land.Lawn);
      for (let i = 0; i < n; i++) {
        const z = r[1] + rest + i * step, c = z + step / 2;
        land([a, z, b, c - 5], Land.Lawn); land([a, c - 5, b, c + 5], Land.Road, false, 0.02); lampRow(a, c + 6, b, c + 6, 62, 'street'); land([a, c + 5, b, z + step], Land.Lawn);
        for (let x = a + 20; x < b - 14; x += 29 + rnd() * 9) for (const e of [-1, 1]) { if (rnd() < 0.07) { tree(x, c + e * 26, 14); continue; } house(x + (rnd() - 0.5) * 4, c + e * (25 + rnd() * 5), e > 0 ? Math.PI : 0); if (rnd() < 0.5) tree(x + 11 + rnd() * 5, c + e * (13 + rnd() * 6), 10); if (rnd() < 0.6) tree(x + (rnd() - 0.5) * 18, c + e * (46 + rnd() * 14), 14); }
      }
    }
    land([mid - 5, r[1], mid + 5, r[3]], Land.Road, true, 0.02);
  };
  const industry = (r: R4) => {
    land(r, Land.Yard);
    const nx = Math.max(1, Math.round((r[2] - r[0]) / 210)), nz = Math.max(1, Math.round((r[3] - r[1]) / 170)), w = (r[2] - r[0]) / nx, d = (r[3] - r[1]) / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { if (rnd() < 0.12) continue; const x = r[0] + (i + 0.5) * w, z = r[1] + (j + 0.5) * d, bw = w * (0.45 + rnd() * 0.28), bd = d * (0.36 + rnd() * 0.24); warehouse([x - bw / 2, z - bd / 2 - 8, x + bw / 2, z + bd / 2 - 8]); }
    row(r[0], r[3] - 4, r[2], r[3] - 4, 10, 16, 0.8);
  };

  // ---- the grid
  const lakeAt: R4 = [-6600, 1430, -5000, 3030];
  const wide = (v: number) => (v === -1290 || v === 1800 || v === -1800 ? 17 : 7);
  for (let i = 0; i < XS.length - 1; i++) for (let j = 0; j < ZS.length - 1; j++) {
    const X0 = XS[i]!, X1 = XS[i + 1]!, Z0 = ZS[j]!, Z1 = ZS[j + 1]!;
    if (X0 >= -1800 && X1 <= 1800 && Z0 >= -1290 && Z1 <= 1430) continue; // the airport itself
    const r: R4 = [X0 + wide(X0), Z0 + wide(Z0), X1 - wide(X1), Z1 - wide(Z1)], cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2, far = Math.hypot(cx, cz), outer = far > 9000;
    if (X0 === lakeAt[0] && Z0 === lakeAt[1]) { land(r, Land.Lake, false, 0.37); for (let k = 0; k < 260; k++) { const a = rnd() * 6.283, q = 0.80 + rnd() * 0.24; tree(cx + Math.cos(a) * 790 * q * (Math.abs(Math.cos(a)) > 0.7 ? 1 : 1.1), cz + Math.sin(a) * 790 * q, 14); } continue; }
    if (outer) { land(r, [Land.Crop, Land.Wheat, Land.Pasture, Land.Woods, Land.Young][Math.floor(rnd() * 5)]!, rnd() < 0.5); continue; }
    const quarter = (fn: (q: R4, n: number) => void) => { const mx = (r[0] + r[2]) / 2, mz = (r[1] + r[3]) / 2; fn([r[0], r[1], mx, mz], 0); fn([mx, r[1], r[2], mz], 1); fn([r[0], mz, mx, r[3]], 2); fn([mx, mz, r[2], r[3]], 3); };
    const north = cz < -1290, beside = cz > -1290 && cz < 1430;
    if (north && cz > -3000 && Math.abs(cx) < 2700) quarter((q, n) => { if (n >= 2) industry(q); else suburb(q); });
    else if (north && cz > -6500 && far < 7600) quarter((q) => { const k = rnd(); if (k < 0.5) homes(q); else if (k < 0.64) woods(q); else if (k < 0.72 && far < 5000) industry(q); else fields(q, 2); });
    else if (beside) { fields(r, 5); }
    else quarter((q) => { const k = rnd(); if (k < 0.13) woods(q); else if (k < 0.19) homes(q); else fields(q, 3); });
    if (!north || rnd() < 0.3) { const n = 1 + Math.floor(rnd() * 3); for (let k = 0; k < n; k++) farm(rnd() < 0.5 ? r[0] + 50 : r[2] - 100, r[1] + 80 + rnd() * (r[3] - r[1] - 160)); }
    row(r[0] + 2, r[1] + 3, r[2] - 2, r[1] + 3, 11, far < 4500 ? 26 : 60, 0.45); row(r[0] + 3, r[1], r[0] + 3, r[3], 11, far < 4500 ? 26 : 60, 0.4);
  }
  // roads: every grid line, cut at the crossings so that nothing lies double
  for (const [j, z] of ZS.entries()) for (let i = 0; i < XS.length - 1; i++) { const h = wide(z); land([XS[i]! + wide(XS[i]!), z - h, XS[i + 1]! - wide(XS[i + 1]!), z + h], h > 10 ? Land.Highway : Land.Road, false, 0.3); if (j && i) continue; }
  for (const x of XS) for (let j = 0; j < ZS.length - 1; j++) { const h = wide(x); if (x > -1800 && x < 1800) continue; land([x - h, ZS[j]! + wide(ZS[j]!), x + h, ZS[j + 1]! - wide(ZS[j + 1]!)], h > 10 ? Land.Highway : Land.Road, true, 0.3); }
  for (const x of XS) for (const z of ZS) land([x - wide(x), z - wide(z), x + wide(x), z + wide(z)], Land.Road, false, 0.02);
  for (const z of ZS.slice(1, -1)) roads.push({ x0: XS[1]!, z0: z, x1: XS[XS.length - 2]!, z1: z, lanes: wide(z) > 10 ? 2 : 1 });
  for (const x of XS.slice(1, -1)) roads.push({ x0: x, z0: ZS[1]!, x1: x, z1: ZS[ZS.length - 2]!, lanes: wide(x) > 10 ? 2 : 1 });
  // lamps at the crossings, and all along the highways near the airport and the city
  for (const x of XS.slice(1, -1)) for (const z of ZS.slice(1, -1)) { if (Math.abs(x) < 1800 && z > -1290 && z < 1430) continue; const h = Math.max(wide(x), wide(z)); for (const e of [-1, 1]) { lamp(x + e * (h + 2), 9, z + h + 2, 'street'); lamp(x - e * (h + 2), 9, z - h - 2, 'street'); } }
  for (const [x0, x1] of [[-5000, 5000]] as const) lampRow(x0, -1290, x1, -1290, 58, 'street', 11);
  for (const x of [-1800, 1800]) lampRow(x, -4500, x, 1430, 62, 'cool', 11);
  // the city: streets between the towers, and red lamps on the tallest
  for (let i = 0; i < 2600; i++) { const a = rl() * 6.283, q = 2100 * Math.sqrt(rl()); lamp(-5600 + Math.cos(a) * q, 7 + rl() * 12, -8700 + Math.sin(a) * q * 0.75, rl() < 0.7 ? 'street' : rl() < 0.5 ? 'cool' : 'window'); }
  // plain land from the last road to the hills
  for (const r of [[-42000, -42000, 42000, -13007], [-42000, 13007, 42000, 42000], [-42000, -13007, -13007, 13007], [13007, -13007, 42000, 13007]] as const) land(r, Land.Pasture, false, 0.5);
  // strips between the fence and the roads around it
  const [a0, b0, a1, b1] = AIRPORT;
  for (const r of [[-1783, -1273, a0, 1413], [a1, -1273, 1783, 1413], [a0, -1273, 282, b0], [298, -1273, a1, b0], [a0, b1, a1, 1413]] as const) land(r, Land.Pasture, false, 0.5);
  land([282, -1273, 298, b0], Land.Road, true, 0.3); // the way to the terminal
  row(-1730, -1246, 260, -1246, 13, 17); row(320, -1246, 1730, -1246, 13, 17); row(-1700, 1392, 1700, 1392, 12, 24, 0.8);

  // ---- the ground itself
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setAttribute('aRect', new THREE.Float32BufferAttribute(rect, 4)); geo.setAttribute('aLook', new THREE.Float32BufferAttribute(look, 3)); geo.setIndex(idx);
  const mat = atmospheric(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), (s) => {
    Object.assign(s.uniforms, { uNoise: noiseMap, uCol: ground.uCol!, uMean: ground.uMean!, cGrass: ground.cGrass!, cGrassDry: ground.cGrassDry!, cField: ground.cField! });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRect; attribute vec3 aLook; flat varying vec4 vRect; flat varying vec3 vLook; varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRect = aRect; vLook = aLook; vW = position;');
    s.fragmentShader = flatSky(s.fragmentShader, 'cRough < 0.5').replace('#include <common>', `#include <common>
flat varying vec4 vRect; flat varying vec3 vLook; varying vec3 vW; uniform sampler2D uNoise; uniform highp sampler2DArray uCol; uniform vec3 uMean[7]; uniform vec3 cGrass, cGrassDry, cField; uniform float uTime;
float cRough; vec2 cBump;`)
      .replace('#include <map_fragment>', COUNTRY_MAIN)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(normalize(vec3(cBump.x, 1.0, cBump.y)), 0.0)).xyz);');
  }, 'country');
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = false; m.frustumCulled = false; m.renderOrder = 9;
  group.add(m);

  // ---- houses: three shapes in groups of nearby ones, so that whole groups can be skipped
  const kinds = [houseShape(0), houseShape(1), houseShape(2)].map((s) => s.build()), wall = ['#d8d3c6', '#c7cdd1', '#b9a68c', '#e6e4de', '#a4aeb3', '#c4b49a'].map((c) => new THREE.Color(c));
  const houseMat = solid(), cells = new Map<string, typeof houses>(), M = new THREE.Matrix4(), S = new THREE.Vector3();
  houses.forEach((h, i) => { const key = `${i % 3} ${Math.floor(h.x / 1600)} ${Math.floor(h.z / 1600)}`; (cells.get(key) ?? cells.set(key, []).get(key)!).push(h); });
  for (const [key, list] of cells) {
    const g = kinds[Number(key[0])]!.clone(), im = new THREE.InstancedMesh(g, houseMat, list.length), tint = new Float32Array(list.length * 3);
    list.forEach((h, i) => { M.makeRotationY(h.a).scale(S.setScalar(h.s)).setPosition(h.x, 0, h.z); im.setMatrixAt(i, M); wall[h.tone]!.toArray(tint, i * 3); });
    g.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3)); im.computeBoundingSphere(); im.castShadow = false; im.receiveShadow = false; group.add(im);
  }
  const barn = barnShape().build(), bm = new THREE.InstancedMesh(barn, houseMat, barns.length); barn.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(barns.length * 3).fill(1), 3));
  barns.forEach((b, i) => bm.setMatrixAt(i, M.makeRotationY(b.a).setPosition(b.x, 0, b.z))); bm.computeBoundingSphere(); group.add(bm);
  // two water towers
  for (const [x, z] of [[-2450, -2330], [3050, -3700]] as const) {
    big.add(new THREE.SphereGeometry(8.5, 24, 14).scale(1, 0.75, 1).translate(x, 38, z), '#e6e9ea', { rough: 0.4 }); big.add(new THREE.CylinderGeometry(1.9, 3.4, 34, 14).translate(x, 17, z), '#e6e9ea', { rough: 0.4 }); blocks.push({ x, z, w: 8, d: 8, h: 40 });
  }
  const bigMesh = new THREE.Mesh(big.build(), solid()); group.add(bigMesh);
  group.add(skyline(rnd));
  for (const [x, z] of [[-2450, -2330], [3050, -3700]] as const) lamp(x, 45.5, z, 'beacon');
  return { group, trees, blocks, roads, lamps };
}

/** A family house with a gable roof; the wall takes the colour of each copy. */
function houseShape(kind: number): Shape {
  const s = new Shape(), W = { rough: 0.8, tint: 1 }, roof = ['#4a443f', '#5d4a3d', '#3f454b'][kind]!, R = { rough: 0.9 };
  // few triangles: four walls, two gable ends, two sides of the roof
  const gable = (x: number, z: number, w: number, d: number, h: number, up: number, turn = false) => {
    const flat = (pts: number[][]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); g.setIndex(pts.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]); g.computeVertexNormals(); return (turn ? g.rotateY(Math.PI / 2) : g).translate(x, 0, z); };
    const a = w / 2, b = d / 2, o = a + 0.6, e = b + 0.5, low = h - (up * 0.6) / a;
    s.add(flat([[a, 0, b], [a, 0, -b], [a, h, -b], [a, h, b]]), '#ffffff', W); s.add(flat([[-a, 0, -b], [-a, 0, b], [-a, h, b], [-a, h, -b]]), '#ffffff', W);
    s.add(flat([[-a, 0, b], [a, 0, b], [a, h, b], [-a, h, b]]), '#ffffff', W); s.add(flat([[a, 0, -b], [-a, 0, -b], [-a, h, -b], [a, h, -b]]), '#ffffff', W);
    s.add(flat([[-a, h, b], [a, h, b], [0, h + up, b]]), '#ffffff', W); s.add(flat([[a, h, -b], [-a, h, -b], [0, h + up, -b]]), '#ffffff', W);
    s.add(flat([[o, low, e], [o, low, -e], [0, h + up + 0.1, -e], [0, h + up + 0.1, e]]), roof, R); s.add(flat([[-o, low, -e], [-o, low, e], [0, h + up + 0.1, e], [0, h + up + 0.1, -e]]), roof, R);
  };
  if (kind === 0) { gable(0, 0, 9, 15, 3.4, 2.8, true); gable(-5.5, 4.2, 6.5, 7, 2.9, 1.9); }
  else if (kind === 1) { gable(0, 0, 9.5, 13, 5.6, 2.9, true); gable(8.2, 1.6, 7, 6.2, 2.8, 1.7, true); }
  else { gable(0, 0, 10, 17, 3.1, 2.3, true); s.add(box(3.4, 4.9, -1.6, 0.9, 2.4, 0.9, 0), '#8a5a48', R); }
  // windows and a drive to the street
  for (const x of [-4, 0.5, 4]) s.add(new THREE.PlaneGeometry(1.5, 1.2).translate(x, 1.8, kind === 1 ? 4.8 : kind === 0 ? 4.55 : 5.05), '#1a2127', { rough: 0.1 });
  return s;
}
function barnShape(): Shape {
  const s = new Shape(), R = { rough: 0.85 };
  s.add(prism([[-8, 0], [8, 0], [8, 5], [5.4, 8.2], [0, 10], [-5.4, 8.2], [-8, 5]], 30).rotateY(Math.PI / 2), '#8c2f27', R);
  for (const e of [-1, 1]) { s.add(prism([[e * 8.4, 4.8], [e * 5.5, 8.4], [e * 5.5, 8.65], [e * 8.5, 5.0]].sort(() => 0) as [number, number][], 31).rotateY(Math.PI / 2), '#8b9195', { rough: 0.6, metal: 0.3 }); s.add(prism([[e * 5.5, 8.35], [0, 10.15], [0, 10.4], [e * 5.5, 8.62]], 31).rotateY(Math.PI / 2), '#9aa0a4', { rough: 0.6, metal: 0.3 }); }
  s.add(new THREE.CylinderGeometry(3.2, 3.2, 15, 16).translate(22, 7.5, 5), '#c9ccce', { rough: 0.5, metal: 0.4 }).add(new THREE.SphereGeometry(3.2, 16, 6, 0, 6.3, 0, 1.6).scale(1, 0.7, 1).translate(22, 15, 5), '#dfe2e3', { rough: 0.45, metal: 0.4 }).add(new THREE.CylinderGeometry(2.3, 2.3, 11, 14).translate(22, 5.5, -3), '#b9bdc0', { rough: 0.5, metal: 0.4 });
  return s;
}

/** A city far to the north-west: towers with rows of windows that light up in the evening. */
function skyline(rnd: () => number): THREE.Mesh {
  const list: THREE.BufferGeometry[] = [], cx = -5600, cz = -8700, one = (x: number, z: number, w: number, d: number, h: number, seed: number) => {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, h / 2, z), n = g.attributes.position!.count; g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(n).fill(seed), 1)); g.deleteAttribute('uv'); list.push(g);
  };
  for (let i = 0; i < 150; i++) {
    const a = rnd() * 6.283, r = 1500 * Math.sqrt(rnd()), centre = Math.exp(-((r / 620) ** 2)), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r * 0.7, h = 22 + rnd() * 45 + centre * (60 + rnd() * 210), w = 26 + rnd() * 30, d = 26 + rnd() * 30, seed = rnd();
    one(x, z, w, d, h, seed);
    if (h > 130) { one(x, z, w * 0.72, d * 0.72, h * 1.14, seed); if (rnd() < 0.5) one(x, z, 3, 3, h * 1.36, 0.01); }
  }
  let count = 0; const pos: number[] = [], nor: number[] = [], seed: number[] = [], idx: number[] = [];
  for (const g of list) { pos.push(...(g.attributes.position!.array as Float32Array)); nor.push(...(g.attributes.normal!.array as Float32Array)); seed.push(...(g.attributes.aSeed!.array as Float32Array)); for (const i of g.index!.array as Uint16Array) idx.push(i + count); count += g.attributes.position!.count; g.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1)); g.setIndex(idx);
  const m = atmospheric(new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.2 }), (s) => {
    s.uniforms.uGlow = cityGlow;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSeed; varying float vSeed; varying vec3 vP, vNn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeed = aSeed; vP = position; vNn = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlow; varying float vSeed; varying vec3 vP, vNn;\nfloat hc(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }')
      .replace('#include <map_fragment>', `
  vec3 base = vSeed < 0.3 ? vec3(0.34, 0.31, 0.27) : vSeed < 0.6 ? vec3(0.20, 0.26, 0.31) : vSeed < 0.8 ? vec3(0.42, 0.42, 0.41) : vec3(0.15, 0.21, 0.27);
  vec2 u = vec2(abs(vNn.x) > 0.5 ? vP.z : vP.x, vP.y) / vec2(5.0, 4.0); vec2 fw2 = fwidth(u); float near1 = 1.0 - smoothstep(0.3, 0.9, max(fw2.x, fw2.y));
  float pane = abs(vNn.y) > 0.5 || vSeed < 0.02 ? 0.0 : step(0.22, fract(u.x)) * step(0.35, fract(u.y)); float litK = step(0.45, hc(vec3(floor(u), floor(vSeed * 97.0))));
  diffuseColor.rgb = mix(base, vec3(0.05, 0.08, 0.10), mix(0.45, pane, near1) * step(0.02, vSeed));`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1.0, 0.78, 0.48) * mix(0.24, pane * litK, near1) * step(0.02, vSeed) * step(abs(vNn.y), 0.5) * uGlow;');
  }, 'city');
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = true; mesh.name = 'city';
  return mesh;
}

const COUNTRY_MAIN = /* glsl */ `
{
  vec2 w = vW.xz, lo = w - vRect.xy, hi = vRect.zw - w; float kind = floor(vLook.x + 0.5), seed = vLook.y; bool across = vLook.z > 0.5;
  vec2 pxv = fwidth(w); float px = max(pxv.x, pxv.y), farK = smoothstep(0.05, 0.6, px);
  float edge = min(min(lo.x, lo.y), min(hi.x, hi.y));
  vec4 N0 = texture2D(uNoise, w / 2300.0), N1 = texture2D(uNoise, w.yx / 410.0 + seed * 7.0), N2 = texture2D(uNoise, w / 27.0);
  vec2 dx = dFdx(w), dy = dFdy(w); float l1 = 1.0, l2 = 1.0;
  if (px < 1.6) l1 = dot(textureGrad(uCol, vec3(w / 3.1, 5.0), dx / 3.1, dy / 3.1).rgb / uMean[5], vec3(0.33));
  if (px < 6.0) l2 = dot(textureGrad(uCol, vec3(w.yx / 19.0, 6.0), dx.yx / 19.0, dy.yx / 19.0).rgb / uMean[6], vec3(0.33));
  float grain = mix(l1, 1.0, 0.25 + 0.6 * farK) * mix(l2, 1.0, 0.55 + 0.35 * farK);
  vec3 c = mix(cGrass, cGrassDry, smoothstep(0.4, 0.85, N1.x * 0.6 + N0.y * 0.45) * 0.75); cRough = 0.95; cBump = vec2(0.0);
  float s = across ? w.x : w.y; // rows run along the other axis
  float rowsK = 0.0, rowsW = 1.0;
  if (kind == 1.0) { c = vec3(0.40, 0.30, 0.125); rowsK = 0.10; rowsW = 3.0; }
  else if (kind == 2.0) { c = vec3(0.165, 0.112, 0.070); rowsK = 0.16; rowsW = 1.6; }
  else if (kind == 3.0) { c = cGrass * vec3(0.62, 0.80, 0.55); rowsK = 0.22; rowsW = 1.5; }
  else if (kind == 4.0) { c = mix(cField, vec3(0.19, 0.235, 0.075), 0.5); rowsK = 0.14; rowsW = 2.4; }
  else if (kind == 9.0) { c = cGrass * vec3(0.42, 0.52, 0.36); }
  else if (kind == 6.0) { c = mix(cGrass * vec3(0.95, 1.08, 0.86), cGrassDry, 0.35 * N1.y); c *= 0.9 + 0.2 * step(0.5, fract(sin(floor(w.x / 29.0) * 12.9 + floor(w.y / 66.0) * 78.2) * 437.5)); }
  else if (kind == 10.0) {
    // a field watered by an arm that turns round its middle
    vec2 mid = (vRect.xy + vRect.zw) * 0.5, d = w - mid; float r = min(vRect.z - vRect.x, vRect.w - vRect.y) * 0.485, q = length(d); vec3 dry = mix(cGrassDry, vec3(0.30, 0.235, 0.13), 0.6);
    vec3 inC = seed < 0.5 ? cGrass * vec3(0.60, 0.86, 0.50) : mix(cField, vec3(0.36, 0.30, 0.10), 0.35); float ring1 = abs(fract(q / 52.0) - 0.5) * 52.0; inC *= 1.0 - 0.18 * (1.0 - smoothstep(0.6, 0.9 + px, 26.0 - ring1)) * (1.0 - smoothstep(4.0, 16.0, px));
    inC *= 0.9 + 0.2 * step(0.0, sin(atan(d.y, d.x) * 2.0 + seed * 30.0)); c = mix(inC, dry, smoothstep(-0.5 * px - 0.5, 0.5 * px + 0.5, q - r));
  }
  if (rowsK > 0.0) {
    // rows, and the pairs of wheel tracks a tractor leaves
    float rk = 1.0 - smoothstep(0.35, 1.1, pxv.x + pxv.y > 0.0 ? px / rowsW * 1.6 : 0.0); c *= 1.0 + rowsK * sin(s * 6.28318 / rowsW) * rk;
    float tr = abs(fract(s / 27.0) - 0.5) * 27.0, tk = 1.0 - smoothstep(0.35, 0.5 + px, abs(tr - 1.1)); c *= 1.0 - 0.30 * tk * (1.0 - smoothstep(1.5, 7.0, px));
    // bare headland along the border
    c = mix(mix(c, cGrassDry * 0.85, 0.55), c, smoothstep(5.0, 7.0 + px, edge));
  }
  if (kind == 5.0 || kind == 11.0) {
    float wide = across ? vRect.z - vRect.x : vRect.w - vRect.y, a = (across ? lo.x : lo.y) - wide * 0.5, along = across ? w.y : w.x, ab = abs(a), half1 = kind == 11.0 ? 14.5 : min(wide * 0.5, seed < 0.1 ? wide * 0.5 : 4.6);
    vec3 road = vec3(0.085, 0.085, 0.088) * (0.8 + 0.5 * N2.x) * mix(1.0, 0.9 + 0.2 * l2, 0.6);
    float ink = 0.0; float pa = px * 0.7;
    #define LINE(d, h) clamp((h + pa * 0.5 - abs(d)) / max(pa, 0.03), 0.0, 1.0) * min(1.0, h * 2.0 / max(pa, 1e-3))
    if (kind == 11.0) { float lane = LINE(ab - 6.4, 0.09) * step(fract(along / 12.0), 0.3); ink = max(max(LINE(ab - 2.6, 0.1), LINE(ab - 10.4, 0.1)), lane); if (ab < 2.2) { road = cGrassDry * 0.9 * grain; ink = 0.0; } }
    else if (seed > 0.1) ink = max(LINE(ab - (half1 - 0.5), 0.08), LINE(a, 0.09) * step(fract(along / 12.0), 0.35));
    road = mix(road, vec3(0.62, 0.60, 0.52), ink * 0.8);
    c = mix(road, c * grain, smoothstep(-0.5 * px - 0.2, 0.5 * px + 0.2, ab - half1)); cRough = 0.85; grain = 1.0;
  }
  else if (kind == 12.0) {
    // streets every 132 m with a row of roofs on either side; each roof has a bright and a dark half
    c = mix(cGrass * vec3(0.92, 1.04, 0.84), cGrassDry, 0.35 * N1.y); float st = abs(fract(lo.y / 132.0) - 0.5) * 132.0, sx = abs(fract(lo.x / 396.0) - 0.5) * 396.0; float side1 = step(0.5, fract(lo.y / 132.0));
    vec2 lot = vec2(lo.x / 30.0, floor(lo.y / 132.0) * 2.0 + side1), id = floor(lot); float h1 = fract(sin(dot(id, vec2(12.9898, 78.233)) + seed * 91.0) * 43758.5453), h2 = fract(h1 * 91.7);
    vec2 q = vec2((fract(lot.x) - 0.5) * 30.0, st - 27.0 - h2 * 4.0), hs = vec2(7.0 + 2.5 * h1, 5.0 + 1.6 * h2); vec2 o = hs - abs(q); float roof = clamp(min(o.x, o.y) / max(px, 0.3) + 0.5, 0.0, 1.0) * step(0.06, h1);
    vec3 rc = mix(vec3(0.115, 0.10, 0.092), vec3(0.20, 0.165, 0.135), h2) * (q.y * (side1 - 0.5) > 0.0 ? 1.45 : 0.72); c = mix(c, vec3(0.012, 0.014, 0.012), 0.55 * clamp(min(hs.x - abs(q.x + 3.0), hs.y - abs(q.y - 3.0)) + 0.5, 0.0, 1.0)); c = mix(c, rc, roof);
    float str = clamp((4.2 - min(st, sx)) / max(px, 0.3) + 0.5, 0.0, 1.0); c = mix(c, vec3(0.13, 0.13, 0.128), str); grain = mix(1.0, grain, 0.5);
  }
  else if (kind == 7.0) { c = vec3(0.20, 0.198, 0.19) * (0.8 + 0.4 * N2.y); vec2 bay = abs(fract(w / vec2(2.8, 11.0)) - 0.5); c = mix(c, vec3(0.5), 0.35 * step(0.46, bay.x) * step(0.5, fract(w.y / 22.0)) * (1.0 - smoothstep(0.4, 1.2, px))); c = mix(cGrass * grain, c, smoothstep(6.0, 8.0 + px, edge)); grain = 1.0; cRough = 0.85; }
  else if (kind == 8.0) {
    vec2 q = ((w - vRect.xy) / (vRect.zw - vRect.xy) - 0.5) * 2.0; float d = length(q * vec2(1.0, 1.08)) + (texture2D(uNoise, w / 1500.0 + 0.3).z - 0.5) * 0.55 + (texture2D(uNoise, w / 300.0).x - 0.5) * 0.05 - 0.74; float m = d * 780.0;
    float wet = 1.0 - smoothstep(-0.5 * px, 0.5 * px + 1.0, m); c = mix(c * grain, vec3(0.30, 0.25, 0.17), (1.0 - smoothstep(6.0, 16.0, m)) * 0.8);
    c = mix(c, mix(vec3(0.045, 0.065, 0.060), vec3(0.012, 0.030, 0.038), smoothstep(0.0, 60.0, -m)), wet); cRough = mix(cRough, 0.07, wet); grain = 1.0;
    vec2 wa = texture2D(uNoise, w / 21.0 + uTime * vec2(0.010, 0.006)).xy + texture2D(uNoise, w.yx / 8.0 - uTime * vec2(0.014, 0.011)).zw - 1.0; cBump = wa * 0.10 * wet * (1.0 - 0.7 * smoothstep(0.5, 6.0, px));
  }
  c *= grain; c *= 0.80 + 0.40 * N1.z; c *= 0.88 + 0.24 * N0.x; c *= 0.92 + 0.16 * seed;
  diffuseColor.rgb = c;
}`;

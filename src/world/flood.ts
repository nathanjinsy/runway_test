import * as THREE from 'three';
import { BUILDINGS, CAR_PARKS, FIRE_BAYS, HANGAR_STANDS, ROADS, STANDS, type Rect } from '../sim/layout';
import { roundedPath } from '../sim/path';
import { shared } from './atmosphere';
import { Shape, bar, box } from './parts';

/**
 * The light of all fixed lamps, calculated once at start-up. Space above the apron is divided into cells; each stores the
 * main direction light comes from and how much there is. Every surface then needs a single look-up, however many lamps
 * there are.
 */
export const MAST_HEIGHT = 30, MAST_Z = -714.2;
const passenger = STANDS.filter((q) => q.kind === 'passenger').map((q) => q.x);
export const MASTS: readonly number[] = [...passenger.map((x) => x + 69), passenger[0]! - 78, -610, -451, -288];
const STREET_HEIGHT = 9;

/** Street lamps: along the public roads, and between the rows of the open car parks. The arm points towards the road. */
export const STREET_LAMPS: readonly { x: number; z: number; a: number }[] = (() => {
  const out: { x: number; z: number; a: number }[] = [];
  for (const r of ROADS) {
    const path = roundedPath(r.corners);
    let left = 14, side = 1;
    for (let i = 1; i < path.length; i++) {
      const [x0, z0] = path[i - 1]!, [x1, z1] = path[i]!, l = Math.hypot(x1 - x0, z1 - z0) || 1, ux = (x1 - x0) / l, uz = (z1 - z0) / l;
      let at = left;
      for (; at < l; at += 34) {
        const off = r.width / 2 + 1.4, x = x0 + ux * at - uz * off * side, z = z0 + uz * at + ux * off * side;
        // not where two roads meet, nor under the raised road
        if (!out.some((q) => Math.hypot(q.x - x, q.z - z) < 20) && !(z > -905 && x > 10 && x < 570) && !ROADS.some((q) => q !== r && roundedPath(q.corners, 6).some((p) => Math.hypot(p[0] - x, p[1] - z) < q.width / 2 + 0.8))) out.push({ x, z, a: Math.atan2(-ux * side, uz * side) });
        side = -side;
      }
      left = at - l;
    }
  }
  for (const [x0, z0, x1, z1] of CAR_PARKS) for (let z = z0 + 13.3; z < z1; z += 32.4) for (let x = x0 + 24; x < x1; x += 42) out.push({ x, z, a: Math.PI / 2 }, { x, z, a: -Math.PI / 2 });
  return out;
})();

/** The street lamps as solids. */
export function streetLamps(s: Shape) {
  for (const { x, z, a } of STREET_LAMPS) {
    const c = Math.cos(a), q = Math.sin(a), h = STREET_HEIGHT;
    s.add(bar([x, 0, z], [x, h, z], 0.11, 7, 0.07), '#8d9296', { rough: 0.45, metal: 0.6 }); s.add(bar([x, h - 0.05, z], [x + c * 1.7, h + 0.22, z + q * 1.7], 0.05, 5), '#8d9296', { rough: 0.45, metal: 0.6 });
    s.add(box(0, 0, 0, 0.9, 0.12, 0.34, 0.03).rotateY(-a).translate(x + c * 2.0, h + 0.24, z + q * 2.0), '#33373b', { rough: 0.5 });
    s.add(new THREE.BoxGeometry(0.72, 0.03, 0.24).rotateY(-a).translate(x + c * 2.0, h + 0.17, z + q * 2.0), '#fff0d2', { rough: 0.3, glow: 5 });
  }
}

interface Source { x: number; y: number; z: number; /** Middle of the beam; none = shines downwards evenly. */ aim?: readonly [number, number, number]; power: number; reach: number; road?: boolean }

function sources(): Source[] {
  const out: Source[] = [];
  // each mast carries eight floodlights that fan out over the stands
  for (const x of MASTS) for (const k of [-0.75, 0, 0.75]) { const l = Math.hypot(k, 0.62, 0.86); out.push({ x, y: MAST_HEIGHT, z: MAST_Z, aim: [k / l, -0.62 / l, 0.86 / l], power: 3400, reach: 330 }); }
  // two more aim further out, over the taxi lane
  for (const x of MASTS) for (const k of [-0.5, 0.5]) { const l = Math.hypot(k, 0.2, 0.95); out.push({ x, y: MAST_HEIGHT, z: MAST_Z, aim: [k / l, -0.2 / l, 0.95 / l], power: 9000, reach: 520 }); }
  // light from the rooms of the terminal, and lamps over the doors at the ground
  const t = BUILDINGS.find((b) => b.id === 'terminal')!, front = t.z + t.d / 2 + 0.5;
  for (let x = t.x - t.w / 2 + 6; x < t.x + t.w / 2; x += 12) { out.push({ x, y: 13, z: front, aim: [0, 0, 1], power: 52, reach: 70 }); out.push({ x, y: 4.6, z: front, power: 14, reach: 34 }); }
  const c = BUILDINGS.find((b) => b.id === 'cargo')!;
  for (let x = c.x - c.w / 2 + 12; x < c.x + c.w / 2; x += 16) { out.push({ x, y: 6.8, z: c.z + c.d / 2 + 0.6, aim: [0, -0.5, 0.87], power: 95, reach: 80 }); out.push({ x, y: 5.6, z: c.z - c.d / 2 - 0.8, aim: [0, -0.8, -0.6], power: 60, reach: 60, road: true }); }
  // open hangars
  for (const s of HANGAR_STANDS) {
    const b = BUILDINGS.find((q) => q.id === (s.id === 'H1' ? 'hangar1' : 'hangar2'))!, a = Math.PI / 2 + b.angle, ax = Math.cos(a), az = Math.sin(a);
    for (const q of [-0.26, 0, 0.26]) for (const deep of [0.05, 0.3]) out.push({ x: b.x + ax * b.d * (0.5 - deep) - az * b.w * q, y: 13, z: b.z + az * b.d * (0.5 - deep) + ax * b.w * q, aim: [ax * 0.92, -0.39, az * 0.92], power: 210, reach: 130 });
  }
  // over the doors of the fire station
  const f = BUILDINGS.find((b) => b.id === 'fire')!;
  for (const x of [...FIRE_BAYS, -749]) out.push({ x, y: 7.6, z: f.z + f.d / 2 + 0.9, aim: [0, -0.62, 0.78], power: 130, reach: 75 });
  // the ground crew station: over the doors, and under the roof where the vans stop
  const w = BUILDINGS.find((b) => b.id === 'crew')!, edge = w.z + w.d / 2;
  for (const x of [-231, -217, -203, -189]) out.push({ x, y: 7.8, z: edge + 0.9, aim: [0, -0.62, 0.78], power: 130, reach: 75 });
  for (let x = -174; x < -120; x += 9.3) out.push({ x, y: 4.3, z: edge + 3, power: 34, reach: 40 });
  for (const { x, z, a } of STREET_LAMPS) out.push({ x: x + Math.cos(a) * 2, y: STREET_HEIGHT + 0.2, z: z + Math.sin(a) * 2, power: 105, reach: 60, road: true });
  // top deck of the two car parks, and in front of the check-in hall
  for (const px of [95, 330]) for (let x = 12; x < 160; x += 48) for (const e of [-16, 16]) out.push({ x: px + x, y: 19.4, z: -978 + e, power: 120, reach: 60, road: true });
  for (let x = 160; x < 430; x += 18) out.push({ x, y: 21, z: -895, power: 260, reach: 60, road: true });
  return out;
}

const REGION: Rect = [-1290, -1060, 790, -240], NX = 260, NY = 7, NZ = 104, Y0 = -2, Y1 = 34;

/** Fills the cells and hands them to the shaders. */
export function bakeFlood(): THREE.Data3DTexture {
  const [x0, z0, x1, z1] = REGION, dx = (x1 - x0) / (NX - 1), dy = (Y1 - Y0) / (NY - 1), dz = (z1 - z0) / (NZ - 1), sum = new Float32Array(NX * NY * NZ * 4);
  /** Behind this line lies the road side; the buildings keep the two kinds of light apart. */
  const wall = (x: number) => (x > -100 ? -768 : -800);
  for (const s of sources()) {
    const i0 = Math.max(0, Math.ceil((s.x - s.reach - x0) / dx)), i1 = Math.min(NX - 1, Math.floor((s.x + s.reach - x0) / dx)), k0 = Math.max(0, Math.ceil((s.z - s.reach - z0) / dz)), k1 = Math.min(NZ - 1, Math.floor((s.z + s.reach - z0) / dz));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      const px = x0 + i * dx, pz = z0 + k * dz;
      if ((pz < wall(px)) !== !!s.road) continue;
      for (let j = 0; j < NY; j++) {
        const vx = s.x - px, vy = s.y - (Y0 + j * dy), vz = s.z - pz, d2 = vx * vx + vy * vy + vz * vz, d = Math.sqrt(d2);
        if (d > s.reach || d < 0.1) continue;
        // how well this direction lies in the beam
        const lobe = s.aim ? Math.max(0, -(vx * s.aim[0] + vy * s.aim[1] + vz * s.aim[2]) / d) ** 1.6 : Math.max(0, vy / d) ** 0.6, edge = 1 - (d / s.reach) ** 2;
        const e = (s.power * lobe * edge * edge) / (d2 + 9), o = ((k * NY + j) * NX + i) * 4;
        sum[o]! += (vx / d) * e; sum[o + 1]! += (vy / d) * e; sum[o + 2]! += (vz / d) * e; sum[o + 3]! += e;
      }
    }
  }
  const data = new Uint16Array(sum.length);
  for (let i = 0; i < sum.length; i++) data[i] = THREE.DataUtils.toHalfFloat(sum[i]!);
  // width, height and depth of the texture are X, height above ground, and Z
  const t = new THREE.Data3DTexture(data, NX, NY, NZ);
  t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 2; t.needsUpdate = true;
  shared.uFlood.value = t;
  // texture coordinate 0 lies half a cell before the first value
  shared.uFloodMin.value.set(x0 - dx / 2, Y0 - dy / 2, z0 - dz / 2); shared.uFloodInv.value.set(1 / (NX * dx), 1 / (NY * dy), 1 / (NZ * dz));
  return t;
}

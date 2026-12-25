import * as THREE from 'three';
import { BUILDINGS, CAR_PARKS, ROADS } from '../sim/layout';
import { Track, roundedPath, type Corner } from '../sim/path';
import type { Country } from './country';
import type { MovingLights } from './night';
import type { Fleet } from './parts';
import type { View } from './view';

/** Traffic that has nothing to do with aircraft: cars on the roads, vans on the service road, and parked cars. */
const PAINTS = ['#f2f2f0', '#f0f0ee', '#dfe1e2', '#a9adb0', '#7d8185', '#3a3d41', '#17181a', '#1b1d22', '#8e1b1e', '#26436b', '#5b6b52', '#b9ae98'].map((c) => new THREE.Color(c));
const LORRY = ['#b3372c', '#1f4e8c', '#e8e8e6', '#2c5f46', '#26282c'].map((c) => new THREE.Color(c));
const seeded = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
interface Lane { track: Track | null; x: number; z: number; dx: number; dz: number; long: number; speed: number; heading: number; cars: { at: number; kind: string; tint: THREE.Color; k: number }[] }

export class Life {
  private lanes: Lane[] = [];
  constructor(country: Country) {
    const rnd = seeded(777), pick = <T>(l: readonly T[]) => l[Math.floor(rnd() * l.length)]!;
    const some = (n: number, long: number, lorries: number) => Array.from({ length: n }, () => { const q = rnd(); return { at: rnd() * long, kind: q < lorries ? 'truck' : q < lorries + 0.38 ? 'suv' : 'car', tint: q < lorries ? pick(LORRY) : pick(PAINTS), k: 0.9 + rnd() * 0.2 }; });
    for (const r of country.roads) {
      const long = Math.hypot(r.x1 - r.x0, r.z1 - r.z0), dx = (r.x1 - r.x0) / long, dz = (r.z1 - r.z0) / long;
      // everybody keeps to the right
      for (const way of [1, -1]) for (let l = 0; l < r.lanes; l++) {
        const off = r.lanes > 1 ? 4.5 + l * 3.9 : 2.3, sx = way > 0 ? r.x0 : r.x1, sz = way > 0 ? r.z0 : r.z1;
        this.lanes.push({ track: null, x: sx - dz * way * off, z: sz + dx * way * off, dx: dx * way, dz: dz * way, long, heading: Math.atan2(dz * way, dx * way), speed: r.lanes > 1 ? 27 + l * 3 : 20, cars: some(Math.round(long / (r.lanes > 1 ? 210 : 640)), long, r.lanes > 1 ? 0.16 : 0.05) });
      }
    }
    const loop = (corners: readonly Corner[], speed: number, n: number, lorries: number, kinds?: string[]) => { const t = new Track(roundedPath(corners, 1.5), () => speed); const cars = some(n, t.length, lorries).map((c, i) => (kinds ? { ...c, at: (t.length * (i + rnd() * 0.5)) / n, kind: kinds[i % kinds.length]!, tint: PAINTS[0]!, k: 1 } : c)); this.lanes.push({ track: t, x: 0, z: 0, dx: 0, dz: 0, long: t.length, speed, heading: 0, cars }); };
    // round the terminal, one way, two lanes
    const L = ROADS[1]!.corners, ring = (o: number): Corner[] => [[290, L[1]![1] + o], [L[1]![0] + o, L[1]![1] + o, 26 - o], [L[2]![0] + o, L[2]![1] - o, 26 - o], [L[3]![0] - o, L[3]![1] - o, 26 - o], [L[4]![0] - o, L[4]![1] + o, 26 - o], [290.5, L[5]![1] + o]];
    loop(ring(-2.8), 13, 20, 0.02); loop(ring(2.8), 10, 9, 0, ['bus', 'car', 'van', 'suv', 'bus', 'car', 'car', 'suv', 'van']);
    loop([[-690, -701.9], [690, -701.9, 3.3], [690, -708.6, 3.3], [-690, -708.6, 3.3], [-690, -702]], 7, 9, 0, ['van', 'tractor', 'van', 'suv', 'van', 'tractor', 'van', 'van', 'suv']);
  }
  /**
   * Lists the cars in view that are near enough to be seen, and their lamps, which are seen from much further away.
   * `lights` is null by day.
   */
  draw(fleet: Fleet, lights: MovingLights | null, time: number, cam: THREE.Vector3, view: View, reach: number, lampReach: number, near: number) {
    const far = lights ? Math.max(reach, lampReach) : reach;
    for (const l of this.lanes) {
      if (!l.track && Math.abs((cam.x - l.x) * l.dz - (cam.z - l.z) * l.dx) > far) continue; // the whole road is too far away
      for (const c of l.cars) {
        const s = (c.at + time * l.speed) % l.long, x = l.track ? l.track.px(s) : l.x + l.dx * s, z = l.track ? l.track.pz(s) : l.z + l.dz * s, away = Math.max(Math.abs(x - cam.x), Math.abs(z - cam.z));
        if (away > far || !view.sees(x, z, 45)) continue; // 45 m: its light on the road ahead, and its long shadow at sunset
        const heading = l.track ? l.track.heading(s) : l.heading;
        if (away <= reach) fleet.set(c.kind, x, 0, z, heading, 0, c.tint);
        if (lights && away <= lampReach) { const [front, back] = LONG[c.kind]!; lights.vehicle(cam, x, z, heading, front, back, near); }
      }
    }
  }
}

/** Where the lamps are: metres from the middle of a vehicle to its ends, just outside the body. */
const LONG: Record<string, readonly [front: number, back: number]> = { car: [2.36, 2.38], suv: [2.46, 2.47], truck: [7.95, 4.86], bus: [6.11, 6.09], van: [2.76, 2.78], tractor: [1.99, 1.01] };
/** Fills the car parks and the lorry docks once; nothing here ever moves. */
export function parkCars(fleet: Fleet) {
  const rnd = seeded(31), put = (x: number, y: number, z: number, h: number, share: number) => { if (rnd() < share) fleet.set(rnd() < 0.42 ? 'suv' : 'car', x + (rnd() - 0.5) * 0.3, y, z + (rnd() - 0.5) * 0.5, h, 0, PAINTS[Math.floor(rnd() * PAINTS.length)]); };
  for (const [x0, z0, x1, z1] of CAR_PARKS) for (let z = z0; z < z1 - 8; z += 16.2) for (let x = x0 + 1.35; x < x1; x += 2.7) { put(x, 0, z + 2.6, Math.PI / 2, 0.72); put(x, 0, z + 7.8, -Math.PI / 2, 0.72); }
  for (const px of [95, 330]) for (const z of [-1011, -993.5, -988, -970, -964.5, -947]) for (let x = px + 8; x < px + 153; x += 2.75) put(x, 13.4, z, z === -993.5 || z === -970 || z === -947 ? Math.PI / 2 : -Math.PI / 2, 0.45);
  const hall = BUILDINGS.find((b) => b.id === 'cargo')!, back = hall.z - hall.d / 2;
  for (let x = -hall.w / 2 + 14; x < hall.w / 2 - 6; x += 9.5) if (rnd() < 0.5) fleet.set('truck', hall.x + x, 0, back - 5.4, -Math.PI / 2, 0, LORRY[Math.floor(rnd() * LORRY.length)]);
}

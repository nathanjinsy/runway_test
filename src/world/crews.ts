import * as THREE from 'three';
import { BODY, TRAILERS, type Bridge, type Crew, type Unit } from '../sim/crew';
import { STANDS, type Stand } from '../sim/layout';
import type { LiveryId } from '../aircraft/livery';
import { Shape, bar, box, type Fleet } from './parts';

/** Everything on the ground is drawn as much larger than life as the aircraft. */
const K = 1.25;
const WALL = '#dfe1e0', TRIM = '#8f959a', GLASS = '#18232a', DARK = '#1d1f22';
const PAINT = { rough: 0.45, metal: 0.15 }, PANE = { rough: 0.06, glow: 0.0 };

// ---------------------------------------------------------------- jet bridges (metres as drawn)

/** The round hall where a bridge starts, and the height of its floor. */
export const ROTUNDA = { dx: -34, z: -686, floor: 5.7 } as const;
const REACH = 4.7, PARKED_LENGTH = 31;

/** A glazed corridor lying along +X, floor at y = 0. */
function corridor(x0: number, x1: number, w: number, h: number): Shape {
  const s = new Shape(), long = x1 - x0, m = (x0 + x1) / 2, n = Math.round(long / 2.6);
  s.add(box(m, -0.12, 0, long, 0.34, w, 0.03), WALL, PAINT); s.add(box(m, h + 0.05, 0, long, 0.26, w + 0.1, 0.05), WALL, PAINT); s.add(box(m, h + 0.2, 0, long - 0.4, 0.06, w * 0.7, 0), TRIM, PAINT);
  for (const k of [-1, 1]) {
    s.add(box(m, 0.55, k * (w / 2 - 0.05), long, 1.05, 0.08, 0), WALL, PAINT); s.add(box(m, h - 0.2, k * (w / 2 - 0.05), long, 0.3, 0.08, 0), WALL, PAINT);
    s.add(box(m, (h + 0.75) / 2, k * (w / 2 - 0.09), long, h - 1.3, 0.05, 0), GLASS, { rough: 0.05, glow: 0 });
    // the lit ceiling shows as a warm band through the glass
    s.add(box(m, h - 0.52, k * (w / 2 - 0.055), long - 0.2, 0.16, 0.03, 0), '#ffdca6', { rough: 0.3, glow: 0.55 });
    for (let i = 0; i <= n; i++) s.add(box(x0 + (long * i) / n, h / 2, k * (w / 2), 0.12, h, 0.12, 0), '#eceeed', PAINT);
  }
  for (const x of [x0, x1]) { s.add(box(x, h / 2, 0, 0.16, h + 0.3, w + 0.16, 0), WALL, PAINT); s.add(box(x + Math.sign(x - m) * 0.09, h / 2, 0, 0.02, h - 0.5, w - 0.5, 0), DARK, { rough: 0.9 }); }
  return s;
}
export function defineBridges(fleet: Fleet, count: number) {
  const plain = (x0: number, x1: number, w: number, h: number) => new Shape().add(box((x0 + x1) / 2, h / 2, 0, x1 - x0, h + 0.5, w, 0), WALL, PAINT).add(box((x0 + x1) / 2, h * 0.62, 0, x1 - x0, h * 0.36, w + 0.04, 0), GLASS, PANE);
  fleet.define('bridge outer', corridor(1.6, 24, 3.5, 3.15), plain(1.6, 24, 3.5, 3.15), count);
  fleet.define('bridge inner', corridor(-24.5, -1.6, 3.05, 2.8), plain(-24.5, -1.6, 3.05, 2.8), count);
  // the cab turns at the end of the corridor; its front is a folding hood
  const cab = new Shape();
  cab.add(new THREE.CylinderGeometry(2.05, 2.05, 0.3, 26).translate(0, -0.1, 0), TRIM, PAINT).add(new THREE.CylinderGeometry(2.05, 2.05, 1.0, 26, 1, false).translate(0, 0.5, 0), WALL, PAINT).add(new THREE.CylinderGeometry(1.98, 1.98, 1.35, 26).translate(0, 1.68, 0), GLASS, PANE)
    .add(new THREE.CylinderGeometry(2.1, 2.1, 0.55, 26).translate(0, 2.6, 0), WALL, PAINT).add(new THREE.CylinderGeometry(1.5, 2.0, 0.16, 26).translate(0, 2.93, 0), TRIM, PAINT);
  cab.add(box(1.9, -0.1, 0, 2.6, 0.3, 3.0), TRIM, PAINT).add(box(1.7, 2.75, 0, 2.6, 0.26, 3.1), WALL, PAINT);
  for (const k of [-1, 1]) { cab.add(box(1.8, 1.3, k * 1.46, 2.2, 2.7, 0.1), WALL, PAINT); cab.add(box(1.8, 1.75, k * 1.5, 1.3, 1.1, 0.06, 0), GLASS, PANE); }
  for (let i = 0; i < 5; i++) cab.add(box(3.0 + i * 0.26, 1.38, 0, 0.2, 3.0 + (i % 2) * 0.14, 3.25 + (i % 2) * 0.14, 0.05), '#26282b', { rough: 0.95 });
  cab.add(box(4.28, 1.3, 0, 0.14, 2.35, 2.0, 0), '#c9b48c', { rough: 0.8, glow: 0.5 }); cab.add(box(4.36, 2.75, 0, 0.3, 0.3, 3.4, 0.1), DARK, { rough: 0.95 }); cab.add(box(4.36, -0.05, 0, 0.3, 0.2, 3.2, 0.08), DARK, { rough: 0.95 });
  fleet.define('bridge cab', cab, new Shape().add(new THREE.CylinderGeometry(2.05, 2.05, 3.0, 12).translate(0, 1.4, 0), WALL, PAINT).add(box(2.6, 1.4, 0, 3.4, 3.0, 3.1, 0), '#54585b', PAINT), count);
  // two lifting columns on a wheeled beam
  const leg = new Shape();
  for (const k of [-1, 1]) {
    leg.add(box(0, 4.7, k * 2.02, 0.5, 7.2, 0.46), WALL, PAINT); leg.add(box(0, 2.0, k * 2.02, 0.66, 2.3, 0.62), '#d0a21c', PAINT);
    for (const e of [-0.62, 0.62]) leg.add(new THREE.CylinderGeometry(0.62, 0.62, 0.42, 20).rotateX(Math.PI / 2).translate(e, 0.62, k * 1.6), '#151517', { rough: 0.9 }).add(new THREE.CylinderGeometry(0.3, 0.3, 0.45, 12).rotateX(Math.PI / 2).translate(e, 0.62, k * 1.6), '#c8a024', PAINT);
  }
  leg.add(box(0, 0.98, 0, 0.7, 0.5, 4.6), '#d0a21c', PAINT).add(box(0, 8.2, 0, 0.4, 0.3, 4.4), WALL, PAINT).add(box(0, 7.4, 2.4, 0.2, 0.2, 0.2), '#ff8a12', { rough: 0.3, glow: 1.4 });
  fleet.define('bridge leg', leg, new Shape().add(box(0, 4.2, 2, 0.5, 8, 0.5, 0), WALL, PAINT).add(box(0, 4.2, -2, 0.5, 8, 0.5, 0), WALL, PAINT).add(box(0, 0.9, 0, 1.6, 1, 4.4, 0), '#8a7430', PAINT), count);
  // stairs for the ground crew, one metre high here and stretched to the floor of the bridge
  const st = new Shape();
  for (let i = 0; i < 18; i++) st.add(box(-0.35 - i * 0.34, 1 - (i + 0.7) / 18, 0, 0.36, 0.012, 1.0, 0), TRIM, { rough: 0.6, metal: 0.4 });
  for (const k of [-0.52, 0.52]) { st.add(bar([-0.1, 0.97, k], [-6.3, 0.0, k], 0.026, 5), WALL, PAINT); st.add(bar([-0.1, 1.2, k], [-6.3, 0.22, k], 0.012, 5), '#d0a21c', PAINT); st.add(bar([-0.1, 1.09, k], [-6.3, 0.11, k], 0.009, 5), '#d0a21c', PAINT); }
  st.add(box(0.5, 0.985, 0, 1.3, 0.02, 1.3, 0), TRIM, PAINT);
  fleet.define('bridge stairs', st, null, count);
}

const ease = (t: number) => t * t * (3 - 2 * t);
const M = new THREE.Matrix4(), R = new THREE.Matrix4();
const place = (x: number, y: number, z: number, heading: number, pitch = 0) => { M.makeRotationY(-heading); if (pitch) M.multiply(R.makeRotationZ(pitch)); return M.setPosition(x, y, z); };

/** Where a bridge's parts are: how long it is, where it points, and how high its cab stands. */
export function bridgePose(stand: Stand, b: Bridge, blend: number) {
  const k = b.k0 + (b.k - b.k0) * blend, w = b.spec.service, x = stand.x + ROTUNDA.dx, z = ROTUNDA.z;
  const doorX = stand.x - w.door[2] * K, doorZ = stand.stopZ - b.spec.overhang + w.door[0] * K, tx = doorX - REACH - x, tz = doorZ - z;
  // swing and stretch first, then the last metre slowly
  const out = k < 0.8 ? ease(k / 0.8) * 0.955 : 0.955 + 0.045 * ease((k - 0.8) / 0.2), lifted = ease(Math.min(1, k / 0.6));
  const full = Math.hypot(tx, tz), angle = Math.atan2(tz, tx), a = angle - 0.1 * (1 - out), length = PARKED_LENGTH + (full - PARKED_LENGTH) * out;
  const floor = 4.6 + (w.door[1] * K - 0.06 - 4.6) * lifted;
  return { x, z, a, length, floor, slope: Math.atan2(floor - ROTUNDA.floor, length), cabX: x + Math.cos(a) * length, cabZ: z + Math.sin(a) * length };
}
function drawBridge(fleet: Fleet, c: Crew, blend: number) {
  const p = bridgePose(c.stand, c.bridge!, blend), cos = Math.cos(p.a), sin = Math.sin(p.a);
  fleet.put('bridge outer', place(p.x, ROTUNDA.floor, p.z, p.a, p.slope));
  fleet.put('bridge inner', place(p.cabX, p.floor + 0.12, p.cabZ, p.a, p.slope));
  fleet.put('bridge cab', place(p.cabX, p.floor, p.cabZ, 0)); // the cab always faces the side of the aircraft
  const d = p.length - 7.5;
  fleet.put('bridge leg', place(p.x + cos * d, 0, p.z + sin * d, p.a));
  // on the side away from the aircraft
  const side = 2.25, e = p.length - 2.6;
  fleet.put('bridge stairs', place(p.x + cos * e - sin * side, 0, p.z + sin * e + cos * side, p.a).multiply(R.makeScale(1, p.floor, 1)));
}

// ---------------------------------------------------------------- crews

const TRUCKS = ['#1f4e8c', '#c8392b', '#e9e9e6', '#2f7d57', '#e0a21b'].map((c) => new THREE.Color(c));
const BRAND: Partial<Record<LiveryId, THREE.Color>> = { fedex: new THREE.Color('#3b1a6e'), ups: new THREE.Color('#4a2c16') };
const CART = new THREE.Color('#e8e9e8'), TUG = new THREE.Color('#e7e4da'), BAGS = ['#1f2733', '#7a2226', '#2f4a63', '#3b3b3e', '#8a744c', '#2b5a48', '#17181b', '#a53a78'].map((c) => new THREE.Color(c));

const T = new THREE.Matrix4(), O = new THREE.Matrix4();
/** Places a part that belongs to a vehicle: `x` ahead of its origin and `y` above the ground, in life-size metres. */
function part(fleet: Fleet, name: string, base: THREE.Matrix4, x: number, y: number, z = 0, pitch = 0, tall = 1, tint?: THREE.Color) {
  T.copy(base);
  O.makeRotationZ(pitch).scale(V.set(1, tall, 1)).setPosition(x, y, z);
  fleet.put(name, T.multiply(O), tint);
}
const V = new THREE.Vector3(), B = new THREE.Matrix4();

function drawUnit(fleet: Fleet, u: Unit, i: number, blend: number, time: number, working: boolean, brand: LiveryId | undefined) {
  const s = u.s0 + (u.s - u.s0) * blend, h = u.lift0 + (u.lift - u.lift0) * blend, [x, z, a] = u.at(s), there = working && u.s >= u.stop - 0.05;
  B.makeRotationY(-a).scale(V.setScalar(K)).setPosition(x, 0, z);
  const own = B.clone(), tint = TRUCKS[i % TRUCKS.length]!, up = there && Math.abs(u.lift - u.height) < 0.05;
  switch (u.kind) {
    case 'galley': {
      const k = Math.min(1, Math.max(0, (h - u.low) / 0.9));
      fleet.put('galley', own, tint); part(fleet, 'galley box', own, 0, h, 0, 0, 1, tint); part(fleet, 'galley deck', own, -2.1 * (1 - k), h);
      if (h > u.low + 0.1) part(fleet, 'galley lift', own, 0, 0.84, 0, 0, h - 0.8);
      break;
    }
    case 'belt': {
      // the ramp turns about its rear end, 2.7 m behind the axle
      const pitch = Math.asin(Math.min(0.6, Math.max(0, (h - 0.95) / 8.0)));
      fleet.put('belt', own); part(fleet, 'belt ramp', own, -2.75, 0.95, 0, pitch);
      if (h > u.low + 0.1) part(fleet, 'belt arm', own, 1.5, 0.8, 0, 0, Math.max(0.1, 0.12 + Math.tan(pitch) * 5.3));
      if (up) for (let n = 0; n < 4; n++) { const q = ((time * 0.42 + n * 2 + i) % 8), d = 7.8 - q; part(fleet, 'bag', own, -2.75 + Math.cos(pitch) * d, 0.99 + Math.sin(pitch) * d, 0.04 * ((n % 3) - 1), pitch, 1, BAGS[(n * 3 + i + Math.floor((time * 0.42 + n * 2 + i) / 8) * 5) % BAGS.length]!); }
      break;
    }
    case 'loader': {
      fleet.put('loader', own); part(fleet, 'loader bridge', own, 0, h);
      if (h > u.low + 0.1) part(fleet, 'loader arm', own, 0, 0.6, 0, 0, h - 0.65);
      // the rear platform carries one container after the other down to the trailers
      const T0 = 24, q = ((time + i * 7) % T0) / T0, low = 0.75, y = !up ? u.low + (h - u.low) * 0.0 : q < 0.15 ? h : q < 0.45 ? h + (low - h) * ease((q - 0.15) / 0.3) : q < 0.65 ? low : low + (h - low) * ease((q - 0.65) / 0.35);
      part(fleet, 'loader deck', own, 0, y);
      if (y > 0.95) part(fleet, 'loader lift', own, 0, 0.55, 0, 0, y - 0.6);
      if (up && q < 0.62) { const slide = q < 0.12 ? 3.6 - 3.6 * ease(q / 0.12) : q > 0.5 ? -2.4 * ease((q - 0.5) / 0.12) : 0; part(fleet, brand ? 'pallet' : 'box', own, -0.4 + slide, y, 0, 0, 1, (brand && BRAND[brand]) ?? CART); }
      break;
    }
    case 'fuel': fleet.put('fuel', own, tint); if (there) fleet.put('fuel hose', own); break;
    case 'stairs': fleet.put('stairs', own); break;
    case 'bags': case 'boxes': case 'pallets': {
      fleet.put('tractor', own, TUG);
      TRAILERS[u.kind]!.at.forEach((d) => { const [tx, tz, th] = u.at(s - d * K); B.makeRotationY(-th).scale(V.setScalar(K)).setPosition(tx, 0, tz); fleet.put(u.kind, B, (brand && BRAND[brand]) ?? CART); });
      break;
    }
    case 'person': {
      const moving = Math.abs(u.s - u.s0) > 1e-5, swing = moving ? Math.sin(s * 3.4) * 0.5 : 0;
      fleet.put('person', own);
      for (const k of [-1, 1]) part(fleet, 'leg', own, 0, 0.9, k * 0.1, swing * k);
      break;
    }
  }
}

/** Draws every ground crew as it stands now. `brands` names the airline at each stand. */
export function drawCrews(fleet: Fleet, crews: readonly Crew[], blend: number, time: number, brands: ReadonlyMap<string, LiveryId>) {
  crews.forEach((c, n) => {
    if (c.bridge) drawBridge(fleet, c, blend);
    const cargo = c.stand.kind === 'cargo', brand = cargo ? brands.get(c.stand.id) ?? (n % 2 ? 'ups' : 'fedex') : undefined;
    c.units.forEach((u, i) => (c.staffed || u.kind !== 'person' || u.s > 0) && drawUnit(fleet, u, n * 2 + i, blend, time, c.state === 'work', brand));
  });
}
export const CREW_STANDS = STANDS.length;
void BODY;

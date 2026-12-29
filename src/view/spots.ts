/** Where cameras stand on the ground: beside a runway, at a gate, on the tower. No drawing in here, so it can be tested. */
import { BUILDINGS, HOLDS, PAPIS, RUNWAYS, STANDS, TAXIWAYS, TAXI_WIDTH, TOWER, papiX, taxiPath, type Stand } from '../sim/layout';
import type { Plane } from '../sim/plane';
import { runwayOf, standHeading, type RunwayId } from '../sim/routes';

export type V3 = [x: number, y: number, z: number];
const paths = TAXIWAYS.filter((t) => t.width !== 0).map(taxiPath);
/** Metres from a point to the nearest middle line of a taxiway. */
export const toTaxiway = (x: number, z: number) => {
  let best = Infinity;
  for (const pts of paths) for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!, dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
};
/** Grass where nobody rolls and nothing stands in front of the lens. */
const free = (x: number, z: number) => toTaxiway(x, z) > TAXI_WIDTH / 2 + 16 && !HOLDS.some((h) => Math.hypot(h.x - x, h.z - z) < 40) && !PAPIS.some((p) => Math.abs(p.x - x) < 14 && Math.abs(p.z - z) < 40);

/** Beside the runway: near the place where the wheels touch down, or where the aircraft lifts off. South of it, where the sun is. */
export function besideRunway(p: Plane, angle = 0): V3 {
  const route = p.route, id: RunwayId = route?.runway ?? 1, r = runwayOf(id), landing = p.phase === 'approach' || p.phase === 'flare' || p.phase === 'rollout', d = p.dir;
  const off = angle % 2 ? 78 : 62, start = route && !landing ? route.track.px(route.lineupS) : 0;
  const want = landing ? papiX(id, d) + d * (angle % 2 ? 190 : 60) : start + d * (p.spec.small ? 1230 : 1390) + (angle % 2 ? d * 170 : 0);
  const x0 = Math.min(1180, Math.max(-1180, want));
  for (let k = 0; k < 60; k++) { const x = x0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 12; if (Math.abs(x) < 1240 && free(x, r.z + off)) return [x, angle % 2 ? 5 : 2.3, r.z + off]; }
  return [x0, 2.3, r.z + off];
}

/** At a gate, a cargo stand or a hangar door, from several sides. The jet bridge is on the aircraft's left. */
export function atStand(s: Stand, angle = 0): { eye: V3; look: V3 } {
  if (s.way) {
    const h = standHeading(s), c = Math.cos(h), q = Math.sin(h), [x, z] = [s.way[s.way.length - 1]![0], s.way[s.way.length - 1]![1]];
    const at = (ahead: number, right: number, y: number): V3 => [x + c * ahead - q * right, y, z + q * ahead + c * right];
    return angle % 2 ? { eye: at(-116, 40, 6), look: at(-16, 0, 6) } : { eye: at(-100, -46, 16), look: at(-20, 0, 5) };
  }
  const z = s.stopZ + 22;
  switch (angle % 4) {
    case 1: return { eye: [s.x + 70, 21, z - 58], look: [s.x - 6, 3, z + 6] }; // from above the service road, over the ground crew
    case 2: return { eye: [s.x + 19, 2.6, s.stopZ - 44], look: [s.x - 2, 6.5, z] }; // low, nose to nose
    case 3: return { eye: [s.x - 58, 30, z + 66], look: [s.x + 4, 3, z - 14] };
    default: return { eye: [s.x + 66, 10, z + 56], look: [s.x - 2, 6, z - 10] }; // past the tail to the terminal
  }
}

/** At the ground crew station: beside the first van of the rank, on the apron in front, and above the equipment. */
export const atCrews = (angle = 0): V3 => ([[-201, 6.2, -721.5], [-141, 9, -659], [-62, 44, -636]] as const)[angle % 3]!.slice() as V3;
/** Beside the way of the fire trucks: at their station, where they cross the taxiway, beside the runway, and where the aircraft has stopped. */
export function atRescue(x: number, z: number, star: Plane | null): V3 {
  if (z < -430) return [-827, 5, -423];
  if (z < -172) return [-772, 4.6, -192];
  if (x < -560 && z < -62) return [-694, 3.4, -86];
  const d = star?.dir ?? 1; return d === 1 ? [908, 10, 78] : [-428, 10, 80];
}

/** On the gallery round the glass cab of the tower, on the side the aircraft is. */
export function onTower(x: number, z: number): V3 { const a = Math.atan2(z - TOWER[1], x - TOWER[0]); return [TOWER[0] + Math.cos(a) * 10.5, 66.2, TOWER[1] + Math.sin(a) * 10.5]; }

/** Whether a camera would stand inside a building. */
export const inBuilding = (x: number, y: number, z: number) => BUILDINGS.some((b) => { const c = Math.cos(b.angle), s = Math.sin(b.angle), dx = x - b.x, dz = z - b.z; return y < b.h + 6 && Math.abs(dx * c + dz * s) < b.w / 2 && Math.abs(-dx * s + dz * c) < b.d / 2; });
export const ALL_RUNWAYS = RUNWAYS, ALL_GATES = STANDS;

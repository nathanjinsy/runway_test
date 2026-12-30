/**
 * Every route an aircraft can take, for both wind directions, and the blocks that keep aircraft apart.
 *
 * Routes reuse the corner points and curve radii of the painted lines in layout.ts, so aircraft follow the orange lines.
 * The ground is divided into named rectangles (blocks). Only one aircraft may use a block at a time.
 */
import {
  HANGAR_STANDS, HOLD_DISTANCE, RUNWAYS, STANDS, TURN_PADS, X_CENTRE, X_RIGHT, X_SECOND, Z_LANE, Z_TWA, Z_TWB, Z_TWC,
  papiX, type Rect, type Runway, type Stand,
} from './layout';
import { GLIDE, PAPI_HEIGHT } from './papi';
import { Track, pathLength, roundedPath, type Corner, type P2 } from './path';
import { eyeHeight, tailLength, type Spec } from './specs';

/** 1 = traffic moves left to right, -1 = right to left. All three runways always use the same direction. */
export type Dir = 1 | -1;
export type RunwayId = 1 | 2 | 3;

const R1 = 0, R2 = 431, R3 = 943;
const FAR = 14000;
/** Half width of the zone that belongs to a runway. Hold lines are a little further out. */
const RUNWAY_ZONE = 56;

export const runwayOf = (id: RunwayId): Runway => RUNWAYS[id - 1]!;
export const threshold = (r: Runway, d: Dir) => (d === 1 ? r.thresholdL : r.thresholdR);
/**
 * The point on the ground the wheels aim for before the pilot raises the nose. The pilot's eyes come down the PAPI's
 * 3 degree path; the wheels hang lower and further back, so on their own they would meet the ground a little earlier.
 */
export function aimPoint(id: RunwayId, d: Dir, spec: Spec): number {
  return papiX(id, d) - d * ((eyeHeight(spec) - PAPI_HEIGHT) / Math.tan((GLIDE * Math.PI) / 180) + spec.eye[0]);
}

// ---------------------------------------------------------------- blocks

const TOP = -310, MID = -170, NEAR = -RUNWAY_ZONE;
export const BLOCKS: Record<string, Rect> = {
  R1: [-1400, R1 - RUNWAY_ZONE, 1400, R1 + RUNWAY_ZONE], R2: [-1400, R2 - RUNWAY_ZONE, 1400, R2 + RUNWAY_ZONE], R3: [-1400, R3 - RUNWAY_ZONE, 1400, R3 + RUNWAY_ZONE],
  // apron taxi lane, one block in front of each stand
  LC1: [-720, -480, -445, -385], LC2: [-445, -480, -250, -345], LX: [-250, -480, -10, -385],
  L1: [-10, -480, 130, -385], L2: [130, -480, 269, -385], L3: [269, -480, 407, -385], L4: [407, -480, 545, -385], L5: [545, -480, 690, -385],
  P1: [10, -385, 138, -280], P2: [272, -385, 436, -280],
  // links from the lane to taxiway A
  LL: [-810, -385, -620, -190], LM: [-430, -345, -235, -190], LR: [690, -480, 930, TOP], J8: [750, TOP, 870, -190],
  // taxiway A and its links to runway 1
  // the driveways of both hangars
  HG: [-1240, -480, -900, TOP],
  AL: [-1330, TOP, -1180, NEAR], AW: [-1180, TOP, -960, MID], A1: [-960, TOP, -810, MID], H1: [-960, MID, -810, NEAR],
  A2: [-620, TOP, -430, MID], H2: [-620, MID, -430, NEAR], AM: [-235, TOP, 60, MID],
  M: [60, TOP, 225, MID], MH: [60, MID, 225, NEAR], N: [225, TOP, 440, MID], NH: [225, MID, 440, NEAR],
  PT: [630, TOP, 750, NEAR], AE: [870, TOP, 960, MID], RN: [960, TOP, 1140, NEAR],
  // between runways 1 and 2
  M1: [60, 56, 225, 160], MB: [60, 160, 225, 260], M2: [60, 260, 225, R2 - RUNWAY_ZONE],
  N1: [225, 56, 440, 160], NB: [225, 160, 440, 260], BW: [-440, 130, -130, R2 - RUNWAY_ZONE], BM: [-130, 130, 60, R2 - RUNWAY_ZONE],
  LP: [-1360, 130, -740, R2 - RUNWAY_ZONE], RA: [960, 56, 1140, 200], RB: [960, 200, 1140, R2 - RUNWAY_ZONE],
  // between runways 2 and 3
  M3: [60, R2 + RUNWAY_ZONE, 225, 640], MC: [60, 640, 225, 790], C1: [-200, 640, 60, 790], C2: [-480, 640, -200, 790], C3: [-760, 640, -480, 790], C4: [-1040, 640, -760, 790], CE: [-1260, 620, -1040, R3 - RUNWAY_ZONE],
  RC: [960, R2 + RUNWAY_ZONE, 1140, 620], RD: [960, 620, 1140, R3 - RUNWAY_ZONE], CX: [600, 620, 960, R3 - RUNWAY_ZONE],
};
for (const s of STANDS) BLOCKS[`S${s.id}`] = [s.x - 69, -720, s.x + 69, -480];
BLOCKS.SH1 = [-1050, -720, -860, -480];
BLOCKS.SH2 = [-1240, -620, -1050, -480];
const BLOCK_LIST = Object.entries(BLOCKS);
export const isRunway = (block: string) => /^R[123]$/.test(block);
export function blockAt(x: number, z: number): string | undefined {
  for (const [name, r] of BLOCK_LIST) if (x >= r[0] && x < r[2] && z >= r[1] && z < r[3]) return name;
  return undefined;
}

// ---------------------------------------------------------------- routes

const STAND_TURN = 40;
/** The last part of the way, from the taxi lane to a gate, or from taxiway A into a hangar. */
const intoStand = (s: Stand): Corner[] => (s.way ? [...s.way] : [[s.x, Z_LANE, STAND_TURN], [s.x, s.stopZ]]);
/** Direction of the nose on a stand. */
export function standHeading(s: Stand): number {
  if (!s.way) return -Math.PI / 2;
  const a = s.way[s.way.length - 2]!, b = s.way[s.way.length - 1]!;
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}
/** Where the nose wheel stops. */
export const standPoint = (s: Stand): P2 => (s.way ? [s.way[s.way.length - 1]![0], s.way[s.way.length - 1]![1]] : [s.x, s.stopZ]);
/** The small hangar takes the smaller types only; the 777 and 787 are too tall and wide for both. */
export const fits = (s: Stand, spec: Spec) => s.kind !== 'hangar' || spec.small || (s.id === 'H1' && !spec.wide);

/** From the runway to the point where the route joins the apron taxi lane. */
function arrivalCorners(way: ArrivalWay, stand: Stand | null): Corner[] {
  const right: Corner[] = [[X_RIGHT, Z_TWA, 115], [815, Z_TWA, 40], [815, Z_LANE, 84], ...(stand?.way ? ([[-600, Z_LANE, 60], [-748, Z_TWA, 120]] as Corner[]) : [])];
  // from the right, cargo aircraft join the lane at its far left end, passengers at the middle link
  const left: Corner[] = stand?.way ? [] : stand?.kind === 'cargo'
    ? [[-716, Z_TWA, 52], [-660, -345], [-600, Z_LANE, 60]]
    : [[-333, Z_TWA, 52], [-333, Z_LANE, 52]];
  const viaSecond: Corner[] = [[-262, Z_TWB, 84], [X_SECOND, Z_TWB, 52], [X_SECOND, Z_TWA, 50]];
  switch (way) {
    case 'E1': return [[-FAR, R1], [X_RIGHT, R1, 80], ...right];
    case 'E2': return [[-FAR, R2], [X_RIGHT, R2, 80], ...right];
    case 'E3': return [[-FAR, R3], [716, R3, 190], [1012, 706, 90], [X_RIGHT, 560, 120], ...right];
    case 'W1': return [[FAR, R1], [-519, R1, 78], [-519, Z_TWA, 52], ...left];
    case 'W2': return [[FAR, R2], [-368, R2, 84], ...viaSecond, ...left];
    case 'W2-loop': return [[FAR, R2], [-826, R2, 74], [-826, 182, 70], [-1262, 182, 90], [-1262, R2, 78], [-405, R2, 150], ...viaSecond, ...left];
    case 'W3': return [[FAR, R3], [-1165, R3, 78], [-1165, Z_TWC, 92], [X_CENTRE, Z_TWC, 52], [X_CENTRE, Z_TWA, 55], ...left];
  }
}
/** Named after the wind direction and the runway: E = traffic moves right (east), W = left (west); -off = take-off. */
export type ArrivalWay = 'E1' | 'E2' | 'E3' | 'W1' | 'W2' | 'W2-loop' | 'W3';
export type DepartureWay = 'E1-off' | 'E1a-off' | 'E1b-off' | 'E2-off' | 'E3-off' | 'W1-off' | 'W1p-off' | 'W3-off';
export const ARRIVALS: Record<ArrivalWay, { dir: Dir; runway: RunwayId; /** Where the turn off the runway starts. */ exitX: number; /** Only for emergencies: the nose wheel stops here, on the runway, until the fire crew has had a look. */ haltX?: number }> = {
  // runway 1 is for take-offs, but it is the nearest to the terminal and to the fire station
  E1: { dir: 1, runway: 1, exitX: X_RIGHT - 80, haltX: 850 }, W1: { dir: -1, runway: 1, exitX: -441, haltX: -370 },
  E2: { dir: 1, runway: 2, exitX: X_RIGHT - 80 }, E3: { dir: 1, runway: 3, exitX: 649 },
  W2: { dir: -1, runway: 2, exitX: -238 }, 'W2-loop': { dir: -1, runway: 2, exitX: -752 }, W3: { dir: -1, runway: 3, exitX: -1087 },
};
export const DEPARTURES: Record<DepartureWay, { dir: Dir; runway: RunwayId; cargo: boolean; wide: boolean }> = {
  'E1-off': { dir: 1, runway: 1, cargo: true, wide: true }, 'E1a-off': { dir: 1, runway: 1, cargo: true, wide: false }, 'E1b-off': { dir: 1, runway: 1, cargo: true, wide: false },
  'E2-off': { dir: 1, runway: 2, cargo: false, wide: true }, 'E3-off': { dir: 1, runway: 3, cargo: false, wide: true },
  'W1-off': { dir: -1, runway: 1, cargo: true, wide: true }, 'W1p-off': { dir: -1, runway: 1, cargo: true, wide: false }, 'W3-off': { dir: -1, runway: 3, cargo: true, wide: true },
};
function departureCorners(way: DepartureWay): Corner[] {
  const link: Corner[] = [[-600, Z_LANE, 60], [-748, Z_TWA, 120]];
  switch (way) {
    case 'E1-off': return [...link, [-1256, Z_TWA, 105], [-1256, R1, 78], [FAR, R1]];
    case 'E1a-off': return [...link, [-869, Z_TWA, 52], [-869, R1, 78], [FAR, R1]];
    case 'E1b-off': return [[-600, Z_LANE, 60], [-660, -345], [-716, Z_TWA, 52], [-519, Z_TWA, 52], [-519, R1, 78], [FAR, R1]];
    // no taxiway leads to the left end of runway 2: back along the runway, round the loop, and off, as the arrow in the sketch shows
    case 'E2-off': return [[-333, Z_LANE, 52], [-333, Z_TWA, 52], [X_CENTRE, Z_TWA, 55], [X_CENTRE, Z_TWB, 52], [-262, Z_TWB, 84], [-405, R2, 150], [-826, R2, 74], [-826, 182, 70], [-1262, 182, 90], [-1262, R2, 78], [FAR, R2]];
    case 'E3-off': return [[-333, Z_LANE, 52], [-333, Z_TWA, 52], [X_CENTRE, Z_TWA, 55], [X_CENTRE, Z_TWC, 52], [-1165, Z_TWC, 92], [-1165, R3, 78], [FAR, R3]];
    case 'W1-off': return [[815, Z_LANE, 84], [815, Z_TWA, 40], [X_RIGHT, Z_TWA, 115], [X_RIGHT, R1, 80], [-FAR, R1]];
    case 'W1p-off': return [[815, Z_LANE, 84], [815, Z_TWA, 48], [718, Z_TWA, 48], [718, R1, 74], [-FAR, R1]];
    case 'W3-off': return [[815, Z_LANE, 84], [815, Z_TWA, 40], [X_RIGHT, Z_TWA, 115], [X_RIGHT, R3, 88], [-FAR, R3]];
  }
}

/** Turning circles: off the lane, once round the circle, and back to the lane. */
const PAD_FILLET = 20, PAD_TURN = 36;
export const PAD_IDS = ['P1', 'P2'] as const;
export type PadId = (typeof PAD_IDS)[number];
const padOf = (id: PadId) => TURN_PADS[PAD_IDS.indexOf(id)]!;
function padLoop(id: PadId, side: Dir): P2[] {
  const { x, z, r } = padOf(id), f = PAD_FILLET;
  const drop = Math.sqrt(r * r + 2 * r * f), zf = z - drop, a = Math.atan2(drop, f);
  // a short curve swings off the entry line and meets the circle; the way out is its mirror image
  const swing = (t: number, s: number): P2 => [x + s * f * (1 - Math.cos(t)), zf + f * Math.sin(t)];
  const pts: P2[] = [];
  for (let k = 0; k <= 12; k++) pts.push(swing((a * k) / 12, side));
  const from = Math.atan2(pts[12]![1] - z, pts[12]![0] - x), sweep = 2 * Math.PI - 2 * Math.atan2(f, drop);
  for (let k = 1; k <= 72; k++) { const t = from + side * sweep * (k / 72); pts.push([x + r * Math.cos(t), z + r * Math.sin(t)]); }
  for (let k = 11; k >= 0; k--) pts.push(swing((a * k) / 12, -side));
  return pts;
}
/** Stands that an aircraft can still reach after waiting on a turning circle; traffic on the lane is one-way. */
export function standsBeyond(pad: PadId, dir: Dir, kind: Stand['kind']): Stand[] {
  const { x } = padOf(pad), room = PAD_TURN + STAND_TURN;
  // cargo aircraft coming from the left reach their stands before the circles
  if (kind === 'cargo') return dir === 1 && pad === 'P1' ? STANDS.filter((s) => s.kind === 'cargo') : [];
  return STANDS.filter((s) => s.kind === 'passenger' && (dir === 1 ? s.x < x - room : s.x > x + room));
}

export interface Entry { block: string; /** Where the route enters and leaves the block, in metres along the route. */ a: number; b: number }
export interface Stop { /** Nose wheel position. */ s: number; /** First entry that needs clearance to pass this stop. */ first: number; runway: RunwayId | 0; /** On the runway, waiting for the fire crew. */ halt?: true }
export interface Route {
  track: Track;
  runway: RunwayId;
  dir: Dir;
  entries: Entry[];
  stops: Stop[];
  /** Arrivals: landing threshold, aiming point and start of the exit turn. Departures: end of the turn onto the runway. */
  thresholdS: number;
  aimS: number;
  /** Where the PAPI lights stand. */
  papiS: number;
  exitS: number;
  lineupS: number;
  /** Where an aircraft stops at a hangar door until the tug has hooked on. */
  pauseS?: number;
  /** Where the route ends: the stand, the turning circle, or the far end of the runway. */
  endS: number;
  /** Emergencies: where the aircraft stops on the runway. */
  haltS?: number;
  /** A circuit comes first; after it, `base` goes on from `s - offset`. `south`: it turns away from the terminal, over the end of runway 3. */
  circuit?: { base: Route; offset: number; south: boolean };
}

function speedCap(z: number, x: number, s: number, slowFrom: number, runwaySpeed: number): number {
  if (s > slowFrom) return z < -440 && x < -850 ? 2 : 2.6;
  if (z < -500) return 5.5;
  if (z < -385) return 9;
  if (z < -280 && x < 440 && x > 10) return 5;
  if (RUNWAYS.some((r) => Math.abs(z - r.z) < 6)) return runwaySpeed;
  return 15;
}

/** Splits a route into blocks and finds the places where an aircraft may stop and wait. */
function divide(track: Track, from: number, to: number, spec: Spec, circleS = Infinity): { entries: Entry[]; stops: Stop[] } {
  const entries: Entry[] = [];
  let gap = 0;
  for (let s = Math.ceil(from); s <= to; s++) {
    const x = track.px(s), z = track.pz(s);
    const block = blockAt(x, z), last = entries[entries.length - 1];
    if (!block) {
      if (Math.abs(x) < 1400 && last) { last.b = s; if (++gap > 12) throw new Error(`No block at ${x.toFixed(0)}, ${z.toFixed(0)}`); }
      continue;
    }
    gap = 0;
    if (last?.block === block) last.b = s; else entries.push({ block, a: s, b: s });
  }
  const stops: Stop[] = [];
  const tail = tailLength(spec) + 4;
  for (let i = 1; i < entries.length; i++) {
    const e = entries[i]!, runway = isRunway(e.block);
    if (e.block.startsWith('S')) continue; // the stand is already reserved
    let s = e.a - spec.overhang - 7;
    if (runway) { // the nose stays a little behind the hold line, also where the taxiway meets the runway at an angle
      const { z } = runwayOf(Number(e.block[1]) as RunwayId); let nose = e.a;
      while (nose > from && Math.abs(track.pz(nose) - z) <= HOLD_DISTANCE + 1) nose--;
      s = nose - spec.overhang;
    }
    if (entries[i - 1]!.block.startsWith('P') && e.block.startsWith('L')) s = Math.min(s, circleS); // leaving a turning circle
    if (s <= from + 1 || (stops.length && s <= stops[stops.length - 1]!.s + 1)) continue;
    // never wait with the tail still on a runway
    if (entries.slice(0, i).some((q) => isRunway(q.block) && s - tail < q.b)) continue;
    stops.push({ s, first: i, runway: runway ? (Number(e.block[1]) as RunwayId) : 0 });
  }
  return { entries, stops };
}

/**
 * With traffic moving left, the stretch of taxiway A between the hangars and the apron is used in both directions: by
 * arrivals going to a hangar and by aircraft coming from one. Whoever wants to use it needs the whole stretch at once.
 */
function claimStretch(route: Pick<Route, 'entries' | 'stops'>, from: number, last: string) {
  const { entries } = route, b = [...entries].reverse().find((e) => e.block === last)?.b ?? entries[entries.length - 1]!.b;
  entries.splice(from, 0, { block: 'STRETCH', a: entries[Math.max(0, from - 1)]!.a, b });
  for (const s of route.stops) if (s.first >= from) s.first++;
}

/**
 * The wings of a 777 or 787 reach over the edge of the turning circles. So beside a circle such an aircraft needs a second block, too:
 * on the taxi lane Q1 or Q2, which belongs to whoever is going round the circle, and on taxiway A O1 or O2, which belongs to whoever is on
 * it, because the tail of an aircraft that waits there comes close to the taxiway.
 */
export const ROUND: Readonly<Record<string, string>> = { L1: 'Q1', L3: 'Q2' };
const ON: Readonly<Record<string, string>> = { AM: 'O1', M: 'O1', N: 'O2' };
function besideCircles(route: Pick<Route, 'entries' | 'stops'>, spec: Spec, pad: PadId | null, waitS = 0) {
  const { entries, stops } = route, insert = (i: number, ...more: Entry[]) => { entries.splice(i, 0, ...more); for (const s of stops) if (s.first >= i) s.first += more.length; };
  if (spec.wide) for (let i = entries.length - 1; i >= 0; i--) { const e = entries[i]!, block = ROUND[e.block] ?? ON[e.block]; if (block) insert(i + 1, { ...e, block }); }
  if (!pad) return;
  // asked for together with the piece of the lane beside the circle; the first is given back at the waiting place, the second on leaving
  const i = entries.findIndex((e) => e.block === pad), { a } = entries[i - 1]!;
  insert(i, { block: `Q${pad[1]}`, a, b: waitS - tailLength(spec) - 8 }, { block: `O${pad[1]}`, a, b: entries[i]!.b });
}

const firstS = (t: Track, from: number, test: (x: number, z: number) => boolean): number => {
  for (let s = from; s < t.length; s++) if (test(t.px(s), t.pz(s))) return s;
  return t.length;
};

const cache = new Map<string, Route>();
const cached = (key: string, make: () => Route): Route => cache.get(key) ?? cache.set(key, make()).get(key)!;

/**
 * An arrival, from far out on the approach to a stand, or to a turning circle and from there to a stand.
 * All variants of one way are identical up to the point where they part, so an aircraft can change variant on the move.
 */
export function arrivalRoute(way: ArrivalWay, spec: Spec, stand: Stand | null, pad: PadId | null): Route {
  return cached(`A ${way} ${spec.id} ${stand?.id} ${pad}`, () => {
    const { dir, runway, exitX } = ARRIVALS[way], r = runwayOf(runway);
    const corners = arrivalCorners(way, stand);
    let points: P2[], endS: number | undefined, waitS: number | undefined;
    if (pad) {
      const p = padOf(pad), loop = padLoop(pad, dir), top = loop[0]!;
      points = [...roundedPath([...corners, [p.x, Z_LANE, PAD_TURN], [p.x, top[1]]], 1), ...loop.slice(1)];
      const near = new Track(points, () => 9);
      // wait on the way out of the circle, clear of the lane
      endS = near.length;
      while (near.pz(endS) < -354 + spec.overhang) endS -= 1;
      waitS = endS;
      if (stand) points.push(...roundedPath([[p.x, top[1] - 0.2], [p.x, Z_LANE, PAD_TURN], ...intoStand(stand)], 1));
      else points.push([p.x, top[1] - 6]);
    } else points = roundedPath([...corners, ...intoStand(stand!)], 1);
    const total = points.reduce((l, p, i) => (i ? l + Math.hypot(p[0] - points[i - 1]![0], p[1] - points[i - 1]![1]) : 0), 0);
    if (stand) endS = total;
    const track = new Track(points, (x, z, s) => speedCap(z, x, s, endS! - (stand?.pause ? stand.pause - 6 : 45), s < FAR + dir * exitX ? 26 : 13));
    const at = (x: number) => FAR + dir * x;
    const parts = divide(track, at(-dir * 1399), endS!, spec, waitS);
    if (stand?.way && dir === -1) claimStretch(parts, parts.entries.findIndex((e) => e.block === 'LL') + 1, 'HG');
    besideCircles(parts, spec, pad, waitS);
    const haltX = ARRIVALS[way].haltX;
    if (haltX !== undefined) {
      // cargo aircraft come the other way on the short piece of taxiway A behind W1, so all of it is asked for at once
      parts.stops = [{ s: at(haltX), first: 1, runway: 0, halt: true }, ...parts.stops.filter((q) => dir === 1 || !['A2', 'LM'].includes(parts.entries[q.first]!.block))];
    }
    return { track, runway, dir, ...parts, ...(haltX !== undefined ? { haltS: at(haltX) } : {}), thresholdS: at(threshold(r, dir)), aimS: at(aimPoint(runway, dir, spec)), papiS: at(papiX(runway, dir)), exitS: at(exitX), lineupS: 0, endS: endS!, ...(stand?.pause ? { pauseS: endS! - stand.pause } : {}) };
  });
}

/** Height of the circuit: 1,500 feet, as usual for airliners. */
export const CIRCUIT_HEIGHT = 457;
/** Straight flight between the last turn and the point the wheels aim for, and where the ordinary approach takes over. */
const FINAL = 5600;
export const HAND_OVER = 5200;
/**
 * Once round the airport and back to land: straight on from where the aircraft is now, two turns, back past the airport on the
 * outside, and two more turns onto the approach of `base`. The first turn begins at `turnX`; `radius` is that of every turn.
 */
export function circuitRoute(base: Route, from: P2, turnX: number, radius: number): Route {
  const d = base.dir, zf = runwayOf(base.runway).z, south = base.runway === 3, out = zf + (south ? 2 : -2) * radius;
  const joinS = Math.round(base.aimS) - HAND_OVER, back = base.track.px(base.aimS) - d * (FINAL + radius);
  const lay = (x: number) => roundedPath([from, [turnX + d * radius, from[1], radius], [turnX + d * radius, out, radius], [x, out, radius], [x, zf, radius], [base.track.px(joinS), zf]], 4);
  // the way back is made a little longer, so that the whole circuit measures a round number of metres and joins the approach without a seam
  const long = pathLength(lay(back)), points = lay(back - (d * (Math.ceil(long) - long)) / 2), n = Math.round(pathLength(points)), offset = n - joinS;
  const track = Track.join(new Track(points, () => 99), n, base.track, joinS), on = (s: number) => s + offset;
  return {
    ...base, track, entries: base.entries.map((e) => ({ block: e.block, a: on(e.a), b: on(e.b) })), stops: base.stops.map((q) => ({ ...q, s: on(q.s) })),
    thresholdS: on(base.thresholdS), aimS: on(base.aimS), papiS: on(base.papiS), exitS: on(base.exitS), endS: on(base.endS), ...(base.haltS !== undefined ? { haltS: on(base.haltS) } : {}), circuit: { base, offset, south },
  };
}

/** Where pushback ends: the main wheels on the taxi lane (or on taxiway A), the nose already pointing the way the aircraft will leave. */
export function pushbackPath(stand: Stand, dir: Dir, spec: Spec): { points: P2[]; endX: number; z: number } {
  const side = dir, r = 36; // the tail swings towards the side that traffic comes from
  if (!stand.way) {
    const endX = stand.x + side * (r + spec.wheelbase * 0.9 + 6);
    return { points: roundedPath([[stand.x, stand.stopZ + spec.wheelbase], [stand.x, Z_LANE, r], [endX, Z_LANE]], 1), endX, z: Z_LANE };
  }
  const [x, z] = standPoint(stand), h = standHeading(stand), endX = stand.x + side * (58 + spec.wheelbase * 0.9);
  const back: Corner[] = stand.way.slice(1, -1).reverse().map((c) => c);
  return { points: roundedPath([[x - Math.cos(h) * spec.wheelbase, z - Math.sin(h) * spec.wheelbase], ...back, [stand.x, Z_TWA, r], [endX, Z_TWA]], 1), endX, z: Z_TWA };
}

export type OutRoute = Route & { /** Nose wheel position after pushback. */ startS: number };
/** Everything from the end of pushback onwards; `corners` lead on from there. */
function outward(from: Stand, dir: Dir, spec: Spec, corners: readonly Corner[], runway: RunwayId, finish: (t: Track) => Pick<Route, 'lineupS' | 'endS'> & { last: number; pauseS?: number }, slow?: Stand): OutRoute {
  const { endX, z } = pushbackPath(from, dir, spec), lead = Math.max(80, Math.ceil(spec.length) + 4); // longer than the aircraft, whose tail is still behind
  const points = roundedPath([[endX + dir * lead, z], ...corners], 1);
  const total = points.reduce((l, p, i) => (i ? l + Math.hypot(p[0] - points[i - 1]![0], p[1] - points[i - 1]![1]) : 0), 0);
  const slowFrom = slow ? total - (slow.pause ? slow.pause - 6 : 45) : Infinity;
  const track = new Track(points, (x, zz, s) => speedCap(zz, x, s, slowFrom, 13)), startS = lead + spec.wheelbase, { last, ...end } = finish(track);
  const route: OutRoute = { track, runway, dir, ...divide(track, lead - spec.length, last, spec), thresholdS: 0, aimS: 0, papiS: 0, exitS: 0, ...end, startS };
  route.stops = route.stops.filter((s) => s.s > startS);
  if (from.way && dir === -1) claimStretch(route, 0, 'LL');
  besideCircles(route, spec, null);
  return route;
}

/** A departure, from the end of pushback to far beyond the runway. Aircraft that leave from a hangar join taxiway A directly. */
export function departureRoute(way: DepartureWay, spec: Spec, stand: Stand): OutRoute {
  return cached(`D ${way} ${spec.id} ${stand.id}`, () => {
    const { dir, runway } = DEPARTURES[way], rz = runwayOf(runway).z, corners = departureCorners(way);
    return outward(stand, dir, spec, stand.way ? corners.slice(2) : corners, runway, (track) => {
      // the last turn onto the runway, because some roll back along it first
      let onRunway = firstS(track, 0, (x) => x * dir > 1250);
      while (Math.abs(track.pz(onRunway - 1) - rz) < 0.05) onRunway--;
      return { lineupS: onRunway + spec.wheelbase * 2.2, endS: track.length - 5, last: firstS(track, onRunway + 10, (x) => Math.abs(x) > 1400) };
    });
  }) as OutRoute;
}

/**
 * From a gate to a hangar or back. Taxiway A and the apron lane are one-way, so with traffic moving right aircraft can
 * only go to the hangars, and with traffic moving left only come back from them.
 */
export function moveRoute(from: Stand, to: Stand, dir: Dir, spec: Spec): OutRoute {
  return cached(`M ${from.id} ${to.id} ${dir} ${spec.id}`, () => outward(from, dir, spec,
    to.way ? [[-600, Z_LANE, 60], [-748, Z_TWA, 120], ...intoStand(to)] : [[-748, Z_TWA, 120], [-600, Z_LANE, 60], ...intoStand(to)], 1,
    (track) => ({ lineupS: 0, endS: track.length, last: track.length, ...(to.pause ? { pauseS: track.length - to.pause } : {}) }), to)) as OutRoute;
}
export const ALL_STANDS: readonly Stand[] = [...STANDS, ...HANGAR_STANDS];

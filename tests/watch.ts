/**
 * An independent referee for the traffic simulation. It looks only at where the aircraft are and how they move,
 * never at the simulation's own reservations, and records every rule that is broken.
 */
import { TRAILERS } from '../src/sim/crew';
import { RUNWAYS, RUNWAY_WIDTH, TURN_PADS } from '../src/sim/layout';
import { wrapAngle } from '../src/sim/path';
import type { Phase, Plane } from '../src/sim/plane';
import { DT, Traffic, type TrafficEvent, type TrafficOptions } from '../src/sim/traffic';
import { ARRIVALS, DEPARTURES, type ArrivalWay } from '../src/sim/routes';
import type { Spec } from '../src/sim/specs';

type Seg = [ax: number, az: number, bx: number, bz: number];
/** The aircraft seen from above: body and two swept wings. */
export function outline(x: number, z: number, heading: number, spec: Spec): Seg[] {
  const c = Math.cos(heading), s = Math.sin(heading);
  const at = (f: number, r: number): [number, number] => [x + c * f - s * r, z + s * f + c * r];
  const nose = at(spec.wheelbase + spec.overhang, 0), tail = at(spec.wheelbase + spec.overhang - spec.length, 0), root = at(spec.wheelbase * 0.4, 0);
  const l = at(-spec.wheelbase * 0.4, -spec.span / 2), r = at(-spec.wheelbase * 0.4, spec.span / 2);
  return [[...nose, ...tail], [...root, ...l], [...root, ...r]];
}
export function pointSeg(px: number, pz: number, [ax, az, bx, bz]: Seg): number {
  const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
function segSeg(p: Seg, q: Seg): number {
  const side = (s: Seg, x: number, z: number) => (s[2] - s[0]) * (z - s[1]) - (s[3] - s[1]) * (x - s[0]);
  if (side(p, q[0], q[1]) * side(p, q[2], q[3]) < 0 && side(q, p[0], p[1]) * side(q, p[2], p[3]) < 0) return 0;
  return Math.min(pointSeg(p[0], p[1], q), pointSeg(p[2], p[3], q), pointSeg(q[0], q[1], p), pointSeg(q[2], q[3], p));
}

export interface Report {
  problems: string[];
  counts: Record<string, number>;
  /** How often each way in or out was used. */
  ways: Record<string, number>;
  stands: Record<string, number>;
  /** Shortest distance ever seen between two aircraft on the ground, less the width of a body. */
  closest: number;
  closestWhere: string;
  longestWait: number; longestWaitWhere: string;
  /** Seconds from first appearing on the approach to the stand, and from pushback to lift-off. */
  arrivalTimes: number[]; departureTimes: number[];
  touchdowns: { way: string; x: number; v: number }[];
  liftoffs: { way: string; x: number }[];
  /** Seconds each wind change took. */
  windChanges: number[];
  hours: number;
  /** Why landings were called off. */
  blocked: string[];
  /** Simulated seconds per real second. */
  speed: number;
}

const circling = (p: Plane) => TURN_PADS.some((t) => p.x > t.box[0] && p.x < t.box[2] && p.z > t.box[1] && p.z < t.box[3]);

interface Memory { x: number; z: number; y: number; h: number; v: number; phase: Phase; pitch: number }

export function run(options: TrafficOptions, hours: number, each?: (t: Traffic) => void): Report {
  const sim = new Traffic(options);
  const rep: Report = { problems: [], counts: {}, ways: {}, stands: {}, closest: Infinity, closestWhere: '', longestWait: 0, longestWaitWhere: '', arrivalTimes: [], departureTimes: [], touchdowns: [], liftoffs: [], windChanges: [], blocked: [], hours, speed: 0 };
  const seen = new Set<string>();
  const bad = (key: string, text: string) => { if (!seen.has(key) && rep.problems.length < 25) { seen.add(key); rep.problems.push(`${(sim.time / 60).toFixed(1)} min: ${text}`); } };
  const name = (p: Plane) => `#${p.id} ${p.spec.id} ${p.phase} ${p.way ?? p.stand?.id} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`;
  const born = new Map<number, number>(), pushed = new Map<number, number>(), before = new Map<number, Memory>();
  let asked = NaN;
  sim.onEvent = (e: TrafficEvent) => {
    rep.counts[e.kind] = (rep.counts[e.kind] ?? 0) + 1;
    const p = e.plane;
    if (e.kind === 'spawn') { born.set(p!.id, e.t); rep.ways[p!.way!] = (rep.ways[p!.way!] ?? 0) + 1; }
    if (e.kind === 'pushback') { pushed.set(p!.id, e.t); rep.ways[p!.way!] = (rep.ways[p!.way!] ?? 0) + 1; }
    if (e.kind === 'parked' || e.kind === 'hangar') { if (born.has(p!.id)) rep.arrivalTimes.push(e.t - born.get(p!.id)!); born.delete(p!.id); rep.stands[p!.stand!.id] = (rep.stands[p!.stand!.id] ?? 0) + 1; }
    if (e.kind === 'touchdown') {
      const a = ARRIVALS[p!.way as ArrivalWay], r = RUNWAYS[a.runway - 1]!, past = (p!.x - (a.dir === 1 ? r.thresholdL : r.thresholdR)) * a.dir;
      rep.touchdowns.push({ way: p!.way!, x: p!.x, v: p!.v });
      if (past < 60 || past > 900 || Math.abs(p!.z - r.z) > 1) bad(`td${p!.way}`, `touchdown ${past.toFixed(0)} m past the threshold: ${name(p!)}`);
    }
    if (e.kind === 'lift-off') {
      rep.departureTimes.push(e.t - pushed.get(p!.id)!); rep.liftoffs.push({ way: p!.way!, x: p!.x });
      if (Math.abs(p!.x) > 1300) bad(`lo${p!.way}`, `lift-off beyond the runway: ${name(p!)}`);
    }
    if (e.kind === 'wind-asked') asked = e.t;
    if (e.kind === 'wind-changed') rep.windChanges.push(e.t - asked);
  };
  const t0 = performance.now();
  for (let n = 0, total = Math.round((hours * 3600) / DT); n < total; n++) {
    sim.step();
    each?.(sim);
    for (const p of sim.planes) {
      const m = before.get(p.id);
      if (m) {
        // no jumps: position must follow speed, and speed, heading and pitch must change gradually
        const moved = Math.hypot(p.x - m.x, p.z - m.z), flown = Math.max(p.v, m.v) * DT;
        if (moved > flown * 1.05 + 0.012) bad(`jump${p.phase}`, `jumped ${moved.toFixed(3)} m in one step (speed allows ${flown.toFixed(3)}): ${name(p)}`);
        if (Math.abs(p.v - m.v) > 3.4 * DT) bad(`dv${p.phase}`, `speed changed by ${((p.v - m.v) / DT).toFixed(1)} m/s2: ${name(p)}`);
        if (Math.abs(p.y - m.y) > 16 * DT) bad(`dy${p.phase}`, `height jumped ${(p.y - m.y).toFixed(2)} m: ${name(p)}`);
        if (Math.abs(wrapAngle(p.heading - m.h)) > 0.42 * DT + 0.0005) bad(`dh${p.phase}`, `heading jumped ${(wrapAngle(p.heading - m.h) / DT).toFixed(2)} rad/s: ${name(p)}`);
        if (Math.abs(p.pitch - m.pitch) > 0.07 * DT) bad(`dp${p.phase}`, `pitch jumped: ${name(p)}`);
      }
      before.set(p.id, { x: p.x, z: p.z, y: p.y, h: p.heading, v: p.v, phase: p.phase, pitch: p.pitch });
      if (!Number.isFinite(p.x + p.z + p.y + p.heading + p.v + p.pitch + p.roll)) bad('nan', `not a number: ${name(p)}`);
      // on the tug, the cradle holds the nose wheel; inside a hangar the aircraft keeps clear of the walls
      if (p.phase === 'pushback' && p.v > 0 && !p.hooked) bad('tug', `moves backwards without a tug: ${name(p)}`);
      if (p.y < -0.001) bad('under', `below the ground: ${name(p)}`);
      if (p.phase !== 'parked' && p.phase !== 'pushback' && p.waited > rep.longestWait) { rep.longestWait = p.waited; rep.longestWaitWhere = name(p); }
      // on the ground, the main wheels stay on the way the aircraft is supposed to go
      const w = p.way && p.way !== 'move' && (p.way in ARRIVALS ? ARRIVALS[p.way as ArrivalWay] : DEPARTURES[p.way as keyof typeof DEPARTURES]);
      if (w && ['rollout', 'take-off'].includes(p.phase) && Math.cos(p.heading) * w.dir < 0.8) bad(`way${p.phase}`, `wrong direction on the runway: ${name(p)}`);
    }
    if (n % 15) continue; // four times a second is enough for distances
    for (const id of [...before.keys()]) if (!sim.planes.some((p) => p.id === id)) before.delete(id);
    const low = sim.planes.filter((p) => p.y < 45);
    const shapes = new Map(low.map((p) => [p, outline(p.x, p.z, p.heading, p.spec)] as const));
    for (const r of RUNWAYS) {
      // anybody with any part over the runway strip; landings count from the threshold onwards
      const on = low.filter((p) => shapes.get(p)!.some((g) => segSeg(g, [r.x0, r.z, r.x1, r.z]) < RUNWAY_WIDTH / 2 + 3));
      if (on.length > 1) bad(`rw${r.id}`, `${on.length} aircraft on runway ${r.id}: ${on.map(name).join(' and ')}`);
    }
    // ground crews: out of the way of everything that moves, and the jet bridge drawn back
    for (const p of low) {
      if (p.v < 0.05) continue;
      if (p.stand && (p.phase === 'pushback' || p.phase === 'taxi-in')) { const c = sim.crews.find((q) => q.stand === p.stand); if (c?.bridge && c.bridge.k > 0 && Math.abs(p.x - c.stand.x) < 60 && p.z < -520) bad(`bridge${c.stand.id}`, `the jet bridge is still out: ${name(p)}`); }
      for (const c of sim.crews) {
        if (Math.hypot(p.x - c.stand.x, p.z - c.stand.stopZ) > 170) continue;
        for (const u of c.units) for (const back of [0, ...(TRAILERS[u.kind]?.at ?? [])]) {
          const [x, z] = u.at(u.s - back * 1.25), d = Math.min(...shapes.get(p)!.map((g) => pointSeg(x, z, g)));
          if (d < 7) bad(`crew${u.kind}`, `a ${u.kind} of stand ${c.stand.id} is ${d.toFixed(1)} m from the middle of a moving aircraft: ${name(p)}`);
        }
      }
    }
    for (let i = 0; i < sim.planes.length; i++) for (let j = i + 1; j < sim.planes.length; j++) {
      const a = sim.planes[i]!, b = sim.planes[j]!, flat = Math.hypot(a.x - b.x, a.z - b.z);
      if (a.airborne && b.airborne) { if (flat < 420 && Math.abs(a.y - b.y) < 90) bad('air', `too close in the air: ${name(a)} and ${name(b)}`); continue; }
      if (flat > 160 || a.y > 45 || b.y > 45) continue;
      let d = Infinity;
      for (const p of shapes.get(a)!) for (const q of shapes.get(b)!) d = Math.min(d, segSeg(p, q));
      d -= 2.6;
      if (d < rep.closest) { rep.closest = d; rep.closestWhere = `${name(a)} and ${name(b)}`; }
      if (d < 8) bad(`near${a.id}-${b.id}`, `only ${d.toFixed(1)} m apart: ${name(a)} and ${name(b)}`);
      // head-on: both moving towards each other on the same line; going round a turning circle does not count
      if (circling(a) || circling(b)) continue;
      const across = Math.abs((b.x - a.x) * Math.sin(a.heading) - (b.z - a.z) * Math.cos(a.heading)), ahead = (b.x - a.x) * Math.cos(a.heading) + (b.z - a.z) * Math.sin(a.heading);
      if (Math.cos(a.heading - b.heading) < -0.98 && a.v > 0.5 && b.v > 0.5 && ahead > 0 && ahead < 150 && across < 25) bad(`head${a.phase}${b.phase}`, `head-on: ${name(a)} and ${name(b)}`);
    }
  }
  rep.blocked = sim.blocked;
  rep.speed = (hours * 3600) / ((performance.now() - t0) / 1000);
  return rep;
}

export function summary(r: Report): string {
  const stat = (a: number[]) => (a.length ? `${Math.min(...a).toFixed(0)} to ${Math.max(...a).toFixed(0)}, average ${(a.reduce((x, y) => x + y, 0) / a.length).toFixed(0)}` : 'none');
  return [`${r.hours} h simulated at ${r.speed.toFixed(0)} times real time`, `events ${JSON.stringify(r.counts)}`, `ways ${JSON.stringify(r.ways)}`, `stands ${JSON.stringify(r.stands)}`,
    `closest ${r.closest.toFixed(1)} m: ${r.closestWhere}`, `longest wait ${r.longestWait.toFixed(0)} s: ${r.longestWaitWhere}`,
    `approach to stand ${stat(r.arrivalTimes)} s; pushback to lift-off ${stat(r.departureTimes)} s; wind change ${stat(r.windChanges)} s`,
    ...r.blocked.map((b) => `called off ${b}`),
    ...r.problems.map((p) => `PROBLEM ${p}`)].join('\n');
}

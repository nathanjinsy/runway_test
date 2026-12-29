import { describe, expect, test } from 'vitest';
import { HOLDS, RUNWAYS, STANDS, TAXIWAYS, TURN_PADS, UNPAINTED, Z_LANE, taxiPath } from '../src/sim/layout';
import type { P2 } from '../src/sim/path';
import {
  ARRIVALS, DEPARTURES, arrivalRoute, blockAt, departureRoute, isRunway, runwayOf, standsBeyond,
  type ArrivalWay, type DepartureWay, type Route,
} from '../src/sim/routes';
import { SPECS, tailLength } from '../src/sim/specs';

const lines: P2[][] = TAXIWAYS.filter((t) => !UNPAINTED.has(t.id)).map(taxiPath);
for (const r of RUNWAYS) lines.push([[r.x0 - 200, r.z], [r.x1 + 200, r.z]]);
for (const s of STANDS) lines.push([[s.x, Z_LANE], [s.x, s.stopZ]]);
for (const p of TURN_PADS) lines.push(Array.from({ length: 73 }, (_, k) => [p.x + p.r * Math.cos((k * Math.PI) / 36), p.z + p.r * Math.sin((k * Math.PI) / 36)] as P2));
const boxes = lines.map((l) => [Math.min(...l.map((p) => p[0])), Math.min(...l.map((p) => p[1])), Math.max(...l.map((p) => p[0])), Math.max(...l.map((p) => p[1]))] as const);
/** Distance to the nearest painted line, up to 60 m. */
function toPaint(x: number, z: number): number {
  let best = 60;
  lines.forEach((l, k) => {
    const box = boxes[k]!;
    if (x < box[0] - best || x > box[2] + best || z < box[1] - best || z > box[3] + best) return;
    for (let i = 1; i < l.length; i++) {
      const a = l[i - 1]!, b = l[i]!, dx = b[0] - a[0], dz = b[1] - a[1];
      const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
    }
  });
  return best;
}

const passenger = STANDS.filter((s) => s.kind === 'passenger'), cargo = STANDS.filter((s) => s.kind === 'cargo');
const all: [string, Route][] = [];
for (const spec of [SPECS.a321, SPECS.b738, SPECS.b37m, SPECS.b39m, SPECS.b763]) {
  for (const way of Object.keys(ARRIVALS) as ArrivalWay[]) {
    for (const s of STANDS) all.push([`${way} to ${s.id}, ${spec.id}`, arrivalRoute(way, spec, s, null)]);
    if (spec.small) for (const pad of ['P1', 'P2'] as const) for (const s of standsBeyond(pad, ARRIVALS[way].dir, 'passenger')) all.push([`${way} by circle ${pad} to ${s.id}, ${spec.id}`, arrivalRoute(way, spec, s, pad)]);
  }
  for (const way of Object.keys(DEPARTURES) as DepartureWay[]) for (const s of [...passenger, ...(DEPARTURES[way].cargo ? cargo : [])]) {
    if (spec.small || DEPARTURES[way].wide) all.push([`${way} from ${s.id}, ${spec.id}`, departureRoute(way, spec, s)]);
  }
}

describe('routes', () => {
  test('aircraft follow the painted lines everywhere on the airport', () => {
    const done = new Set<string>(), off: string[] = [];
    for (const [name, r] of all) for (let s = (r as { startS?: number }).startS ?? 0; s < r.endS; s += 3) {
      const x = r.track.px(s), z = r.track.pz(s), circle = name.includes('circle'), key = `${Math.round(x)} ${Math.round(z)} ${circle}`;
      if (Math.abs(x) > 1290 || done.has(key)) continue; // most routes share most of their way
      done.add(key);
      const block = blockAt(x, z) ?? '';
      // only the turn between the lane and a stand, and the way on and off a turning circle, have no line of their own
      const free = (z < Z_LANE + 1 && z > Z_LANE - 45) || /^P[12]$/.test(block) || (circle && /^L[1-4]$/.test(block));
      const d = toPaint(x, z);
      if (d > (free ? 14 : 1.5)) off.push(`${name}: ${d.toFixed(1)} m beside the line at ${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
    expect(done.size).toBeGreaterThan(3000);
    expect(off).toEqual([]);
  });

  test('every place to wait keeps the whole aircraft off the runways', () => {
    for (const [name, r] of all) {
      const spec = Object.values(SPECS).find((q) => name.endsWith(q.id)) ?? SPECS.a321;
      expect(r.stops.length, name).toBeGreaterThan(2);
      for (const stop of r.stops) {
        if (stop.halt) { expect(Math.abs(r.track.pz(stop.s)), `${name}: an emergency stops on runway 1`).toBeLessThan(1); continue; }
        for (let back = 0; back <= tailLength(spec); back += 3) expect(isRunway(blockAt(r.track.px(stop.s - back), r.track.pz(stop.s - back)) ?? ''), `${name} stop at ${stop.s}`).toBe(false);
        if (stop.runway) {
          const nose = r.track.pz(stop.s + spec.overhang), runway = runwayOf(stop.runway);
          // the nose stays behind the painted hold line, but close to it
          expect(Math.abs(nose - runway.z), name).toBeGreaterThanOrEqual(88);
          expect(Math.abs(nose - runway.z), name).toBeLessThan(96);
          expect(HOLDS.some((h) => Math.hypot(h.x - r.track.px(stop.s), h.z - r.track.pz(stop.s)) < 14 + (h.half ?? 0) / 2 + spec.overhang), `${name} painted hold line`).toBe(true);
        }
      }
    }
  });
});

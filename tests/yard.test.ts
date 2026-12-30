import { expect, test } from 'vitest';
import { BUILDINGS, STANDS } from '../src/sim/layout';
import { FLEET, Traffic } from '../src/sim/traffic';
import { VAN, type Car } from '../src/sim/yard';
import { outline, pointSeg } from './watch';

interface Box { x: number; z: number; h: number }
/** Free space between two vans along their best separating direction; negative when they overlap. */
function gap(a: Box, b: Box): number {
  let best = -Infinity;
  for (const h of [a.h, a.h + Math.PI / 2, b.h, b.h + Math.PI / 2]) {
    const c = Math.cos(h), s = Math.sin(h), reach = (q: Box) => VAN.half * Math.abs(c * Math.cos(q.h) + s * Math.sin(q.h)) + VAN.wide * Math.abs(-c * Math.sin(q.h) + s * Math.cos(q.h));
    best = Math.max(best, Math.abs((a.x - b.x) * c + (a.z - b.z) * s) - reach(a) - reach(b));
  }
  return best;
}
const box = (c: Car): Box => ({ x: c.x, z: c.z, h: c.heading });

test.each([[401, 1, false], [402, -1, false], [403, 1, true]] as const)('two hours of ground crews on the road, seed %i, traffic %i, rush hour %s', (seed, dir, rush) => {
  const t = new Traffic({ seed, dir, maxPlanes: 8, fleet: FLEET, windEvery: 2400 }), wrong = new Set<string>(), late: number[] = [], served = new Set<string>(), parkedAt = new Map<number, number>(), still = new Map<Car, number>();
  let closest = Infinity, away = 0, before = new Map<string, [number, number]>(), waitingLong = 0;
  t.onEvent = (e) => { if (e.kind === 'parked') { parkedAt.set(e.plane!.id, e.t); } };
  for (let s = 0; s < 7200 * 4; s++) {
    t.advance(0.25);
    if (rush && s === 1200) t.play('rush-hour');
    const cars: Car[] = [...t.yard.vans, ...t.yard.others], name = (c: Car) => `${c.kind} ${cars.indexOf(c)} at ${c.x.toFixed(0)},${c.z.toFixed(0)}`;
    away = Math.max(away, t.yard.vans.filter((v) => v.job >= 0).length);
    cars.forEach((a, i) => {
      for (const b of cars.slice(i + 1)) { if (Math.hypot(a.x - b.x, a.z - b.z) > 9) continue; const g = gap(box(a), box(b)); closest = Math.min(closest, g); if (g < 0.25 && wrong.size < 12) wrong.add(`${name(a)} and ${name(b)}: ${g.toFixed(2)} m`); }
      for (const q of BUILDINGS) if (Math.abs(a.x - q.x) < q.w / 2 + 1 && Math.abs(a.z - q.z) < q.d / 2 + 1 && !q.angle && wrong.size < 12) wrong.add(`${name(a)} in the ${q.id}`);
      // on the open road nobody stands around for long
      const road = a.z > -712 && a.z < -698, w = a.v < 0.05 && road ? (still.get(a) ?? 0) + 0.25 : 0; still.set(a, w); waitingLong = Math.max(waitingLong, w);
      if (!Number.isFinite(a.x + a.z + a.heading)) wrong.add('not a number');
      for (const p of t.planes) if (p.v > 0.05 && p.y < 5 && p.z < -560 && Math.abs(p.x - a.x) < 70) { const d = Math.min(...outline(p.x, p.z, p.heading, p.spec).map((g) => pointSeg(a.x, a.z, g))); if (d < 12 && wrong.size < 12) wrong.add(`${name(a)} is ${d.toFixed(1)} m from ${p.flight}, ${p.phase}`); }
    });
    // people walk, they never jump
    const now = new Map<string, [number, number]>();
    t.yard.vans.forEach((v, i) => v.ways.forEach((w, k) => { const q = w.at(v.time), id = `${i} ${k} ${v.state}`, b = before.get(id); if (b && Math.hypot(q.x - b[0], q.z - b[1]) > 0.8 && wrong.size < 12) wrong.add(`somebody jumps at ${q.x.toFixed(0)},${q.z.toFixed(0)}`); now.set(id, [q.x, q.z]); }));
    before = now;
    for (const p of t.planes) if (p.phase === 'parked' && parkedAt.has(p.id)) { const c = t.crews.find((q) => q.stand === p.stand); if (c?.staffed) { late.push(t.time - parkedAt.get(p.id)!); served.add(p.stand!.id); parkedAt.delete(p.id); } }
  }
  const all = `${late.length} aircraft met, ${late.filter((l) => l < 1).length} without waiting, latest ${Math.max(...late).toFixed(0)} s; ${t.yard.trips} trips, ${away} teams away at once, closest ${closest.toFixed(2)} m, longest stop on the road ${waitingLong.toFixed(0)} s, never met ${parkedAt.size}`;
  console.log(all);
  expect([...wrong], all).toEqual([]);
  expect(late.length, all).toBeGreaterThan(25); expect(late.filter((l) => l < 1).length / late.length, all).toBeGreaterThan(rush ? 0.8 : 0.9); expect(Math.max(...late), all).toBeLessThan(150);
  expect(served.size).toBe(STANDS.length); expect(t.yard.trips, all).toBeGreaterThan(20); expect(waitingLong, all).toBeLessThan(45); expect(parkedAt.size, all).toBeLessThan(3);
}, 300000);

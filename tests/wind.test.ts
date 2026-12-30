import { expect, test } from 'vitest';
import { GUESTS, type Guest } from '../src/sim/specs';
import { FLEET, Traffic, type TrafficEvent } from '../src/sim/traffic';
import { expectSafe } from './rules';
import { run } from './watch';

test.each([[51, 8], [52, 14]])('three hours with the wind changing every 15 minutes, seed %i, %i aircraft', (seed, maxPlanes) => {
  const r = run({ seed, dir: 1, maxPlanes, windEvery: 900 }, 3);
  expectSafe(r);
  expect(r.blocked).toEqual([]);
  expect(r.windChanges.length).toBeGreaterThan(8);
  expect(Math.max(...r.windChanges)).toBeLessThan(900);
  expect(r.ways.E2! + r.ways.E3!).toBeGreaterThan(8);
  expect(r.ways.W2! + r.ways.W3!).toBeGreaterThan(8);
}, 300000);

test('the same seed gives the same flights, another seed gives different ones', () => {
  const log = (seed: number) => {
    const out: string[] = [], t = new Traffic({ seed, dir: 1, maxPlanes: 8, windEvery: 700 });
    t.onEvent = (e: TrafficEvent) => out.push(`${e.t.toFixed(3)} ${e.kind} ${e.plane?.id} ${e.plane?.x.toFixed(6)}`);
    t.advance(1500);
    return out.join('\n');
  };
  expect(log(5)).toBe(log(5));
  expect(log(5)).not.toBe(log(6));
}, 300000);

test('the viewer can ask for flights and change their mind about the wind', () => {
  const t = new Traffic({ seed: 3, dir: 1, maxPlanes: 8, arrivalEvery: 100000, turnaround: 100000, maintenance: 0 });
  const seen: string[] = [];
  t.onEvent = (e) => seen.push(e.kind);
  t.advance(1);
  for (const p of t.planes) p.turnaround = 1e9;
  t.advance(10);
  const before = seen.filter((k) => k === 'pushback').length;
  t.requestDeparture();
  t.advance(2);
  expect(seen.filter((k) => k === 'pushback').length, 'the ground crew clears the stand first').toBe(before);
  t.advance(50);
  expect(seen.filter((k) => k === 'pushback').length).toBe(before + 1);
  t.advance(400);
  const spawned = seen.filter((k) => k === 'spawn').length;
  t.requestArrival();
  t.advance(2);
  expect(seen.filter((k) => k === 'spawn').length).toBe(spawned + 1);
  t.setWind(-1);
  expect(t.turningTo).toBe(-1);
  t.setWind(1);
  expect(t.turningTo).toBe(null);
  t.advance(60);
  expect(t.dir).toBe(1);
  t.setWind(-1);
  t.advance(900);
  expect(t.dir).toBe(-1);
});

test('the viewer can call in a widebody, in both directions', () => {
  for (const [seed, dir] of [[8, 1], [9, -1]] as const) {
    const t = new Traffic({ seed, dir, maxPlanes: 8, fleet: FLEET });
    t.advance(300);
    t.requestWide();
    const guest = t.wantWide!, here = (g: Guest) => t.planes.some((q) => q.spec.id === g.id && q.livery === g.livery);
    expect(guest, 'the first of the list that is not here').toBe(GUESTS.find((g) => !here(g)));
    t.requestWide(); // one at a time
    expect(t.wantWide).toBe(guest);
    for (let s = 0; s < 900 && t.wantWide; s++) t.advance(1);
    expect(t.wantWide).toBe(null); expect(here(guest)).toBe(true);
  }
});

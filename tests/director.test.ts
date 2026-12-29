import { expect, test } from 'vitest';
import { RUNWAYS, RUNWAY_WIDTH } from '../src/sim/layout';
import type { Plane } from '../src/sim/plane';
import { FLEET, Traffic } from '../src/sim/traffic';
import { ALL_STANDS } from '../src/sim/routes';
import { stopBars } from '../src/sim/stopbars';
import { HOLDS, TAXI_WIDTH } from '../src/sim/layout';
import { Director, nextAtGate, nextOnRunway, type Kind } from '../src/view/director';
import { atCrews, atRescue, atStand, besideRunway, inBuilding, onTower, toTaxiway } from '../src/view/spots';

const seeded = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

for (const [dir, rate, seed] of [[1, 1, 21], [-1, 1, 22], [1, 4, 23]] as const) test(`the director always has something to show, traffic ${dir}, speed ${rate}`, () => {
  const sim = new Traffic({ seed, dir, maxPlanes: 8, fleet: FLEET, windEvery: 1500 }), d = new Director(sim, seeded(seed)), step = 0.25;
  sim.advance(150); d.rate = rate;
  const shown = new Map<Kind, number>(), landed = new Set<number>(), seen = new Set<number>(); let since = 0, cuts = 0, longest = 0, shortest = Infinity;
  sim.onEvent = (e) => { if (e.kind === 'touchdown') { landed.add(e.plane!.id); if (d.now.plane === e.plane && d.now.kind === 'runway') seen.add(e.plane!.id); } };
  for (let t = 0; t < 3600 / rate; t += step) {
    sim.advance(step * rate); since += step;
    const cut = d.update(step);
    if (cut) {
      cuts++; shown.set(cut.kind, (shown.get(cut.kind) ?? 0) + 1); if (cuts > 1) { longest = Math.max(longest, since); shortest = Math.min(shortest, since); } since = 0;
      if (cut.kind !== 'air') { expect(cut.plane, cut.kind).toBeTruthy(); expect(sim.planes).toContain(cut.plane); }
      if (cut.kind === 'wing') expect(cut.plane!.spec.stand).toBe('passenger');
    }
    if (d.now.plane) expect(d.now.plane.phase === 'gone' && d.time > 1).toBe(false);
  }
  // no picture is a flash, none becomes boring
  expect(shortest).toBeGreaterThanOrEqual(2.5); expect(longest).toBeLessThan(33);
  expect(cuts).toBeGreaterThan(3600 / rate / 20);
  if (rate === 1) for (const k of ['air', 'tower', 'runway', 'gate', 'follow', 'pilot', 'wing', 'crew'] as Kind[]) expect(shown.get(k) ?? 0, `${k} is used`).toBeGreaterThan(1);
  // the heart of it: nearly every landing is on the screen when the wheels touch
  expect(landed.size).toBeGreaterThan(8); expect(seen.size / landed.size).toBeGreaterThan(0.85);
}, 300000);

test('cameras on the ground stand clear of taxiways, runways and buildings', () => {
  for (const s of ALL_STANDS) for (const a of [0, 1, 2, 3]) { const { eye } = atStand(s, a); expect(inBuilding(...eye), `${s.id} angle ${a}`).toBe(false); expect(eye[1]).toBeGreaterThan(1.5); }
  for (const [x, z] of [[0, 0], [-1000, 900], [1200, 431], [500, -600], [-600, -500]] as const) expect(inBuilding(...onTower(x, z))).toBe(false);
  for (const dir of [1, -1] as const) {
    const sim = new Traffic({ seed: 31, dir, maxPlanes: 8, fleet: FLEET }), places = new Set<string>();
    for (let t = 0; t < 5400; t += 2) {
      sim.advance(2);
      for (const p of sim.planes) if (p.route && ['approach', 'take-off', 'line-up'].includes(p.phase)) for (const a of [0, 1]) {
        const e = besideRunway(p, a), key = e.join(); if (places.has(key)) continue; places.add(key);
        expect(toTaxiway(e[0], e[2]), key).toBeGreaterThan(TAXI_WIDTH / 2 + 10); expect(Math.min(...RUNWAYS.map((r) => Math.abs(r.z - e[2]))), key).toBeGreaterThan(45);
      }
      const r = nextOnRunway(sim), g = nextAtGate(sim); if (r) expect(sim.planes).toContain(r); if (g) expect(sim.planes).toContain(g);
    }
    expect(places.size).toBeGreaterThan(4);
  }
}, 300000);

for (const dir of [1, -1] as const) test(`the director tells a bird strike from the take-off to the fire crew, traffic ${dir}`, () => {
  const sim = new Traffic({ seed: dir === 1 ? 4 : 9, dir, maxPlanes: 8, fleet: FLEET }), d = new Director(sim, seeded(7)); sim.advance(200); sim.play('bird-strike');
  for (let s = 0; s < 900 * 4 && !sim.scenario!.ready; s++) sim.advance(0.25);
  d.skip(); const at: Record<string, string> = {}, seen = new Set<string>(), strangers = new Set<string>();
  for (let s = 0; s < 760 * 10 && sim.scenario; s++) {
    sim.advance(0.1); d.update(0.1); const c = sim.scenario; if (!c) break; const p = c.star!, own = d.now.plane === p, since = sim.time - c.struck;
    if (since >= 0 && !at.strike) at.strike = `${d.now.kind} ${own}`; if (since > 4 && !at.after) at.after = `${d.now.kind} ${own}`; if (since > 14 && !at.call) at.call = `${d.now.kind} ${own}`;
    if (p.phase === 'rollout' && !at.down) at.down = `${d.now.kind} ${own}`; if (p.phase === 'stopped') seen.add(d.now.kind); if (sim.rescue.state === 'out') seen.add(`out ${d.now.kind}`);
    if ((c.step === 'near' || c.step === 'event' || c.step === 'down') && !own) strangers.add(`${c.step} ${d.now.kind} ${d.now.plane?.flight}`);
  }
  expect(at).toEqual({ strike: 'runway true', after: 'follow true', call: 'pilot true', down: 'runway true' });
  expect([...seen]).toEqual(expect.arrayContaining(['out rescue', 'rescue', 'follow'])); expect([...strangers]).toEqual([]);
}, 300000);

test('cameras at the ground crew station and beside the way of the fire trucks stand clear of buildings, roads and runways', () => {
  for (const a of [0, 1, 2]) { const e = atCrews(a); expect(inBuilding(...e), `crews ${a}`).toBe(false); expect(Math.abs(e[2] + 705) > 6.5 || e[1] > 9, `crews ${a} on the road`).toBe(true); }
  for (const dir of [1, -1] as const) for (const [x, z] of [[-775, -508], [-800, -467], [-800, -300], [-800, -180], [-700, -150], [-650, -104], [-300, 0], [800, 30]] as const) {
    const e = atRescue(x, z, { dir } as unknown as Plane); expect(inBuilding(...e)).toBe(false); expect(Math.abs(e[2]), `${x},${z}`).toBeGreaterThan(RUNWAY_WIDTH / 2 + 8);
    expect(toTaxiway(e[0], e[2]), `${x},${z}: ${e.join()}`).toBeGreaterThan(17);
  }
});

test('stop bars are red unless an aircraft has been cleared over the line', () => {
  for (const dir of [1, -1] as const) {
    const sim = new Traffic({ seed: 41, dir, maxPlanes: 8, fleet: FLEET }); let open = 0, held = 0;
    for (let t = 0; t < 5400; t++) {
      sim.advance(1);
      const red = stopBars(sim.planes); expect(red.length).toBe(HOLDS.length);
      for (const p of sim.planes) {
        if (!p.route || p.airborne || p.phase === 'parked') continue;
        const n = p.noseWheel;
        HOLDS.forEach((h, i) => {
          const d = Math.hypot(h.x - n.x, h.z - n.z);
          // nobody rolls over red lamps
          if ((d < 5 || (h.half && Math.abs(h.x - n.x) < h.half - 14 && Math.abs(h.z - n.z) < 4)) && p.v > 1) { expect(red[i], `${p.phase} ${p.way} at ${h.x},${h.z}`).toBe(false); open++; }
          // whoever has to wait at the line sees red, unless the lamps are off for somebody else
          const stop = p.route!.stops[p.nextStop]; if (d < 30 && stop && p.v < 0.05 && p.waited > 3 && Math.hypot(p.route!.track.px(stop.s) - h.x, p.route!.track.pz(stop.s) - h.z) < 30 && red[i]) held++;
        });
      }
    }
    expect(open).toBeGreaterThan(20); expect(held).toBeGreaterThan(5);
  }
}, 300000);

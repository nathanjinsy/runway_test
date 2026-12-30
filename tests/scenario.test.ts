import { describe, expect, test } from 'vitest';
import type { Plane } from '../src/sim/plane';
import { TRUCK } from '../src/sim/rescue';
import { ARRIVALS, CIRCUIT_HEIGHT, arrivalRoute, circuitRoute, type ArrivalWay, type Dir } from '../src/sim/routes';
import type { ScenarioKind, Step } from '../src/sim/scenario';
import { SPECS } from '../src/sim/specs';
import { STANDS } from '../src/sim/layout';
import { FLEET, RUSH_PLANES, Traffic } from '../src/sim/traffic';
import { news } from '../src/ui/info';
import { outline, pointSeg, run } from './watch';

/** One played scenario, as an observer would note it down. */
interface Note { kind: ScenarioKind; star: Plane | null; steps: Step[]; begun: number; ready: number; ended: number; tries: number; reason: string; top: number; lean: number; struck: { y: number; x: number; out: number } | null; landed: { x: number; v: number } | null; halt: number; rolled: number; trucksThere: number; stand: string; dir: Dir }

/** Plays the wanted scenarios one after the other in ordinary traffic. The referee of watch.ts checks every step meanwhile, and this adds the fire trucks. */
function play(seed: number, dir: Dir, kinds: readonly ScenarioKind[], hours: number) {
  const notes: Note[] = [], wrong: string[] = [], texts = new Set<string>(); let next = 200, now: Note | null = null, n = 0, nearest = Infinity;
  const r = run({ seed, dir, maxPlanes: 8, fleet: FLEET, windEvery: 1500 }, hours, (t: Traffic) => {
    if (!t.scenario && now) { now.ended = t.time; now = null; next = t.time + 100; }
    if (!t.scenario && t.time > next && notes.length < kinds.length && !t.turningTo) { const kind = kinds[notes.length]!; t.play(kind); notes.push(now = { kind, star: null, steps: ['soon'], begun: t.time, ready: NaN, ended: NaN, tries: 0, reason: '', top: 0, lean: 0, struck: null, landed: null, halt: NaN, rolled: NaN, trucksThere: NaN, stand: '', dir: t.dir }); }
    const c = t.scenario;
    if (c && now) {
      const p = now.star = c.star, last = now.steps[now.steps.length - 1];
      if (c.step !== last) {
        now.steps.push(c.step); if (last === 'soon') now.ready = t.time - now.begun;
        if (c.step === 'event') { now.tries++; now.reason = p!.reason; if (c.kind === 'bird-strike' && !now.struck) { const birds = t.flock!.list(t.time - 0.02), s = Math.sin(p!.heading), k = Math.cos(p!.heading), side = p!.failed * (p!.spec.small ? 7.6 : 10.2); now.struck = { y: p!.y, x: p!.x, out: Math.min(...birds.map((b) => Math.hypot(b.x - (p!.x + k * p!.spec.wheelbase * 0.5 - s * side), b.z - (p!.z + s * p!.spec.wheelbase * 0.5 + k * side)))) }; } }
        if (c.step === 'down') now.landed = { x: p!.x, v: p!.v }; if (c.step === 'stopped') now.halt = p!.noseWheel.x; if (c.step === 'end') { now.rolled = t.time; now.stand = p!.stand?.id ?? ''; }
      }
      if (p?.phase === 'circuit') { now.top = Math.max(now.top, p.y); now.lean = Math.max(now.lean, Math.abs(p.roll)); }
      if (t.rescue.state === 'there' && Number.isNaN(now.trucksThere)) now.trucksThere = t.time;
    }
    if (n++ % 15) return;
    if (n % 300 === 1) for (const s of news(t)) { expect(s).not.toMatch(/undefined|null|NaN/); texts.add(s.replace(/[A-Z0-9]{2}\d+/g, 'X').replace(/\d+/g, '#')); }
    // the trucks: clear of everything that moves, clear of each other, and on the runway only when nobody else is
    const { trucks } = t.rescue;
    if (t.rescue.state === 'home') return;
    trucks.forEach((q, i) => {
      const at = (f: number): [number, number] => [q.x + Math.cos(q.heading) * f, q.z + Math.sin(q.heading) * f];
      for (const f of [-TRUCK.back, 4, TRUCK.front]) {
        const [x, z] = at(f);
        for (const p of t.planes) { if (p.y > 9 || (p.v < 0.05 && p.phase !== 'stopped')) continue; const d = Math.min(...outline(p.x, p.z, p.heading, p.spec).map((g) => pointSeg(x, z, g))); nearest = Math.min(nearest, d); if (d < 7) wrong.push(`${t.time.toFixed(0)}: truck ${i} ${t.rescue.state} at ${x.toFixed(0)},${z.toFixed(0)} is ${d.toFixed(1)} m from ${p.flight} ${p.phase} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`); }
        for (const o of trucks) if (o !== q) { const d = pointSeg(x, z, [o.x - Math.cos(o.heading) * TRUCK.back, o.z - Math.sin(o.heading) * TRUCK.back, o.x + Math.cos(o.heading) * TRUCK.front, o.z + Math.sin(o.heading) * TRUCK.front]); if (d < 4.4) wrong.push(`${t.time.toFixed(0)}: trucks ${i} and ${trucks.indexOf(o)} are ${d.toFixed(1)} m apart, ${t.rescue.state} at ${x.toFixed(0)},${z.toFixed(0)}`); }
      }
      if (q.z > -70 && t.planes.some((p) => p !== now?.star && p.y < 30 && Math.abs(p.z) < 40 && Math.abs(p.x) < 1330)) wrong.push(`${t.time.toFixed(0)}: a truck is on the runway together with another aircraft`);
    });
  });
  return { r, notes, wrong: wrong.slice(0, 12), nearest, texts };
}

describe.each([1, -1] as const)('traffic %i', (dir) => {
  test('a landing that is broken off: once round the airport, and down at the second try', () => {
    const { r, notes } = play(dir === 1 ? 301 : 302, dir, ['go-around', 'go-around', 'go-around', 'go-around'], 1.4);
    expect(r.problems).toEqual([]); expect(r.closest).toBeGreaterThan(8);
    expect(notes.length).toBe(4);
    for (const n of notes) {
      const all = JSON.stringify({ ...n, star: n.star?.flight });
      expect(n.steps, all).toEqual(['soon', 'near', 'event', 'circuit', 'final', 'down', 'end']);
      expect(n.reason, all).toBe('the runway was not free'); expect(n.ready, all).toBeLessThan(480); expect(n.ended - n.begun - n.ready, all).toBeLessThan(660);
      expect(n.top, all).toBeGreaterThan(CIRCUIT_HEIGHT - 12); expect(n.top, all).toBeLessThan(CIRCUIT_HEIGHT + 25);
      expect((n.lean * 180) / Math.PI, all).toBeGreaterThan(17); expect((n.lean * 180) / Math.PI, all).toBeLessThan(33);
    }
  }, 300000);

  test('a bird strike: back with one engine, met by the fire trucks, and home to a gate', () => {
    const { r, notes, wrong, nearest, texts } = play(dir === 1 ? 311 : 312, dir, ['bird-strike', 'bird-strike', 'bird-strike'], 1.6);
    expect(r.problems).toEqual([]); expect(r.closest).toBeGreaterThan(8); expect(wrong).toEqual([]);
    expect(notes.length).toBe(3); expect(nearest).toBeGreaterThan(8);
    for (const n of notes) {
      const all = JSON.stringify({ ...n, star: n.star?.flight });
      expect(n.steps, all).toEqual(['soon', 'near', 'event', 'circuit', 'final', 'down', 'stopped', 'end']); expect(n.tries, all).toBe(1);
      // the geese are really there, at the engine that fails
      expect(n.struck!.y, all).toBeGreaterThan(68); expect(n.struck!.y, all).toBeLessThan(80); expect(n.struck!.out, all).toBeLessThan(3);
      expect(n.landed!.x * n.dir, all).toBeLessThan(n.dir === 1 ? 0 : -400); expect(Math.abs(n.halt - ARRIVALS[n.dir === 1 ? 'E1' : 'W1'].haltX!), all).toBeLessThan(3);
      expect(n.top, all).toBeGreaterThan(CIRCUIT_HEIGHT - 25); expect((n.lean * 180) / Math.PI, all).toBeGreaterThan(14); expect((n.lean * 180) / Math.PI, all).toBeLessThan(27);
      expect(n.trucksThere - n.begun, all).toBeLessThan(1500); expect(n.stand, all).not.toBe(''); expect(n.ready, all).toBeLessThan(700);
    }
    expect([...texts].some((s) => s.includes('Geese'))).toBe(true); expect([...texts].some((s) => s.includes('fire crew'))).toBe(true);
  }, 300000);

  test('the rush hour: queues at the runway, a full airport, and nobody gets stuck', () => {
    let queue = 0, most = 0, full = 0, checks = 0, pads = 0; const at = 300;
    // how long the longest queue gets is chance, so another rush hour or two may show it
    for (let seed = 323; seed < 326 && queue < 2; seed++) { const t = new Traffic({ seed, dir, maxPlanes: 8, fleet: FLEET }); t.advance(at); t.play('rush-hour'); for (let s = 0; s < 2700 && queue < 2; s++) { t.advance(1); queue = Math.max(queue, t.queue.length); } }
    const r = run({ seed: dir === 1 ? 321 : 322, dir, maxPlanes: 8, fleet: FLEET }, 1.2, (t) => {
      if (!t.scenario && t.time > at && t.time < at + 1) t.play('rush-hour');
      if (t.time > 3000 && t.scenario) t.endRush();
      if (!t.scenario || t.time < at + 240) return;
      checks++; queue = Math.max(queue, t.queue.length); most = Math.max(most, t.planes.length); if (t.planes.length >= 10) full++; if (t.planes.some((p) => p.pad)) pads++;
    });
    const all = `queue ${queue}, most ${most}, ten or more ${(full / checks).toFixed(2)}, circles ${(pads / checks).toFixed(2)}, ${JSON.stringify(r.counts)}, longest wait ${r.longestWait.toFixed(0)} ${r.longestWaitWhere}`;
    expect(r.problems, all).toEqual([]); expect(r.closest).toBeGreaterThan(8); expect(r.longestWait, all).toBeLessThan(600);
    expect(queue, all).toBeGreaterThan(1); expect(most, all).toBeLessThanOrEqual(RUSH_PLANES); expect(most, all).toBeGreaterThan(9);
    expect(full / checks, all).toBeGreaterThan(0.4); expect(pads, all).toBeGreaterThan(0);
  }, 300000);
});

test('a circuit begins at the aircraft, ends exactly on the approach, and turns away from the other runways', () => {
  for (const way of ['E1', 'W1', 'E3', 'W3'] as ArrivalWay[]) for (const spec of [SPECS.a321, SPECS.b763]) {
    const { dir, runway } = ARRIVALS[way], base = arrivalRoute(way, spec, STANDS[4]!, null), z0 = runway === 1 ? 0 : 431, r = circuitRoute(base, [dir * 1234.5, z0], dir * 4000, 1600), { track } = r, c = r.circuit!;
    expect([track.px(0), track.pz(0)]).toEqual([dir * 1234.5, z0]);
    for (let s = 1; s < track.length - 2; s++) { const d = Math.hypot(track.px(s) - track.px(s - 1), track.pz(s) - track.pz(s - 1)); if (Math.abs(d - 1) > 0.03) throw new Error(`${way}: a step of ${d.toFixed(3)} m at ${s} of ${track.length.toFixed(0)}`); }
    for (const back of [5000, 1000, 0]) { const s = r.aimS - back; expect(track.px(s)).toBeCloseTo(base.track.px(s - c.offset), 6); expect(track.pz(s)).toBeCloseTo(base.track.pz(s - c.offset), 6); }
    const zs = [...track.z.slice(0, Math.round(r.aimS))]; if (runway === 1) expect(Math.max(...zs)).toBeLessThan(5); else expect(Math.min(...zs)).toBeGreaterThan(z0 - 5);
    expect(Math.max(...[...track.x].map(Math.abs).slice(0, Math.round(r.aimS)))).toBeLessThan(9500); // before the hills
  }
});

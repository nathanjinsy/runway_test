import { expect, test } from 'vitest';
import index from '../public/assets/voice/index.json';
import { ALL_CALLSIGNS, callsign, group } from '../src/sim/callsigns';
import type { Plane } from '../src/sim/plane';
import { CALLS, runwayName, script } from '../src/sim/phrases';
import { Radio, type Topic } from '../src/sim/radio';
import { ALL_STANDS, ARRIVALS, DEPARTURES, type ArrivalWay, type DepartureWay, type Dir } from '../src/sim/routes';
import { FLEET, Traffic } from '../src/sim/traffic';

const recorded = index as unknown as Record<string, Record<string, [number, number, number]>>;

test('flight numbers are said as on the radio', () => {
  expect([1247, 642, 306, 82, 2093, 1412].map(group)).toEqual(['twelve forty-seven', 'six forty-two', 'three zero six', 'eighty-two', 'twenty ninety-three', 'fourteen twelve']);
  expect(callsign('delta', 42, true)).toEqual({ say: 'Delta forty-two heavy', show: 'Delta 42 heavy' });
  expect(new Set(ALL_CALLSIGNS.map((c) => `${c.livery} ${c.n}`)).size).toBe(ALL_CALLSIGNS.length);
});

test('every part of every sentence has a recording', () => {
  const all = script(ALL_STANDS, Object.keys(ARRIVALS) as ArrivalWay[], Object.keys(DEPARTURES) as DepartureWay[]);
  for (const [voice, says] of Object.entries(all)) for (const say of says) { const at = recorded[voice]?.[say]; expect(at, `${voice}: ${say}`).toBeDefined(); expect(at![2], `${voice}: ${say}`).toBeGreaterThan(0.15); expect(at![2], `${voice}: ${say}`).toBeLessThan(7.5); }
  for (const say of [...CALLS.heights.map((h) => h[1]), CALLS.retard]) expect(recorded.altimeter![say], say).toBeDefined();
  for (const say of [CALLS.eighty, CALLS.hundred, CALLS.v1, CALLS.rotate, CALLS.positive, CALLS.gear]) expect(recorded.mate![say], say).toBeDefined();
});

/** Listens to the radio for some hours, at the real length of every sentence, and checks each one against what happens. */
function listen(seed: number, dir: Dir, hours: number) {
  const t = new Traffic({ seed, dir, maxPlanes: 8, windEvery: 1500, fleet: FLEET }); t.advance(150);
  const r = new Radio(t), heard: Partial<Record<Topic, number>> = {}, cleared = { land: new Set<Plane>(), off: new Set<Plane>() }, count = { landings: 0, landingsCleared: 0, starts: 0, startsCleared: 0, talk: 0 };
  let busy = 0, quiet = 5; const begun = t.time, end = begun + hours * 3600;
  t.onEvent = (e) => {
    if (t.time < begun + 60) return;
    if (e.kind === 'touchdown') { count.landings++; if (cleared.land.has(e.plane!)) count.landingsCleared++; cleared.land.delete(e.plane!); }
    if (e.kind === 'lift-off') { count.starts++; if (cleared.off.has(e.plane!)) count.startsCleared++; cleared.off.delete(e.plane!); }
  };
  while (t.time < end) {
    for (let k = 0; k < 6; k++) t.step();
    r.listen();
    // nobody shares a name with somebody else
    if (Math.floor(t.time) % 20 === 0) expect(new Set(t.planes.filter((p) => p.phase !== 'gone').map((p) => p.flight)).size).toBe(t.planes.filter((p) => p.phase !== 'gone').length);
    if (busy > 0) { busy -= 0.1; quiet = 0; continue; }
    quiet += 0.1; if (quiet < 0.7) continue;
    const x = r.next(null, quiet); if (!x) continue;
    heard[x.topic] = (heard[x.topic] ?? 0) + 1;
    const p = x.plane, words = x.says.flatMap((s) => s.parts.map((q) => q.show)).join(' ');
    for (const s of x.says) { for (const q of s.parts) { const at = recorded[s.voice]?.[q.say]; expect(at, `${s.voice}: ${q.say}`).toBeDefined(); busy += at![2] + 0.05; } busy += 0.75; }
    count.talk += busy;
    if (p) expect(words, x.topic).toContain(p.flight.replace(/^(AA|UA|DL|FX|5X|WN|CX)/, ''));
    if (x.topic === 'land') { expect(t.clearedToLand(p!)).toBe(true); expect(words).toContain(`runway ${runwayName(p!.route!.runway, p!.dir)}, cleared to land`); cleared.land.add(p!); }
    if (x.topic === 'take-off') { expect(['line-up', 'take-off']).toContain(p!.phase); expect(words).toContain(`runway ${runwayName(p!.route!.runway, p!.dir)}, cleared for takeoff`); cleared.off.add(p!); }
    if (x.topic === 'exit' || x.topic === 'cross') expect(['rollout', 'taxi-in', 'taxi-out']).toContain(p!.phase);
    if (x.topic === 'go-around') { expect(p!.phase).toBe('go-around'); expect(cleared.land.has(p!) && !p!.reason.startsWith('too')).toBe(false); }
  }
  return { heard, ...count, share: count.talk / (hours * 3600) };
}
test.each([[3, 1], [8, -1], [21, 1], [34, -1]] as const)('three hours of radio, seed %i, direction %i: true, complete and never too much', (seed, dir) => {
  const r = listen(seed, dir, 3), n = `${JSON.stringify(r)}`;
  expect(r.landings, n).toBeGreaterThan(40); expect(r.starts, n).toBeGreaterThan(40);
  expect(r.landingsCleared / r.landings, n).toBeGreaterThan(0.97); expect(r.startsCleared / r.starts, n).toBeGreaterThan(0.97);
  expect(r.share, n).toBeLessThan(0.75);
  for (const topic of ['check-in', 'land', 'exit', 'cross', 'in', 'push', 'taxi', 'take-off', 'departure', 'wind'] as const) expect(r.heard[topic] ?? 0, `${topic} ${n}`).toBeGreaterThan(3);
}, 300000);

import { describe, expect, test } from 'vitest';
import { PAPIS, RUNWAYS, RUNWAY_WIDTH, STANDS, TAXIWAYS, TAXI_WIDTH, taxiPath } from '../src/sim/layout';
import { PAPI_ANGLES, PAPI_CHANGE, PAPI_HEIGHT, PAPI_OFFSETS, papiAngle, whiteLamps } from '../src/sim/papi';
import { Plane, type Gust } from '../src/sim/plane';
import { ARRIVALS, arrivalRoute, runwayOf, threshold, type ArrivalWay } from '../src/sim/routes';
import { SPECS, eyeHeight, type Spec } from '../src/sim/specs';
import { Traffic } from '../src/sim/traffic';

const rad = Math.PI / 180;

describe('the lights follow the ICAO standard', () => {
  test('colours: all red, three red, two and two, three white, all white', () => {
    const seen = [2.2, 2.6, 3.0, 3.4, 3.8].map((deg) => whiteLamps(PAPI_HEIGHT + 2000 * Math.tan(deg * rad), 2000));
    expect(seen).toEqual([0, 1, 2, 3, 4]);
    // the outer lamps turn white first: nearest the runway has the highest angle
    expect([...PAPI_ANGLES].sort((a, b) => b - a)).toEqual([...PAPI_ANGLES]);
    expect(PAPI_ANGLES.map((a) => Math.round(a * 60))).toEqual([215, 195, 165, 145]);
    expect(PAPI_CHANGE * 60).toBeLessThanOrEqual(3);
  });

  test('place: 15 m from the runway edge, 9 m apart, clear of every taxiway, one row on the left where there is room', () => {
    const lines = TAXIWAYS.map((t) => ({ half: (t.width ?? TAXI_WIDTH) / 2, points: taxiPath(t) }));
    for (const p of PAPIS) {
      const r = RUNWAYS[p.runway - 1]!, away = Math.sign(p.z - r.z), rows = PAPI_OFFSETS.map((o) => p.z + away * o);
      expect(Math.abs(Math.abs(rows[0]! - r.z) - RUNWAY_WIDTH / 2 - 15)).toBeLessThanOrEqual(1);
      for (let i = 1; i < 4; i++) expect(Math.abs(rows[i]! - rows[i - 1]!)).toBeCloseTo(9);
      for (const z of rows) for (const l of lines) for (const [lx, lz] of l.points) expect(Math.hypot(lx - p.x, lz - z), `runway ${p.runway} at ${p.x}`).toBeGreaterThan(l.half + 12);
    }
    for (const { dir, runway, haltX } of Object.values(ARRIVALS)) {
      // on the pilot's left: up on the map for traffic moving right, down for traffic moving left. Runway 1, for emergencies only, has its row on the right for one direction, because a taxiway is on the left
      expect(PAPIS.some((p) => p.runway === runway && p.faces === dir && (haltX !== undefined || Math.sign(p.z - runwayOf(runway).z) === -dir)), `runway ${runway}`).toBe(true);
    }
  });

  test('distance: the lowest "just right" still brings the wheels safely over the start of the runway', () => {
    for (const p of PAPIS) for (const spec of Object.values(SPECS)) {
      const distance = (p.x - threshold(runwayOf(p.runway), p.faces)) * p.faces, eyes = eyeHeight(spec);
      const wheels = PAPI_HEIGHT + distance * Math.tan(PAPI_ANGLES[2] * rad) - eyes;
      expect(wheels, `runway ${p.runway}, ${spec.id}`).toBeGreaterThan(eyes < 8 ? 5 : 6);
    }
  });
});

/** Flies one approach and notes what the pilot sees. */
function fly(way: ArrivalWay, spec: Spec, off: number, gusts: Gust[]) {
  const r = arrivalRoute(way, spec, STANDS[3]!, null), p = new Plane(1, spec, 'test'), log: { d: number; whites: number }[] = [];
  p.startApproach(r, 9000, off, gusts);
  for (let n = 0; n < 60 * 300 && (p.phase === 'approach' || p.phase === 'flare'); n++) {
    p.step(1 / 60);
    const d = r.papiS - (p.s - spec.wheelbase) - spec.eye[0];
    if (p.whites !== null) {
      log.push({ d, whites: p.whites });
      // the reading is one step old, which only matters at the very moment a lamp changes
      const eyes = p.y + eyeHeight(spec, p.pitch), angle = papiAngle(eyes, d);
      if (PAPI_ANGLES.every((a) => Math.abs(a - angle) > 0.01)) expect(p.whites).toBe(whiteLamps(eyes, d));
    }
  }
  return { p, log, touchdown: (p.touchdownX - PAPIS.find((l) => l.runway === ARRIVALS[way].runway && l.faces === ARRIVALS[way].dir)!.x) * ARRIVALS[way].dir };
}

describe('pilots fly by the lights', () => {
  const gusty = (push: number): Gust[] => [{ at: 6000, push, seconds: 7 }, { at: 2900, push: -push, seconds: 7 }];
  const cases: [string, number, Gust[]][] = [['high', 0.7, []], ['low', -0.7, []], ['high with gusts', 0.45, gusty(2.8)], ['low with gusts', -0.45, gusty(-2.8)], ['on the path with gusts', 0, gusty(2.8)]];
  test.each(cases)('arriving %s, they get to two and two and touch down beside the lights', (_, off, gusts) => {
    for (const way of Object.keys(ARRIVALS) as ArrivalWay[]) for (const spec of Object.values(SPECS)) {
      const { p, log, touchdown } = fly(way, spec, off, gusts), name = `${way} ${spec.id}`;
      expect(p.phase, name).toBe('rollout');
      if (off > 0.5) expect(log[0]!.whites, name).toBe(4);
      if (off < -0.5) expect(log[0]!.whites, name).toBe(0);
      // the colours really change on the way down, and end up right
      if (off) expect(new Set(log.map((l) => l.whites)).size, name).toBeGreaterThan(1);
      expect(log.filter((l) => l.d < 4500).every((l) => l.whites > 0 && l.whites < 4), name).toBe(true);
      const last = log.filter((l) => l.d < 1900 && l.d > 1150);
      expect(last.filter((l) => l.whites === 2).length / last.length, name).toBeGreaterThan(0.6);
      expect(Math.abs(touchdown), name).toBeLessThan(170);
    }
  }, 300000);

  test('the viewer can push an aircraft off the path; far out the pilot recovers, close in it goes round', () => {
    const t = new Traffic({ seed: 9, dir: 1, maxPlanes: 8 }), reasons: string[] = [];
    t.onEvent = (e) => { if (e.kind === 'go-around') reasons.push(e.plane!.reason); };
    const next = () => { for (let n = 0; n < 4000; n++) { t.advance(1); const p = t.planes.find((q) => q.phase === 'approach' && q.eta > 100); if (p) return p; } throw new Error('no approach'); };
    const far = next();
    t.advance(20);
    far.nudge = 1;
    while (far.whites !== 4) t.advance(0.5);
    far.nudge = 0;
    t.advance(45);
    expect(far.whites).toBe(2);
    while (far.phase === 'approach' || far.phase === 'flare') t.advance(1);
    expect(far.phase).toBe('rollout');
    expect(reasons).toEqual([]);
    for (const [push, reason] of [[1, 'too high to land'], [-1, 'too low to land']] as const) {
      const near = next();
      while (near.eta > 24) t.advance(0.25);
      near.nudge = push;
      while (near.phase === 'approach') t.advance(0.25);
      expect(near.phase).toBe('go-around');
      expect(reasons.pop()).toBe(reason);
      // once round the airport, and down at the second try, because nobody pushes any more
      let s = 0; for (; near.phase !== 'rollout' && s < 600; s++) t.advance(1);
      expect(near.phase).toBe('rollout'); expect(s).toBeGreaterThan(200); expect(near.returning).toBe(false);
    }
  });
});

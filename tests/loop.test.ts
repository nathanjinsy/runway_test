import { expect, test } from 'vitest';
import type { Plane } from '../src/sim/plane';
import { FLEET, Traffic } from '../src/sim/traffic';

/** The nose wheel is on the loop beside the left end of runway 2 (09C). */
const onLoop = (p: Plane) => { const n = p.noseWheel; return p.y < 1 && n.x < -740 && n.z > 130 && n.z < 375; };

// the airport as the viewer gets it, from the moment the page opens
test.each([1, -1] as const)('direction %i: the loop beside runway 09C is used, soon and again and again', (dir) => {
  let uses = 0;
  for (const seed of [201, 202, 203, 204]) {
    const t = new Traffic({ seed, dir, maxPlanes: 8, windEvery: 1500, fleet: FLEET }), at: number[] = [], seen = new Set<string>(); t.advance(150);
    for (let s = 0; s < 1500; s++) { t.advance(1); for (const p of t.planes) if (onLoop(p) && !seen.has(`${p.id} ${p.way}`)) { seen.add(`${p.id} ${p.way}`); at.push(s / 60); } }
    expect(at[0], `seed ${seed}: minutes until the first`).toBeLessThan(10); uses += at.length;
  }
  expect(uses, 'in four visits of 25 minutes').toBeGreaterThan(5);
}, 300000);

test('a take-off from 09C rolls back along the runway, waits on the loop when somebody lands, and starts at the very end', () => {
  const t = new Traffic({ seed: 7, dir: 1, maxPlanes: 8, fleet: FLEET }), starts = new Map<number, { back: boolean; loop: boolean; from: number }>(), types = new Set<string>(); let waited = 0;
  for (let s = 0; s < 2 * 3600; s++) {
    t.advance(1);
    for (const p of t.planes) {
      if (p.way !== 'E2-off') continue;
      const m = starts.get(p.id) ?? starts.set(p.id, { back: false, loop: false, from: NaN }).get(p.id)!;
      if (p.phase === 'taxi-out' && Math.abs(p.z - 431) < 2 && Math.cos(p.heading) < -0.99) m.back = true;
      if (onLoop(p)) { expect(m.back).toBe(true); m.loop = true; if (p.v < 0.05 && t.planes.some((q) => (q.phase === 'flare' || q.phase === 'rollout') && q.way === 'E2')) waited++; }
      if (p.phase === 'line-up') { types.add(p.spec.id); m.from = p.x; }
      if (p.phase === 'climb') { expect(m.loop).toBe(true); expect(m.from).toBeLessThan(-1100); expect(p.liftoffX).toBeLessThan(700); }
    }
  }
  expect(starts.size).toBeGreaterThan(5); expect(types.size).toBeGreaterThan(1); expect(waited, 'seconds with one aircraft on the loop while another lands').toBeGreaterThan(10);
}, 300000);

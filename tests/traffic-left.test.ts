import { expect, test } from 'vitest';
import { expectSafe } from './rules';
import { run } from './watch';

const ways = new Set<string>(), stands = new Set<string>();

test.each([[31, 8], [32, 8], [33, 14]])('three hours of traffic from right to left, seed %i, %i aircraft', (seed, maxPlanes) => {
  const r = run({ seed, dir: -1, maxPlanes }, 3);
  expectSafe(r);
  expect(r.blocked).toEqual([]);
  expect(r.counts['go-around'] ?? 0).toBe(0);
  for (const w of Object.keys(r.ways)) ways.add(w);
  expect(r.ways['W2-loop'] ?? 0, 'landings that turn round on the loop').toBeGreaterThan(8);
  for (const q of Object.keys(r.stands)) stands.add(q);
  // each run on its own has to use every gate and both cargo stands
  for (const q of ['1', '2', '3', '4', '5', 'C1', 'C2']) expect(Object.keys(r.stands)).toContain(q);
}, 300000);

test('the three runs together use every route, every stand and both hangars', () => {
  expect([...ways].sort()).toEqual(['W1-off', 'W1p-off', 'W2', 'W2-loop', 'W3', 'W3-off']);
  expect([...stands].sort()).toEqual(['1', '2', '3', '4', '5', 'C1', 'C2', 'H1', 'H2']);
});

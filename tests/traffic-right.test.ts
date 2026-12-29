import { expect, test } from 'vitest';
import { expectSafe } from './rules';
import { run } from './watch';

const ways = new Set<string>(), stands = new Set<string>();

test.each([[21, 8], [22, 8], [23, 14]])('three hours of traffic from left to right, seed %i, %i aircraft', (seed, maxPlanes) => {
  const r = run({ seed, dir: 1, maxPlanes }, 3);
  expectSafe(r);
  expect(r.blocked).toEqual([]);
  expect(r.counts['go-around'] ?? 0).toBe(0);
  for (const w of Object.keys(r.ways)) ways.add(w);
  expect(r.ways['E2-off'] ?? 0, 'take-offs by way of the loop').toBeGreaterThan(8);
  for (const q of Object.keys(r.stands)) stands.add(q);
  // each run on its own has to use every gate and both cargo stands
  for (const q of ['1', '2', '3', '4', '5', 'C1', 'C2']) expect(Object.keys(r.stands)).toContain(q);
}, 300000);

test('the three runs together use every route, every stand and both hangars', () => {
  expect([...ways].sort()).toEqual(['E1-off', 'E1a-off', 'E1b-off', 'E2', 'E2-off', 'E3', 'E3-off']);
  expect([...stands].sort()).toEqual(['1', '2', '3', '4', '5', 'C1', 'C2', 'H1', 'H2']);
});

import { expect, test } from 'vitest';
import { expectSafe } from './rules';
import { run } from './watch';

test.each([[41, 1], [42, -1]] as const)('three busy hours with large and small aircraft, seed %i, direction %i', (seed, dir) => {
  const r = run({ seed, dir, maxPlanes: 14, fleet: ['a321', 'b763', 'b738', 'b763f'] }, 3);
  expectSafe(r);
  expect(r.blocked).toEqual([]);
}, 300000);

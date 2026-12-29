import { expect, test } from 'vitest';
import { run } from './watch';

test.each([[71, 1], [72, -1]] as const)('three busy hours with many 787s, seed %i, direction %i', (seed, dir) => {
  let both = 0;
  const flown = new Set<number>();
  const r = run({ seed, dir, maxPlanes: 12, fleet: ['b788', 'b788', 'b788', 'a321', 'b738', 'b763f'] }, 3, (t) => {
    const wide = t.planes.filter((p) => p.spec.wide && p.y < 45 && p.phase !== 'climb');
    for (const p of wide) flown.add(p.id);
    // its wings reach over the turning circles, so nobody may be on one meanwhile; and it never goes to a hangar
    if (wide.length && t.planes.some((p) => p.pad)) both++;
    if (wide.some((p) => p.stand?.kind === 'hangar')) both++;
  });
  expect(r.problems).toEqual([]);
  expect(r.closest).toBeGreaterThan(8);
  expect(r.blocked).toEqual([]);
  expect(r.longestWait, r.longestWaitWhere).toBeLessThan(600);
  expect(both).toBe(0);
  expect(flown.size).toBeGreaterThan(5);
}, 300000);

import { expect, test } from 'vitest';
import { run } from './watch';

test.each([[71, 1], [72, -1]] as const)('three busy hours with many 777s and 787s, seed %i, direction %i', (seed, dir) => {
  let hangar = 0, most = 0, circles = 0;
  const flown = new Set<number>();
  const r = run({ seed, dir, maxPlanes: 12, fleet: ['a321', 'b77w', 'b77w', 'b788', 'b77w', 'b738', 'b763f'] }, 3, (t) => {
    const wide = t.planes.filter((p) => p.spec.wide && p.y < 45 && p.phase !== 'climb');
    for (const p of wide) flown.add(p.id);
    most = Math.max(most, wide.length); if (t.planes.some((p) => p.phase === 'circling')) circles++;
    if (wide.some((p) => p.stand?.kind === 'hangar')) hangar++;
  });
  expect(r.problems).toEqual([]);
  expect(r.closest).toBeGreaterThan(8);
  expect(r.blocked).toEqual([]);
  expect(r.longestWait, r.longestWaitWhere).toBeLessThan(600);
  expect(hangar, 'they are too large for the hangars').toBe(0);
  expect(flown.size).toBeGreaterThan(10);
  // several of them at once, and the circles are still used
  expect(most).toBeGreaterThan(2); expect(circles).toBeGreaterThan(0);
}, 300000);

import { expect } from 'vitest';
import type { Report } from './watch';

/** What every simulation has to satisfy, whatever the wind and the number of aircraft. */
export function expectSafe(r: Report) {
  expect(r.problems).toEqual([]);
  expect(r.closest).toBeGreaterThan(8);
  expect(r.longestWait, r.longestWaitWhere).toBeLessThan(600);
  // everybody finishes: only the few aircraft still under way at the end may be missing
  const c = r.counts;
  expect(c.spawn! - ((c['go-around'] ?? 0) - (c.circuit ?? 0)) - r.arrivalTimes.length).toBeLessThan(8);
  expect(c.pushback! - (c['lift-off'] ?? 0)).toBeLessThan(8);
  expect(c.circle ?? 0, 'aircraft waiting on a turning circle').toBeGreaterThan(0);
  expect(Math.max(...r.arrivalTimes)).toBeLessThan(1500);
  expect(Math.max(...r.departureTimes)).toBeLessThan(1500);
}

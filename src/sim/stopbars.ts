/**
 * Stop bars: the row of red lamps across a taxiway at every hold line. They stay red until an aircraft has been cleared
 * over the line, go out while it passes, and come on again behind it.
 */
import { HOLDS } from './layout';
import type { Plane } from './plane';
import { tailLength } from './specs';

/** Metres before the line at which the lamps go out for a cleared aircraft. */
const AHEAD = 110;
const ROLLING = new Set<Plane['phase']>(['rollout', 'taxi-in', 'taxi-out', 'line-up', 'take-off', 'circling']);

/** For every hold line whether its lamps are red now. */
export function stopBars(planes: readonly Plane[]): boolean[] {
  const red = HOLDS.map(() => true);
  for (const p of planes) {
    if (!p.route || !ROLLING.has(p.phase)) continue;
    const { track, stops } = p.route, limit = p.nextStop < stops.length ? stops[p.nextStop]!.s : Infinity;
    const to = Math.min(p.s + AHEAD, limit, track.length), from = Math.max(0, p.s - tailLength(p.spec));
    for (let s = from; s <= to; s += 6) {
      const x = track.px(s), z = track.pz(s);
      HOLDS.forEach((h, i) => { if (red[i] && Math.abs(h.x - x) < (h.half ?? 8) && Math.abs(h.z - z) < 8) red[i] = false; });
    }
  }
  return red;
}

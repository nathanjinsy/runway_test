/** A flock of Canada geese that crosses the path of an aircraft just after take-off. Where each bird is depends only on the time. */
import type { Dir } from './routes';

export interface Goose { x: number; y: number; z: number; heading: number; /** Up and down of the wings, in radians. */ flap: number; /** Turned over while it dives away. */ roll: number }
const COUNT = 15, SPEED = 16;
/** Seconds before and after the meeting during which there is something to see. */
const BEFORE = 45, AFTER = 26;

export class Flock {
  private readonly heading: number;
  private readonly birds: { back: number; side: number; up: number; beat: number; phase: number; away: readonly [number, number, number]; hit: boolean }[] = [];
  /** `at` is the place of the engine that will be hit, at the time `when`. */
  constructor(private readonly at: { x: number; y: number; z: number }, readonly when: number, dir: Dir, random: () => number) {
    // from the grass beside the runway across to the other side, a little towards the aircraft
    const from = random() < 0.5 ? 1 : -1;
    this.heading = Math.atan2(from, -dir * 0.45);
    for (let i = 0; i < COUNT; i++) {
      // two lines behind the one that leads; the seventh and eighth meet the engine
      const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1, hit = i === 7 || i === 8;
      const a = this.heading + (random() - 0.5) * 2.6;
      this.birds.push({ back: (row - 4) * 2.9 + (random() - 0.5) * 0.7, side: side * (row * 1.9 + (random() - 0.5) * 0.5) - (side > 0 ? 7.6 : -7.6) * (hit ? 1 : 0), up: hit ? 0 : (random() - 0.5) * 2.4, beat: 4.1 + random() * 0.5, phase: random() * 6.3, away: [Math.cos(a) * (7 + 8 * random()), -4 + 9 * random(), Math.sin(a) * (7 + 8 * random())], hit });
    }
  }
  /** The flock can be seen now. */
  about(time: number) { return time > this.when - BEFORE && time < this.when + AFTER; }
  list(time: number): Goose[] {
    const t = time - this.when, c = Math.cos(this.heading), s = Math.sin(this.heading), out: Goose[] = [];
    if (!this.about(time)) return out;
    for (const b of this.birds) {
      if (b.hit && t >= 0) continue;
      const on = SPEED * t - b.back, x = this.at.x + c * on - s * b.side, z = this.at.z + s * on + c * b.side, y = this.at.y + b.up + 0.5 * Math.sin(time * 0.7 + b.phase);
      // everybody saves themselves
      const k = Math.max(0, t) ** 1.25, vx = c * SPEED + b.away[0] * Math.min(1, Math.max(0, t)), vz = s * SPEED + b.away[2] * Math.min(1, Math.max(0, t)), fright = Math.max(0, 1 - Math.abs(t - 1.4) / 1.8);
      out.push({ x: x + b.away[0] * k, y: y + b.away[1] * Math.min(k, 6), z: z + b.away[2] * k, heading: Math.atan2(vz, vx), flap: Math.sin((time * b.beat * (1 + 0.5 * fright) + b.phase) * Math.PI * 2 * 0.62) * (0.55 + 0.25 * fright), roll: fright * Math.sign(b.away[0] + 0.01) * 0.6 });
    }
    return out;
  }
}

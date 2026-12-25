/**
 * The automatic director: watches the traffic and decides which aircraft to show, from where, and for how long.
 * It knows nothing about drawing, so it can be tested over hours of traffic.
 */
import type { Plane } from '../sim/plane';
import type { Traffic } from '../sim/traffic';

/** Places a camera can be. `air` shows the whole airport. */
export type Kind = 'air' | 'tower' | 'runway' | 'gate' | 'follow' | 'pilot' | 'wing';
export interface Cut { kind: Kind; plane: Plane | null; /** Which of several angles. */ angle: number }
interface Idea extends Cut { /** How much it is worth showing now, 0 to 100. */ worth: number; /** Seconds it stays at most. */ most: number; /** Still worth watching? */ on: () => boolean }

/** Nothing is shown for less than this, unless something important is about to happen elsewhere. */
export const LEAST = 6;
/** An idea worth at least this much may interrupt. */
const URGENT = 90;

const onGround = (p: Plane) => p.phase === 'taxi-in' || p.phase === 'taxi-out';
/** Metres the aircraft still has to roll to its stand. */
export const leftToStand = (p: Plane) => (p.route && p.stand && (p.phase === 'taxi-in' || p.phase === 'tow-in') ? p.route.endS - p.s : Infinity);

export class Director {
  now: Cut = { kind: 'air', plane: null, angle: 0 };
  /** Seconds the present picture has been on. */
  time = 0;
  /** How fast time runs; at higher speed there is less real time to show things. */
  rate = 1;
  private most = 9;
  private on: () => boolean = () => true;
  private readonly recent: Cut[] = [];
  private sinceAir = 0;
  private count = 0;

  constructor(private readonly sim: Traffic, private readonly random: () => number = Math.random) {}

  /** `dt` in real seconds. Returns a new picture when it is time for one. */
  update(dt: number): Cut | null {
    this.time += dt; this.sinceAir = this.now.kind === 'air' ? 0 : this.sinceAir + dt;
    const gone = this.now.plane?.phase === 'gone' || (this.now.plane && !this.sim.planes.includes(this.now.plane)), done = gone || !this.on() || this.time > this.most;
    if (!done && this.time < 2.5) return null;
    const best = this.best();
    if (!best) return null;
    const same = best.plane === this.now.plane && best.kind === this.now.kind;
    if (!(done && (this.time >= LEAST || gone)) && !(best.worth >= URGENT && !same && this.time > 2.5)) return null;
    if (same && !gone) { if (this.time < this.most + 10) return null; }
    return this.show(best);
  }
  /** Leaves the present picture as soon as possible. */
  skip(): Cut | null { const b = this.best(); return b ? this.show(b) : null; }

  private show(i: Idea): Cut {
    this.recent.unshift(this.now); this.recent.length = Math.min(this.recent.length, 5);
    this.now = { kind: i.kind, plane: i.plane, angle: i.angle }; this.time = 0; this.most = i.most; this.on = i.on; this.count++;
    return this.now;
  }

  private best(): Idea | undefined {
    const list = this.ideas();
    for (const i of list) {
      // variety: not the same place twice in a row, and rather a new aircraft now and then
      if (i.worth >= URGENT) continue;
      if (i.kind === this.now.kind) i.worth -= 22;
      const again = this.recent.findIndex((r) => r.kind === i.kind); if (again >= 0) i.worth -= 9 - again * 2;
      if (i.plane && this.recent.filter((r) => r.plane === i.plane).length + (this.now.plane === i.plane ? 1 : 0) >= 3) i.worth -= 14;
      i.worth += this.random() * 8;
    }
    return list.sort((a, b) => b.worth - a.worth)[0];
  }

  private ideas(): Idea[] {
    const out: Idea[] = [], side = this.count % 2, soon = 9 * Math.max(1, this.rate);
    const add = (kind: Kind, plane: Plane | null, worth: number, most: number, on: () => boolean, angle = side) => out.push({ kind, plane, worth, most, on, angle });
    add('air', null, 14 + Math.min(44, this.sinceAir * 0.45), 9, () => true);
    for (const p of this.sim.planes) {
      const windows = p.spec.stand === 'passenger';
      if (p.phase === 'approach') {
        const eta = p.eta;
        if (eta < soon) add('runway', p, 100, 19, () => p.phase === 'approach' || p.phase === 'flare' || (p.phase === 'rollout' && p.v > 38 && p.phaseTime < 9));
        else if (eta > soon + 7 && eta < soon + 66) { const on = () => p.phase === 'approach' && p.eta > 9 * Math.max(1, this.rate); add('pilot', p, 56, 15, on); if (windows) add('wing', p, 40, 9, on); add('follow', p, 44, 9, on, 2 + side); }
      } else if (p.phase === 'flare' || (p.phase === 'rollout' && p.phaseTime < 3)) add('runway', p, 92, 14, () => p.v > 38);
      else if (p.phase === 'rollout') { if (windows && p.v > 45) add('wing', p, 70, 9, () => p.phase === 'rollout'); add('follow', p, 40, 10, () => true); }
      else if (p.phase === 'line-up') { add('follow', p, 50, 14, () => p.phase === 'line-up' || p.v < 20); add('pilot', p, 54, 16, () => p.phase === 'line-up' || p.v < 30); }
      else if (p.phase === 'take-off') {
        if (p.v > p.spec.rotate * 0.56) add('runway', p, 98, 20, () => p.phase === 'take-off' || (p.phase === 'climb' && p.y < 260));
        else { add('follow', p, 62, 16, () => p.v < p.spec.rotate * 0.6, 2 + side); add('pilot', p, 60, 16, () => p.v < p.spec.rotate * 0.6); }
      } else if (p.phase === 'climb' && p.y < 700) { if (windows) add('wing', p, 60, 13, () => p.y < 1100); add('follow', p, 46, 10, () => p.y < 1100); add('tower', p, 44, 9, () => p.y < 900); }
      else if (p.phase === 'tow-in') add('gate', p, 58, 18, () => p.phase === 'tow-in' || p.phase === 'parked');
      else if (p.phase === 'pushback') add('gate', p, 60, 17, () => p.phase === 'pushback' || p.phase === 'start-up');
      else if (p.phase === 'parked') { const crew = this.sim.crews.find((c) => c.stand === p.stand), busy = crew?.state === 'work'; if (p.stand?.kind !== 'hangar') add('gate', p, busy ? (p.phaseTime < 34 ? 52 : 30) : 16, 12, () => p.phase === 'parked', busy && p.phaseTime > 20 ? 1 : 0); }
      else if (onGround(p) && p.v > 2) {
        const left = leftToStand(p);
        if (left < 170) add('gate', p, 72, 22, () => p.phase === 'taxi-in' || (p.phase === 'parked' && p.phaseTime < 9), 0);
        else { add('follow', p, 27, 12, () => p.v > 0.5, side + (this.count % 4 > 1 ? 2 : 0)); add('tower', p, 23, 10, () => p.v > 0.5); if (windows) add('wing', p, 15, 8, () => p.v > 0.5); }
      } else if (p.phase === 'circling') add('follow', p, 20, 9, () => true);
    }
    return out;
  }
}

/** The aircraft that uses a runway next, or is on one now. */
export function nextOnRunway(sim: Traffic): Plane | null {
  const score = (p: Plane): number => {
    switch (p.phase) {
      case 'flare': return 0; case 'rollout': return p.v > 35 ? 1 : 900;
      case 'take-off': return 2; case 'climb': return p.y < 200 ? 3 : 1000;
      case 'approach': return 5 + p.eta; case 'line-up': return 8;
      case 'taxi-out': return 60 + (p.route ? (p.route.lineupS - p.s) / 9 : 200);
      default: return 1000;
    }
  };
  const list = sim.planes.filter((p) => score(p) < 1000).sort((a, b) => score(a) - score(b));
  return list[0] ?? null;
}
/** The aircraft with the most going on at a gate, stand or hangar. */
export function nextAtGate(sim: Traffic): Plane | null {
  const score = (p: Plane): number => {
    if (leftToStand(p) < 260) return 0;
    if (p.phase === 'pushback' || p.phase === 'tow-in') return 1;
    if (p.phase !== 'parked' || p.stand?.kind === 'hangar') return 1000;
    const crew = sim.crews.find((c) => c.stand === p.stand);
    return crew?.state === 'work' ? 2 + p.phaseTime / 100 : 6;
  };
  const list = sim.planes.filter((p) => score(p) < 1000).sort((a, b) => score(a) - score(b));
  return list[0] ?? null;
}

/**
 * Special events that the viewer can call: a landing that has to be broken off, a bird strike, and the rush hour. A scenario only
 * sets the stage and watches; what the aircraft, the tower and the fire trucks do then follows the ordinary rules of the airport.
 */
import { Flock } from './birds';
import type { Plane } from './plane';
import { DEPARTURES, type DepartureWay } from './routes';
import { RUSH_PLANES, type Traffic } from './traffic';

export type ScenarioKind = 'go-around' | 'bird-strike' | 'rush-hour';
/**
 * `soon`: the stage is being set. `near`: it is about to happen, which is where the viewer comes in. `event`: it has just happened.
 * `circuit` and `final`: on the way back. `down`: rolling out. `stopped`: on the runway, with the fire crew. `end`: the last steps.
 */
export type Step = 'soon' | 'near' | 'event' | 'circuit' | 'final' | 'down' | 'stopped' | 'end';

/** Seconds after the strike at which the air in the damaged engine flows backwards for a moment, with a bang and a flame. */
export const BANGS = [0, 0.38, 0.85, 1.5, 2.5] as const;
/** The second landing follows this many seconds behind the first; about three minutes would be usual. */
const TOO_CLOSE = 42;
/** Height of the strike in metres, and the seconds until the pilots have the aircraft in hand and call the tower. */
const STRIKE_HEIGHT = 72, CALL_AFTER = 7;

export class Scenario {
  step: Step = 'soon';
  /** When this step began, in seconds of the simulation. */
  since: number;
  /** The aircraft it is all about, and the landing ahead of it. */
  star: Plane | null = null; other: Plane | null = null;
  over = false;
  /** When the engine failed. */
  struck = Infinity;
  private side: -1 | 1 = 1;
  constructor(readonly kind: ScenarioKind, private readonly sim: Traffic) { this.since = sim.time; }

  private go(s: Step) { this.step = s; this.since = this.sim.time; }
  /** Seconds in this step. */
  get time() { return this.sim.time - this.since; }
  /** The stage is set: time to look. */
  get ready() { return this.step !== 'soon'; }
  /** Pilots and tower talk about it from now on. */
  get called() { return this.sim.time > this.struck + CALL_AFTER; }

  /** The next moment that is worth waiting for, if there is a long quiet time before it. */
  ahead(): (() => boolean) | null {
    const p = this.star, on = () => this.sim.scenario !== this || this.over;
    if (!p || this.kind === 'rush-hour') return null;
    if (this.step === 'circuit' || (this.step === 'event' && (this.kind === 'go-around' ? p.phase === 'circuit' : this.sim.time > this.struck + 45))) return () => on() || (this.step === 'final' && p.eta < 46);
    if (this.step === 'end' && this.kind === 'bird-strike' && p.phase === 'taxi-in' && p.route) return () => on() || p.phase === 'parked' || p.route!.endS - p.s < 190;
    return null;
  }

  /** Four times a second. */
  tick() {
    const { star } = this;
    if (star && (star.phase === 'gone' || !this.sim.planes.includes(star))) { this.over = true; return; }
    if (this.kind === 'rush-hour') this.rush(); else if (this.kind === 'go-around') this.goAround(); else this.birds();
  }

  private rush() {
    if (this.step !== 'soon') return;
    // really full: nearly everybody who fits is here, most of them on the move, and somebody has to wait
    const { planes, queue } = this.sim, moving = planes.filter((p) => p.phase !== 'parked' && p.phase !== 'gone').length;
    if ((planes.length >= RUSH_PLANES - (this.time > 300 ? 2 : 1) && moving >= 7 && queue.length >= 1) || this.time > 600) this.go('near');
  }

  private goAround() {
    const { sim, star, other } = this;
    if (this.step === 'soon') {
      if (sim.turningTo) return;
      // somebody lands first, and stays on the runway for long enough: most of them roll to its end
      if (!other || other.phase !== 'approach') { this.other = star ? other : sim.planes.find((p) => p.phase === 'approach' && p.way !== 'W2' && !p.returning && p.eta > 78) ?? null; if (!this.other && !star) sim.bring(); }
      else if (!star && other.eta <= sim.spawnEta(other) - TOO_CLOSE) this.star = sim.behind(other);
      if (star && star.eta < 50) this.go('near');
    } else if (this.step === 'near') {
      if (star!.phase === 'go-around') this.go('event'); else if (star!.phase === 'rollout') this.over = true;
    } else this.comesBack(star!);
  }
  /** From the circuit to the gate; the same for both. */
  private comesBack(p: Plane) {
    if (this.step === 'event' && p.phase === 'circuit') this.go('circuit');
    else if (this.step === 'circuit' && p.phase === 'approach') this.go('final');
    else if (this.step === 'final' && (p.phase === 'go-around' || p.phase === 'circuit')) this.go('event');
    else if (this.step === 'final' && p.phase === 'rollout') this.go('down');
    else if (this.step === 'down' && this.kind === 'go-around' && p.phase === 'taxi-in') this.go('end');
    else if (this.step === 'end' && this.kind === 'go-around' && this.time > 6) this.over = true;
  }

  private birds() {
    const { sim } = this;
    if (this.step === 'soon') {
      if (sim.turningTo) return;
      // whoever is on the runway first is the one
      const p = this.star = sim.planes.find((q) => q.phase === 'line-up' && q.phaseTime < 1 && sim.canPlay(q)) ?? this.star ?? sim.volunteer();
      if (p && p.phase === 'line-up' && p.route!.lineupS - p.s < 70) this.go('near');
      // it may have been sent to a hangar, or the wind may have turned
      if (p && p.phase !== 'parked' && p.phase !== 'pushback' && p.phase !== 'start-up' && !(p.way! in DEPARTURES && DEPARTURES[p.way as DepartureWay].runway === 1)) this.star = null;
      return;
    }
    const p = this.star!;
    if (this.step === 'near') {
      if (p.phase === 'take-off' && !sim.flock) {
        // where and when will the geese meet the engine? The take-off is worked out ahead
        this.side = sim.chance() < 0.5 ? -1 : 1;
        const f = sim.foresee(p, (q) => q.y >= STRIKE_HEIGHT), c = Math.cos(f.heading), s = Math.sin(f.heading), ahead = p.spec.wheelbase * 0.5, out = this.side * (p.spec.small ? 6.1 : 8.2) * 1.25;
        sim.flock = new Flock({ x: f.x + c * ahead - s * out, y: f.y + 3.4 + Math.sin(f.pitch) * ahead, z: f.z + s * ahead + c * out }, f.time, p.dir, () => sim.chance());
      }
      return;
    }
    if ((this.step === 'event' || this.step === 'circuit') && this.called && sim.rescue.state === 'home') sim.rescue.alarm(p);
    if (this.step === 'down' && p.phase === 'stopped') { this.go('stopped'); return; }
    if (this.step === 'stopped') { if (sim.rescue.finished) { p.inspected = true; p.waited = 0; p.enter('taxi-in'); this.go('end'); } return; }
    if (this.step === 'end') { if (p.phase === 'parked' && p.phaseTime > 12) this.over = true; return; }
    this.comesBack(p);
  }
  /** Every step of the simulation, because the strike has to happen at the very moment the geese are there. */
  watch() {
    const { sim } = this, p = this.star;
    if (this.kind !== 'bird-strike' || this.step !== 'near' || !p || !sim.flock || sim.time < sim.flock.when) return;
    this.struck = sim.time; sim.strike(p, this.side); this.go('event');
  }
}

/** One aircraft: how it moves on the ground and in the air. Knows nothing about other traffic. */
import { GLIDE, papiAngle, whiteLamps } from './papi';
import type { Track } from './path';
import { wrapAngle } from './path';
import { CIRCUIT_HEIGHT, HAND_OVER, standHeading, standPoint, type ArrivalWay, type DepartureWay, type Dir, type PadId, type Route } from './routes';
import type { Stand } from './layout';
import { eyeHeight, type LiveryId, type Spec } from './specs';

export type Phase =
  | 'approach' | 'flare' | 'rollout' | 'stopped' | 'taxi-in' | 'tow-in' | 'circling' | 'parked'
  | 'pushback' | 'start-up' | 'taxi-out' | 'line-up' | 'take-off' | 'climb' | 'go-around' | 'circuit' | 'gone';
export const AIRBORNE: ReadonlySet<Phase> = new Set(['approach', 'flare', 'climb', 'go-around', 'circuit']);

/** Everything the picture needs. Angles in radians, distances in metres, the rest from 0 to 1. */
export interface PlaneState {
  /** Ground position of the main wheels, and their height. */
  x: number; z: number; y: number;
  /** 0 = pointing right on the map, growing clockwise from above. */
  heading: number;
  pitch: number; roll: number;
  gear: number; flaps: number; spoilers: number; engine: number; steer: number; lights: number; landing: number;
  elevator: number; aileron: number; rudder: number;
  /** Reverse thrust, weight on the wings, and white flashes. */
  reverse: number; lift: number; strobe: number;
  /** How far the main wheel legs are pressed together (0.6 when standing), and whether the nose wheel is off the ground. */
  squat: number; noseUp: number;
}
const DEG = Math.PI / 180;
export const GLIDE_TAN = Math.tan(GLIDE * DEG);
const FLARE_HEIGHT = 9, SINK = 0.9, G = 9.81;
/** Above this height an aircraft that comes back flies its circuit. */
const LEVEL_OFF_FROM = 170;
/** Below this height of the eyes the pilot looks at the runway instead of the PAPI. */
const LIGHTS_UNTIL = 60;
/**
 * Flying with one engine. Its thrust sits beside the middle and swings the nose towards the dead one; the fin works against that like a
 * weathercock. From about the figures of a 737 just after take-off: 100 kN of thrust 4.8 m from the middle, 3.3 million kg m2 to turn, and
 * a fin that would stop the nose 13 degrees aside. All in radians and seconds: turning by thrust, by the fin, and what slows it down.
 */
const PULL = 0.148, FIN = 0.66, DAMPING = 0.9;
/** Rudder that holds against full thrust. It also pushes the whole aircraft sideways, so many m/s2; a lean of 2.6 degrees makes up for it. */
const HOLD = 0.6, SIDE_PUSH = 0.445;
/** Seconds until the pilots react to the failure, and until they have the aircraft in hand. */
const REACT = 1.1, IN_HAND = 2.1;
/** How much steeper than the present angle the pilot flies, in degrees, by number of white lamps seen. */
const CORRECTION = [-2, -1, 0, 1, 1.7] as const;

/** A push by the air: at this distance from the lights, so many m/s up or down for some seconds. */
export interface Gust { at: number; push: number; seconds: number }

const toward = (v: number, to: number, rate: number) => (v < to ? Math.min(to, v + rate) : Math.max(to, v - rate));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Plane implements PlaneState {
  x = 0; z = 0; y = 0; heading = 0; pitch = 0; roll = 0;
  gear = 1; flaps = 0; spoilers = 0; engine = 0; steer = 0; lights = 0.4; landing = 0; elevator = 0; aileron = 0; rudder = 0; squat = 0.6; reverse = 0; lift = 0; strobe = 0; noseUp = 0;
  phase: Phase = 'parked';
  /** Speed along the ground, acceleration, and speed upwards. */
  v = 0; a = 0; climbRate = 0;
  /** Nose wheel position along the route. */
  s = 0;
  route: Route | null = null;
  /** `move` is a trip between a gate and a hangar. */
  way: ArrivalWay | DepartureWay | 'move' | null = null;
  /** Where a trip between gate and hangar leads. */
  destination: Stand | null = null;
  /** A tug holds the nose wheel. */
  hooked = false;
  stand: Stand | null = null;
  pad: PadId | null = null;
  /** The stand an aircraft on a turning circle is waiting for, while another aircraft is still there. */
  waitingFor: Stand | null = null;
  dir: Dir = 1;
  /** Next stop that has not been cleared yet. */
  nextStop = 0;
  /** Seconds since the phase began, and since the aircraft last moved. */
  phaseTime = 0; waited = 0;
  /** Parked aircraft leave once this many seconds have passed. */
  turnaround = 0;
  touchdownX = NaN; liftoffX = NaN;
  /** On the approach: how many of the four PAPI lamps the pilot sees white, or null when they play no part. */
  whites: number | null = null;
  /** Set by the viewer to push the aircraft up (1) or down (-1); the pilot corrects once it is 0 again. */
  nudge = 0;
  gusts: Gust[] = [];
  /** Why a landing was given up. */
  reason = '';
  /** The engine that has failed: -1 = left, 1 = right, 0 = none. */
  failed: -1 | 0 | 1 = 0;
  /** Flies a circuit to land again, instead of leaving. */
  returning = false;
  /** The fire crew has looked at the aircraft, and it may leave the runway. */
  inspected = false;
  /** With one engine: how far the nose points aside from the way the aircraft flies, and how fast that way turns off the route. Right is positive. */
  slip = 0; private yawRate = 0; private course = 0;
  /** Metres beside the route, the extra lean, the rudder against the pull, and seconds since the engine failed. */
  aside = 0; private tilt = 0; private leant = 0; private hold = 0; private since = 0;
  private pilot = { read: 2, seen: 2, since: 0, hold: 0, angle: GLIDE };
  private pitchRate = 0; private squatRate = 0; private liftRate = 0;
  private push: { track: Track; s: number } | null = null;

  constructor(readonly id: number, readonly spec: Spec, public flight: string, readonly livery: LiveryId = 'american') {}

  enter(p: Phase) { this.phase = p; this.phaseTime = 0; }
  get airborne() { return AIRBORNE.has(this.phase); }
  /** Speed through the air in knots, for the display. */
  get knots() { return this.v * 1.944; }

  /** Puts the aircraft on its stand. */
  park(stand: Stand) {
    const h = standHeading(stand), [x, z] = standPoint(stand);
    this.stand = stand; this.heading = h; this.x = x - Math.cos(h) * this.spec.wheelbase; this.z = z - Math.sin(h) * this.spec.wheelbase;
    this.v = this.a = 0; this.route = null; this.steer = 0;
    this.enter('parked');
  }
  /**
   * Puts the aircraft in the air on its way to land, `distance` metres before the aiming point, `off` degrees above (or
   * below) the ideal path, as after a real descent.
   */
  startApproach(route: Route, distance: number, off = 0, gusts: Gust[] = []) {
    this.route = route; this.dir = route.dir; this.nextStop = 0;
    this.s = route.aimS - distance + this.spec.wheelbase;
    this.heading = route.track.heading(this.s);
    this.x = route.track.px(this.s) - Math.cos(this.heading) * this.spec.wheelbase; this.z = route.track.pz(this.s);
    this.y = distance * Math.tan((GLIDE + off) * DEG); this.v = this.spec.approach + 4; this.climbRate = -this.v * GLIDE_TAN;
    this.gusts = gusts; this.nudge = 0;
    this.pitch = 2.6 * DEG; this.gear = 0; this.flaps = 0.55; this.engine = 0.5; this.lights = 1; this.landing = 1; this.squat = 0; this.lift = 1; this.noseUp = 1;
    this.enter('approach');
  }
  startPush(dir: Dir, track: Track) { this.dir = dir; this.push = { track, s: 0 }; this.waited = 0; this.enter('pushback'); }
  startTaxi(route: Route, startS: number) { this.route = route; this.s = startS; this.nextStop = 0; }

  get noseWheel() { const h = this.heading - this.slip; return { x: this.x + Math.cos(h) * this.spec.wheelbase, z: this.z + Math.sin(h) * this.spec.wheelbase }; }

  /** Turns the present flight into a circuit that ends with a landing. The route begins at the nose wheel. */
  startCircuit(route: Route) { this.route = route; this.s = 0; this.nextStop = 0; this.whites = null; this.nudge = 0; this.gusts = []; this.returning = true; this.inspected = false; this.aside = 0; }

  /** An engine fails. */
  fail(side: -1 | 1) { this.failed = side; this.slip = this.yawRate = this.course = this.aside = this.tilt = this.leant = this.hold = this.since = 0; }
  /** From 0 to 1: how far the pilots have the aircraft in hand after that. */
  private get hands() { return clamp((this.since - REACT) / (IN_HAND - REACT), 0, 1); }

  /** Seconds until the wheels cross the landing threshold. */
  get eta() { return this.route ? (this.route.thresholdS - (this.s - this.spec.wheelbase)) / Math.max(this.v, 1) : 0; }

  step(dt: number) {
    this.phaseTime += dt;
    const wasStill = this.v < 0.05;
    if (this.failed) this.uneven(dt);
    switch (this.phase) {
      case 'approach': case 'flare': this.approach(dt); break;
      case 'rollout': this.rollout(dt); break;
      case 'taxi-in': case 'tow-in': case 'circling': case 'taxi-out': case 'line-up': this.taxi(dt); break;
      case 'pushback': this.pushing(dt); break;
      case 'take-off': case 'climb': case 'go-around': this.departing(dt); break;
      case 'circuit': this.circuit(dt); break;
      default: break;
    }
    this.waited = wasStill && this.v < 0.05 ? this.waited + dt : 0;
    this.trim(dt);
  }

  /** Moves the nose wheel along the route; the main wheels trail behind it, so the aircraft cuts corners like a real one. */
  private advance(dt: number) {
    const t = this.route!.track, wb = this.spec.wheelbase;
    this.s += this.v * dt;
    const h = this.aside && t.heading(this.s), nx = t.px(this.s) - Math.sin(h) * this.aside, nz = t.pz(this.s) + Math.cos(h) * this.aside;
    const dx = nx - this.x, dz = nz - this.z, l = Math.hypot(dx, dz) || 1;
    this.x = nx - (dx / l) * wb; this.z = nz - (dz / l) * wb;
    this.heading = Math.atan2(dz, dx); if (this.slip) this.heading = wrapAngle(this.heading + this.slip);
    this.steer = toward(this.steer, this.airborne ? 0 : clamp(wrapAngle(t.heading(this.s) - this.heading), -1.2, 1.2), dt * 0.9);
  }

  /**
   * One engine pushes on one side only. The nose swings towards the dead engine, the wing on that side drops, and the aircraft drifts
   * after its nose, until the pilots hold against it with the rudder, lean a little towards the good engine and steer back.
   */
  private uneven(dt: number) {
    this.since += dt;
    if (!this.airborne) {
      // the wheels keep it straight
      const k = Math.exp(-dt / 0.6); this.slip *= k; this.aside *= k; this.tilt *= k; this.hold = toward(this.hold, 0, dt * 0.7); this.yawRate = this.course = 0;
      return;
    }
    const air = (this.v / (this.spec.rotate + 5)) ** 2, thrust = this.failed * this.engine * (1 - Math.exp(-this.since / 0.6)), { hands } = this;
    this.hold = toward(this.hold, hands * clamp((-HOLD * thrust) / air - 0.5 * this.yawRate, -1, 1), dt * 0.7);
    const rudder = (this.hold / HOLD) * air, turn = (G * Math.tan(this.tilt) - rudder * SIDE_PUSH + 6.8 * this.slip) / this.v;
    this.yawRate += (PULL * (thrust + rudder) - FIN * air * this.slip - DAMPING * this.yawRate) * dt;
    this.slip += (this.yawRate - turn) * dt;
    this.course += turn * dt; this.aside += this.v * this.course * dt;
    const back = clamp(-(0.36 * this.v * this.course + 0.0324 * this.aside) / G, -7 * DEG, 7 * DEG);
    this.tilt += (0.9 * this.slip + hands * 1.6 * (2.6 * DEG * rudder + back - this.tilt)) * dt;
  }

  private accelerate(want: number, low: number, high: number, jerk: number, dt: number) {
    this.a = toward(this.a, clamp(want, low, high), jerk * dt);
    this.v = Math.max(0, this.v + this.a * dt);
    if (this.v === 0 && this.a < 0) this.a = 0;
  }

  private approach(dt: number) {
    const ahead = this.route!.aimS - (this.s - this.spec.wheelbase);
    if (this.phase === 'approach') {
      this.accelerate((this.spec.approach + (this.failed ? 3 : 0) - this.v) * 0.05, -0.4, 0.4, 0.4, dt); // faster with one engine, because the flaps are set lower
      const want = -this.v * Math.tan(this.descent(dt, ahead) * DEG) + this.pushed(dt);
      this.climbRate = toward(this.climbRate, want, dt * Math.min(9, Math.max(0.9, Math.abs(want - this.climbRate)))); // gentle, but quick when far from what is wanted
      this.y += this.climbRate * dt;
      if (this.y <= FLARE_HEIGHT) { this.whites = null; this.nudge = 0; this.enter('flare'); }
    } else {
      this.accelerate(-0.8, -0.8, 0, 0.5, dt);
      const k = (this.spec.approach * GLIDE_TAN - SINK) / FLARE_HEIGHT;
      this.climbRate = toward(this.climbRate, -(k * Math.max(0, this.y) + SINK), dt * 2.5);
      this.y += this.climbRate * dt;
      if (this.y <= 0) { this.y = 0; this.climbRate = 0; this.touchdownX = this.x; this.squatRate = 2.2; this.enter('rollout'); }
    }
    this.advance(dt);
  }

  /** The angle in degrees at which the pilot descends. It is steered by nothing but the colours of the PAPI lamps. */
  private descent(dt: number, ahead: number): number {
    const p = this.pilot, eyes = this.y + eyeHeight(this.spec, this.pitch), distance = this.route!.papiS - (this.s - this.spec.wheelbase) - this.spec.eye[0];
    this.whites = distance > 150 ? whiteLamps(eyes, distance) : null;
    if (this.whites === null || (eyes < LIGHTS_UNTIL && !this.nudge)) return clamp(Math.atan2(this.y, Math.max(ahead, 60)) / DEG, 1.5, 5);
    // a new reading counts once it has been steady for a second
    if (this.whites !== p.seen) { p.seen = this.whites; p.since = 0; }
    p.since += dt;
    if (p.since > 1 && p.read !== p.seen) { p.hold = p.seen === 2 ? 4 : 0; p.read = p.seen; }
    p.hold = Math.max(0, p.hold - dt);
    // two and two: after a short overlap, keep the lights where they are; otherwise fly steeper or flatter
    const now = papiAngle(eyes, distance);
    if (p.read === 2) { if (p.hold === 0) p.angle = now; } else p.angle = now + CORRECTION[p.read]!;
    return clamp(p.angle, 0.6, 5.6);
  }

  /** Speed up or down that comes from outside: a gust, or the viewer. */
  private pushed(dt: number): number {
    if (this.nudge) {
      this.pilot.since = 0; // the pilot waits until this is over
      const angle = Math.atan2(this.y, Math.max(1, this.route!.papiS - this.s)) / DEG;
      return (this.nudge > 0 && angle < 7) || (this.nudge < 0 && this.y > 55) ? this.nudge * 17 : 0;
    }
    const g = this.gusts[0];
    if (!g || this.route!.papiS - this.s > g.at) return 0;
    g.seconds -= dt;
    if (g.seconds <= 0) this.gusts.shift();
    return g.push;
  }

  /** Level at 1,500 feet, and down again in the last turn. Which way it goes is up to the route. */
  private circuit(dt: number) {
    const r = this.route!, left = r.aimS - (this.s - this.spec.wheelbase), path = left * GLIDE_TAN, down = path < CIRCUIT_HEIGHT;
    this.accelerate((this.spec.approach + (left > 10500 ? 14 : this.failed ? 7 : 4) - this.v) * 0.06, -0.45, this.failed ? 0.5 : 1, 0.4, dt);
    const want = clamp((down ? -this.v * GLIDE_TAN : 0) + (Math.min(CIRCUIT_HEIGHT, path) - this.y) * 0.12, -this.v * 0.068, this.failed ? 6.4 : 11);
    this.climbRate = toward(this.climbRate, want, dt * 0.9);
    this.y += this.climbRate * dt;
    const slope = Math.atan2(this.climbRate, this.v) / DEG;
    this.pitchTo(4.6 + slope * (slope < 0 ? 0.5 : 1), 1.4, dt);
    this.advance(dt);
    const c = r.circuit!;
    if (this.s >= c.base.aimS + c.offset - HAND_OVER + 20) {
      // the runway lies straight ahead: from here on it is an approach like any other
      this.route = c.base; this.s -= c.offset; this.pilot = { read: 2, seen: 2, since: 0, hold: 0, angle: GLIDE };
      this.enter('approach');
    }
  }

  /** Brakes to a standstill at a point on the runway. */
  private halt(dt: number, at: number) {
    const left = at - this.s, gentle = 88; // the last metres are braked softly
    if (this.v > 12) this.accelerate(-clamp(left > gentle + 1 ? (this.v ** 2 - 144) / (2 * (left - gentle)) : 3, 1.2, 3.1), -3.1, 0, 1.6, dt);
    else {
      const want = left <= 0.05 ? 0 : Math.min(12, Math.sqrt(1.7 * left), left * 0.45);
      if (want < 0.05 && this.v < 0.05) { this.v = 0; this.a = 0; this.enter('stopped'); return; }
      this.accelerate((want - this.v) * 1.3, -1.6, 0.4, 0.9, dt);
    }
    this.advance(dt);
  }

  private rollout(dt: number) {
    if (this.route!.haltS !== undefined) { this.halt(dt, this.route!.haltS); return; }
    const left = this.route!.exitS - this.s, exit = this.route!.track.speed(this.route!.exitS + 2);
    const needed = left > 1 ? (this.v ** 2 - exit ** 2) / (2 * left) : 3;
    if (this.v > 27) this.accelerate(-clamp(needed, 1.75, 3.1), -3.1, 0, 1.6, dt);
    else this.follow(dt, 1.6);
    this.advance(dt);
    if (left <= 0) this.enter('taxi-in');
  }

  /** Follows the speed limit of the route and halts smoothly at the next stop that is not cleared. */
  private follow(dt: number, brake = 1.1) {
    const r = this.route!;
    let stop = this.nextStop < r.stops.length ? r.stops[this.nextStop]!.s : r.endS;
    // at a hangar door: engines off, and on only when the tug pulls
    if (r.pauseS && !this.hooked) stop = Math.min(stop, r.pauseS);
    if (r.pauseS && this.phase === 'taxi-in' && this.v < 0.05 && this.s > r.pauseS - 1.5) this.enter('tow-in');
    const look = this.s + this.v * 0.9;
    let want = Math.min(r.track.speed(this.s), r.track.speed(look));
    const left = stop - this.s;
    want = Math.min(want, left <= 0.05 ? 0 : Math.min(Math.sqrt(2 * 0.55 * left), left * 0.45));
    if (want < 0.05 && this.v < 0.05) { this.v = 0; this.a = 0; return; }
    this.accelerate((want - this.v) * 1.3, -brake, 0.75, 0.9, dt);
  }

  private taxi(dt: number) {
    if (this.phase === 'line-up') {
      const left = this.route!.lineupS - this.s;
      const want = Math.min(this.route!.track.speed(this.s), this.route!.track.speed(this.s + this.v), left <= 0.05 ? 0 : Math.min(Math.sqrt(1.1 * left), left * 0.45));
      if (want < 0.05 && this.v < 0.05) { this.v = 0; this.a = 0; } else this.accelerate((want - this.v) * 1.3, -1.1, 0.75, 0.9, dt);
    } else this.follow(dt);
    this.advance(dt);
  }

  private pushing(dt: number) {
    const p = this.push!, left = p.track.length - p.s;
    if (!this.hooked) return; // the tug is still on its way
    const want = Math.min(p.track.speed(p.s), left <= 0.05 ? 0 : Math.min(Math.sqrt(0.5 * left), left * 0.5));
    if (want < 0.05 && this.v < 0.05) { this.v = 0; this.a = 0; this.enter('start-up'); return; }
    this.accelerate((want - this.v) * 1.2, -0.5, 0.35, 0.3, dt);
    p.s = Math.min(p.track.length, p.s + this.v * dt);
    // backwards, the main wheels lead and the nose follows
    this.x = p.track.px(p.s); this.z = p.track.pz(p.s);
    const h = wrapAngle(p.track.heading(p.s) + Math.PI);
    this.steer = toward(this.steer, clamp(Math.atan(-this.spec.wheelbase * p.track.bend(Math.round(p.s))), -1.1, 1.1), dt * 0.25);
    // a long aircraft may still stand a hair's breadth askew after parking; straighten it gently
    this.heading += clamp(wrapAngle(h - this.heading), -0.3 * dt, 0.3 * dt);
  }

  private departing(dt: number) {
    const s = this.spec;
    if (this.phase === 'take-off') {
      this.accelerate(s.thrust * (1 - 0.3 * (this.v / s.rotate) ** 2), 0, s.thrust, 0.9, dt);
      const target = this.v > s.rotate ? 10.5 : 0;
      this.pitchTo(target, 2.8, dt);
      if (this.pitch > 6.8 * DEG) { this.liftoffX = this.x; this.enter('climb'); }
    } else {
      // with one engine there is thrust for a gentle climb only
      const goal = this.phase === 'climb' ? s.rotate + (this.failed ? 5 : 13) : s.approach + 8;
      this.accelerate((goal - this.v) * 0.12, -0.5, this.failed ? 0.5 : 1.5, 0.8, dt);
      // a very long tail would come close to the runway, so there the nose goes on up only when the wheels are well clear
      this.pitchTo(this.failed ? 10.8 : 15, s.length > 85 && this.phase === 'climb' && this.y < 7 ? 0.5 : 2.2, dt);
      const path = Math.max(0, this.pitch - 6.5 * DEG);
      this.climbRate += (this.v * Math.tan(path) - this.climbRate) * Math.min(1, dt / (this.phase === 'climb' ? 1.6 : 2.4));
      this.y += this.climbRate * dt;
      if (this.returning && this.y > LEVEL_OFF_FROM) this.enter('circuit');
    }
    this.advance(dt);
  }
  /** How far the aircraft leans into a turn, worked out over some seconds around the present place, because nobody rolls at once. */
  private bank(): number {
    if (!this.airborne || !this.route!.circuit) return 0;
    const w = this.v * 3.5, t = this.route!.track, from = Math.max(0, this.s - w);
    return Math.atan((this.v ** 2 * wrapAngle(t.heading(this.s + w) - t.heading(from))) / (this.s + w - from) / G);
  }

  private pitchTo(target: number, maxRate: number, dt: number) {
    const want = clamp((target * DEG - this.pitch) * 1.3, -maxRate * DEG, maxRate * DEG);
    this.pitchRate += (want - this.pitchRate) * Math.min(1, dt / 0.45);
    this.pitch += this.pitchRate * dt;
  }

  /** Moving parts, body attitude and lights. */
  private trim(dt: number) {
    const p = this.phase, t = this.phaseTime;
    if (p === 'approach') this.pitchTo(3.2, 1, dt);
    else if (p === 'flare') this.pitchTo(5.8, 1.8, dt);
    else if (p === 'rollout') { if (t > 1.1 && this.pitch > 0) { this.pitchTo(-0.6, 1.7, dt); if (this.pitch <= 0) { this.pitch = 0; this.pitchRate = 0; } } }
    // legs settle like a damped spring once the weight is on the wheels
    const load = this.airborne ? 0 : p === 'take-off' ? 0.6 * (1 - Math.min(1, this.v / this.spec.rotate)) + 0.1 : 0.6;
    this.squatRate += ((load - this.squat) * 22 - this.squatRate * 6) * dt;
    this.squat = clamp(this.squat + this.squatRate * dt, 0, 1);

    const distance = this.route ? this.route.aimS - this.s : 0;
    const gear = p === 'approach' || p === 'circuit' ? (distance < 7200 ? 1 : 0) : p === 'climb' ? (this.y > 22 ? 0 : 1) : p === 'go-around' ? (t > 5 ? 0 : 1) : 1;
    this.gear = toward(this.gear, gear, dt / 8);
    const full = this.failed ? 0.6 : 1; // with one engine less flap, so that the aircraft could still climb away
    const flaps = p === 'approach' ? (distance < 6200 ? full : 0.55) : p === 'circuit' ? (distance < 9500 ? 0.55 : 0.2) : p === 'flare' || p === 'rollout' || p === 'stopped' ? full
      : p === 'taxi-out' || p === 'line-up' || p === 'take-off' ? 0.4 : p === 'climb' ? (this.y > 260 ? 0 : 0.4) : p === 'go-around' ? 0.5 : 0;
    this.flaps = toward(this.flaps, flaps, dt / 14);
    this.spoilers = toward(this.spoilers, p === 'rollout' && this.v > 18 ? 1 : 0, dt / 0.8);
    const engine = p === 'approach' ? (this.failed ? 0.62 : 0.5) : p === 'circuit' ? (this.climbRate > 2 ? 0.95 : distance < 8700 ? 0.42 : this.failed ? 0.72 : 0.58) : p === 'flare' ? 0.25 : p === 'rollout' ? (this.v > 32 ? 0.75 : 0.2)
      : p === 'take-off' || p === 'climb' || p === 'go-around' ? 1 : p === 'line-up' || p === 'taxi-in' || p === 'taxi-out' || p === 'circling' || p === 'stopped' ? (this.a > 0.2 ? 0.32 : 0.2) : p === 'start-up' ? 0.2 : 0; // off at the stand and on the tug
    this.engine = toward(this.engine, engine, dt * (engine > this.engine ? 0.22 : 0.16));
    const onRunway = this.airborne || p === 'rollout' || p === 'stopped' || p === 'line-up' || p === 'take-off';
    this.landing = toward(this.landing, onRunway ? 1 : p === 'taxi-in' || p === 'taxi-out' ? 0.25 : 0, dt / 0.7);
    this.strobe = onRunway ? 1 : 0;
    this.reverse = toward(this.reverse, p === 'rollout' && t > 1.2 && this.v > 33 ? 1 : 0, dt / 1.4);
    this.noseUp = clamp((this.pitch / DEG - 0.2) / 1.3, 0, 1);
    // the wings carry the weight in the air, and swing a little when it comes and goes
    const carried = this.airborne ? 1 : clamp((this.v / this.spec.rotate) ** 2, 0, 1) * (1 - 0.8 * this.spoilers);
    this.liftRate += ((carried - this.lift) * 30 - this.liftRate * 3.2) * dt;
    this.lift += this.liftRate * dt;
    this.lights = toward(this.lights, p === 'parked' ? 0.4 : 1, dt);
    // light movements of the air near the ground, and leaning in turns
    const air = this.airborne ? Math.min(1, this.y / 40) : 0, q = this.id * 1.7, c = this.phaseTime;
    const sway = air * (0.9 * Math.sin(c * 0.71 + q) + 0.6 * Math.sin(c * 1.23 + 2 * q)) * DEG;
    const lean = this.airborne ? 0 : clamp(this.v * this.v * Math.tan(this.steer) / this.spec.wheelbase, -1.5, 1.5) * -0.5 * DEG;
    const roll = sway + lean + this.bank(), level = this.roll - this.leant;
    // with one engine the ailerons also work against the wing that drops
    this.aileron = air * clamp((roll - level) * 40 - this.slip * this.hands * 9, -1, 1);
    this.leant = this.tilt; this.roll = level + (roll - level) * Math.min(1, dt * 2) + this.tilt;
    this.elevator = toward(this.elevator, this.airborne || p === 'take-off' || p === 'rollout' ? clamp(this.pitchRate / (2.4 * DEG), -1, 1) * 0.7 + (p === 'flare' ? 0.25 : 0) : 0, dt * 1.5);
    this.rudder = toward(this.rudder, air * 0.2 * Math.sin(c * 0.9 + q) * (this.failed ? 0.4 : 1) + this.hold, dt * 1.5);
  }
}

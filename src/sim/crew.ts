/**
 * Ground crews. Every gate and cargo stand has its own vehicles and people. They wait beside the stand, come to the
 * aircraft once it has parked, and drive back before it leaves. Where each vehicle stands follows Boeing's servicing
 * drawings (documents D6-58325-7 for the 737, D6-58328 for the 767, D6-58329-2 for the 777, D6-58333 for the 787).
 *
 * Places are metres from the stand's centre line: `dx` to the right of the aircraft, which always faces north.
 */
import type { Stand } from './layout';
import { Track, pathLength, roundedPath, type Corner, type P2 } from './path';
import type { Spec } from './specs';

const K = 1.25;
/**
 * `galley` brings food, `belt` lifts single bags, `loader` lifts containers, `fuel` pumps from pipes under the apron,
 * `stairs` are for the crew of a freighter. `bags`, `boxes` and `pallets` are tractors with trailers.
 */
export type UnitKind = 'galley' | 'belt' | 'loader' | 'fuel' | 'stairs' | 'bags' | 'boxes' | 'pallets' | 'person';
/** Life-size metres from the rear axle to the front and to the back, and half the width. */
export const BODY: Record<UnitKind, readonly [front: number, back: number, half: number]> = {
  galley: [6.6, 2.4, 1.25], belt: [5.0, 3.0, 1.05], loader: [5.4, 4.0, 1.75], fuel: [5.6, 2.2, 1.25], stairs: [5.0, 2.6, 1.2],
  bags: [1.9, 1.1, 0.8], boxes: [1.9, 1.1, 0.8], pallets: [1.9, 1.1, 0.8], person: [0.3, 0.3, 0.3],
};
/** Trailers: distance of their middle behind the tractor's rear axle, half their length, and half their width. */
export const TRAILERS: Partial<Record<UnitKind, { at: readonly number[]; long: number; half: number }>> = {
  bags: { at: [3.6, 7.5, 11.4], long: 1.65, half: 0.75 }, boxes: { at: [3.4, 6.7, 10.0], long: 1.3, half: 1.15 }, pallets: { at: [4.1, 8.6], long: 1.75, half: 1.3 },
};

export class Unit {
  /** Distance travelled along the path from home, now and one step ago, and how far the platform is raised (metres above the ground). */
  s = 0; s0 = 0; lift = 0; lift0 = 0;
  v = 0;
  track!: Track;
  /** Where the work is done. */
  stop = 0;
  /** Height the platform goes to, and seconds to wait before setting out and before going home. */
  height = 0; wait = 0; linger = 0;
  /** Closer to home than this (or, on a round trip, further than this) the aircraft has room to move. */
  safe = 0;
  used = false;
  constructor(readonly kind: UnitKind, readonly low: number, /** Drives with its rear end first. */ readonly rearFirst = false, /** Goes round and comes home from the other side. */ readonly round = false) {}

  /** Position and direction of the front, for a place along the path. Trailers of a round trip may still be on its last stretch. */
  at(s: number): [x: number, z: number, heading: number] {
    const t = this.track, q = this.round && s < 0 ? s + t.length : s;
    return [t.px(q), t.pz(q), t.heading(q) + (this.rearFirst ? Math.PI : 0)];
  }
  get clear() { return !this.used || (this.lift <= this.low + 0.05 && (this.round ? this.s === 0 || this.s > this.safe : this.s <= this.safe)); }
}

export type CrewState = 'home' | 'work' | 'pack';

/** A jet bridge: 0 = drawn back, 1 = at the door. */
export interface Bridge { k: number; k0: number; spec: Spec }

const LOW: Partial<Record<UnitKind, number>> = { galley: 1.05, belt: 0.9, loader: 0.75, stairs: 2.4 };
/** Seconds the jet bridge takes, and how long it waits for the engines to stop. */
const BRIDGE_TIME = 15, BRIDGE_WAIT = 5;

export class Crew {
  readonly units: Unit[] = [];
  readonly bridge: Bridge | null;
  state: CrewState = 'home';
  time = 0;
  /** The people are here. They come from their station (yard.ts); until then only the vehicles can begin. */
  staffed = true;
  private readonly named = new Map<string, Unit>();

  constructor(readonly stand: Stand, first: Spec) {
    const cargo = stand.kind === 'cargo';
    const add = (name: string, kind: UnitKind, rearFirst = false, round = false) => { const u = new Unit(kind, LOW[kind] ?? 0, rearFirst, round); u.lift = u.lift0 = u.low; this.named.set(name, u); this.units.push(u); };
    if (cargo) for (const n of [['stairs', 'stairs'], ['main', 'loader'], ['front', 'loader'], ['rear', 'loader']] as const) add(n[0], n[1]);
    else for (const n of [['galley', 'galley'], ['belt front', 'belt'], ['belt rear', 'belt'], ['front', 'loader'], ['rear', 'loader']] as const) add(n[0], n[1]);
    if (!cargo) add('fuel left', 'fuel', true);
    add('fuel right', 'fuel', true);
    if (cargo) add('pallets', 'pallets', false, true); else { add('bags', 'bags', false, true); add('boxes', 'boxes', false, true); }
    for (const n of ['one', 'two', 'three']) add(n, 'person');
    this.bridge = cargo ? null : { k: 0, k0: 0, spec: first };
    this.plan(first);
    // equipment that this type does not need still has to stand somewhere
    this.plan(first, true);
    for (const u of this.units) u.used = false;
  }

  /** Lays out every path for one type of aircraft. `all` gives the unused vehicles a place as well. */
  private plan(p: Spec, all = false) {
    const { stand } = this, tip = stand.stopZ - p.overhang, w = p.service, cargo = stand.kind === 'cargo', at = (s: number) => tip + s * K;
    const line = (c: readonly Corner[]) => roundedPath(c.map(([x, z, r]): Corner => [stand.x + x, z, r ?? 0]), 0.8);
    /** From the row of waiting vehicles straight out, over to the height of the door, and straight in. */
    const come = (name: string, side: 1 | -1, homeZ: number, z: number, body: number, height: number, wait: number, linger: number) => {
      const u = this.named.get(name)!, end = (body + 0.12 + BODY[u.kind][0]) * K, mid = 43 - Math.max(10, Math.abs(z - homeZ) * 1.1);
      this.set(u, line([[side * 53, homeZ], [side * 43, homeZ, 9], [side * mid, z, 9], [side * end, z]]), height, wait, linger);
    };
    /** The fuel truck backs up to the front edge of the wing, ready to drive away forwards. */
    const refuel = (side: 1 | -1, homeZ: number) => {
      const u = this.named.get(side > 0 ? 'fuel right' : 'fuel left')!, x = w.fuel[1] * K + 2.4, z = at(w.fuel[0]) - 3.4, a = 0.38;
      this.set(u, line([[side * 53, homeZ], [side * 44, homeZ, 8], [side * (x + Math.cos(a) * 12), z - Math.sin(a) * 12, 8], [side * x, z]]), 0, 9, 0);
    };
    const walk = (name: string, corners: readonly Corner[], wait: number, linger = 2) => this.set(this.named.get(name)!, line(corners), 0, wait, linger, 1.6);
    /** On foot beside a vehicle that goes from `homeZ` to `z`: `off` is the distance between the two. */
    const beside = (name: string, home: number, homeZ: number, z: number, off: number, end: number, wait: number, linger = 2) => { const mid = 43 - Math.max(10, Math.abs(z - homeZ) * 1.1); walk(name, [[51, home], [44, home, 4], [mid, z + off, 4], [end, z + off]], wait, linger); };
    if (!all) for (const u of this.units) u.used = false;
    const need = (yes: boolean, run: () => void) => { if (yes !== all) run(); };
    const row = cargo ? { front: -667, fuel: -657, rear: -637 } : { front: -652, fuel: -645, rear: -609 };
    if (cargo) {
      const full = !!w.main, [ms, mh] = w.main ?? [10.1, 4];
      need(full, () => { come('stairs', -1, -687, at(w.door[0]), w.door[2], w.door[1], 3, 4); come('main', -1, -679, at(ms), w.half, mh, 8, 9); this.pallets(at(ms), line, (BODY.loader[0] + BODY.loader[1] + w.half + 0.12) * K + 2.3); });
      need(w.containers, () => { come('front', 1, row.front, at(w.front[0]), w.half, w.front[1], 5, 5); come('rear', 1, row.rear, at(w.rear[0]), w.half, w.rear[1], 7, 5); });
      need(true, () => refuel(1, row.fuel));
    } else {
      need(true, () => { come('galley', 1, -664, at(w.door[0]), w.galley ?? w.door[2], w.door[1], 14, 1); });
      need(!w.containers, () => { come('belt front', 1, -658.5, at(w.front[0]), w.half, w.front[1], 5, 13); come('belt rear', 1, -618, at(w.rear[0]), w.half, w.rear[1], 5, 4); this.bags(at(w.rear[0]) + 3.6, line); });
      need(w.containers, () => { come('front', 1, row.front, at(w.front[0]), w.half, w.front[1], 6, 4); come('rear', 1, row.rear, at(w.rear[0]), w.half, w.rear[1], 5, 13); this.boxes(at(w.rear[0]), line, (BODY.loader[0] + BODY.loader[1] + w.half + 0.12) * K + 2.2); });
      need(w.fuel[2] === 1, () => refuel(1, row.fuel));
      need(w.fuel[2] === -1, () => refuel(-1, -633));
    }
    need(true, () => {
      const r = at(w.rear[0]), f = at(w.front[0]);
      if (cargo) { beside('one', -632.5, row.rear, r, 3.2, 13.2, 9); beside('two', -662.2, row.front, f, 3.2, 13.2, 9); }
      // on the 777 the rear door is so far back that the loader drives there at an angle, and needs more room
      else if (w.containers) { beside('one', -613.2, row.rear, r, r - row.rear > 8 ? -4.5 : -3.2, 13.2, 9, 15); beside('two', -648.5, row.front, f, 3.5, 13.2, 9); }
      else { beside('one', -615.2, -618, r, 2.05, 15.6, 8, 14); beside('two', -655.6, -658.5, f, 2.2, 14.8, 8); }
      walk('three', [[-25, cargo ? -688.5 : -694], [-9, stand.stopZ - 14, 4], [-6.4, tip + 1.5]], 2, cargo ? 16 : 2);
    });
    if (!all && this.bridge) this.bridge.spec = p;
  }
  private set(u: Unit, points: P2[], height: number, wait: number, linger: number, walk = 0) {
    const length = pathLength(points), t = new Track(points, (_x, _z, s) => (walk ? walk : s > length - 5 ? 1.1 : 4), 0.7);
    u.track = t; u.stop = t.length; u.height = height; u.wait = wait; u.linger = linger; u.used = true;
    let s = 0;
    while (s < t.length && Math.abs(t.px(s) - this.stand.x) > 41) s += 0.5;
    u.safe = Math.max(0.3, u.kind === 'person' && s === 0 ? t.length * 0.45 : s);
  }
  /** A trailer train goes round: past the tail of the stand, along the loader, and home from the other side. */
  private trip(name: string, points: P2[], stopAt: (x: number, z: number) => boolean, wait: number) {
    const u = this.named.get(name)!;
    u.track = new Track(points, () => 5.5, 0.7); u.wait = wait; u.linger = 0; u.used = true; u.height = 0;
    let s = 0;
    while (s < u.track.length && !stopAt(u.track.px(s) - this.stand.x, u.track.pz(s))) s += 0.25;
    u.stop = s;
    // the whole train has to be clear of the aircraft's wing tips
    const tail = (TRAILERS[u.kind]!.at[TRAILERS[u.kind]!.at.length - 1]! + 2) * K;
    while (s < u.track.length && Math.abs(u.track.px(s - tail) - this.stand.x) < 42) s += 0.5;
    u.safe = s;
  }
  private bags(z: number, line: (c: readonly Corner[]) => P2[]) {
    const back = Math.max(z + 7.4, -604.6);
    this.trip('bags', line([[75, -668], [75, back, 6], [4.6, back, 3.6], [4.6, z, 3.6], [67, z, 6], [67, -692, 3.95], [75, -692, 3.95], [75, -668]]), (x, q) => x >= 24 && x < 40 && Math.abs(q - z) < 0.4, 1);
  }
  private boxes(z: number, line: (c: readonly Corner[]) => P2[], x0: number) {
    const out = Math.min(z - 11.5, -623), first = z - TRAILERS.boxes!.at[0]! * K;
    this.trip('boxes', line([[79, -668], [79, z + 19, 6], [x0, z + 19, 6], [x0, out, 4.6], [63.6, out, 6], [63.6, -692, 5], [79, -692, 5], [79, -668]]), (x, q) => Math.abs(x - x0) < 0.4 && q <= first, 1);
  }
  private pallets(z: number, line: (c: readonly Corner[]) => P2[], x0: number) {
    const first = z - TRAILERS.pallets!.at[0]! * K;
    this.trip('pallets', line([[-70, -676], [-70, -659.5, 6], [-x0, -659.5, 5], [-x0, -692.8, 5], [-70, -692.8, 5], [-70, -676]]), (x, q) => Math.abs(x + x0) < 0.4 && q <= first, 9);
  }

  /** An aircraft has parked. `at` skips ahead, for aircraft that are here from the start. */
  serve(spec: Spec, at = 0) {
    for (const u of this.units) { u.s = u.s0 = 0; u.v = 0; u.lift = u.lift0 = u.low; }
    this.plan(spec);
    this.state = 'work'; this.time = 0;
    for (let t = 0; t < at; t += 0.1) this.step(0.1);
  }
  /** The aircraft wants to leave. */
  pack() { if (this.state === 'work') { this.state = 'pack'; this.time = 0; } }
  /** Nothing and nobody is near the aircraft any more. */
  get clear() { return this.state === 'home' || (this.state === 'pack' && (!this.bridge || this.bridge.k <= 0) && this.units.every((u) => u.clear)); }
  /** Whether passengers can walk on board, and bags are being loaded. */
  get docked() { return !!this.bridge && this.bridge.k >= 1; }

  step(dt: number) {
    const b = this.bridge;
    if (b) b.k0 = b.k;
    if (this.state === 'home') { for (const u of this.units) { u.s0 = u.s; u.lift0 = u.lift; } return; }
    this.time += dt;
    const work = this.state === 'work';
    if (b && this.time > BRIDGE_WAIT) b.k = work ? Math.min(1, b.k + dt / BRIDGE_TIME) : Math.max(0, b.k - dt / BRIDGE_TIME);
    let away = !!b && b.k > 0;
    for (const u of this.units) {
      u.s0 = u.s; u.lift0 = u.lift;
      if (!u.used) continue;
      this.move(u, work, dt);
      if (u.s !== 0 || u.lift > u.low) away = true;
    }
    if (!work && !away) this.state = 'home';
  }
  private move(u: Unit, work: boolean, dt: number) {
    // platforms go up and down only while the vehicle stands at the aircraft
    const there = u.s >= u.stop - 0.02, raise = u.height ? u.height : u.low;
    if (work ? there : u.lift > u.low) u.lift += Math.max(-0.42 * dt, Math.min(0.42 * dt, (work ? raise : u.low) - u.lift));
    if (this.time < (work ? u.wait : u.linger) || (u.kind === 'person' && work && !this.staffed)) return;
    if (!work && !u.round && u.lift > u.low + 0.02) return;
    const forward = work || u.round, end = work ? (u.s > u.stop + 0.05 ? u.track.length : u.stop) : u.round ? (u.s === 0 ? 0 : u.track.length) : 0;
    const left = Math.abs(end - u.s), person = u.kind === 'person', push = person ? 1.2 : 0.8;
    if (left < 0.01) { u.v = 0; if (u.round && end === u.track.length) { u.s = u.s0 = 0; } else u.s = end; return; }
    const cap = Math.min(u.track.speed(u.s), u.track.speed(forward ? u.s + u.v : u.s - u.v));
    u.v = Math.min(u.v + push * dt, cap, Math.sqrt(1.2 * left) + 0.03);
    u.s = forward ? Math.min(end, u.s + u.v * dt) : Math.max(end, u.s - u.v * dt);
  }
}

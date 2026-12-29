/**
 * The ground crew station and the road in front of the buildings. Teams of three wait at the station. When an aircraft is on its way to a
 * stand, the first van of the rank takes a team there; they walk to their places, look after the aircraft, and drive back once it has left.
 * Everybody on the road keeps to the right, keeps a distance, and gives way before crossing a lane.
 */
import type { Crew } from './crew';
import { BUILDINGS, type Stand } from './layout';
import { Track, roundedPath, wrapAngle, type Corner, type P2 } from './path';

/** The two lanes of the service road, the rank in front of the station, and the row of places at the head of the stands. */
export const EAST = -701.9, WEST = -708.6, RANK_Z = -716, PLACE_Z = -694.6;
const station = BUILDINGS.find((b) => b.id === 'crew')!, FRONT_X = -178, SPOT = 8.6, DOOR: P2 = [-157, station.z + station.d / 2 + 0.6];
/** Where a van stands, to the right of the aircraft, and where everybody waits there: the same places from which crew.ts sends them to work. */
const PLACE = 41, HOMES: Record<'cargo' | 'gate', readonly P2[]> = { cargo: [[51, -632.5], [51, -662.2], [-25, -688.5]], gate: [[51, -615.2], [51, -655.6], [-25, -694]] };
/** Half the length and half the width of a van, as drawn. */
export const VAN = { half: 3.4, wide: 1.25 } as const;
const VANS = 8, SPEED = 8, WALK = 1.7, LEAVES_ROAD = -88;
const line = (c: readonly Corner[]) => roundedPath(c, 0.7);

export interface Walker { x: number; z: number; heading: number; walking: boolean; /** Metres walked, for the legs. */ far: number }
/** Somebody on foot, along a way of straight pieces. */
class Way {
  s = 0; private readonly track: Track;
  constructor(points: readonly P2[], readonly wait: number) { this.track = new Track(line(points.map((p, i): Corner => [p[0], p[1], i && i < points.length - 1 ? 1.5 : 0])), () => WALK); }
  get done() { return this.s >= this.track.length - 0.02; }
  step(dt: number, time: number) { if (time > this.wait) this.s = Math.min(this.track.length, this.s + WALK * dt); }
  at(time: number): Walker { return { x: this.track.px(this.s), z: this.track.pz(this.s), heading: this.track.heading(Math.min(this.s, this.track.length - 1)), walking: time > this.wait && !this.done, far: this.s }; }
}

/** Something that drives on the service road. */
export class Car {
  x = 0; z = 0; heading = 0; x0 = 0; z0 = 0; heading0 = 0;
  v = 0; s = 0; track: Track | null = null;
  /** Points along the way where it has to give way first. */
  yields: number[] = [];
  /** It may not go further than this now, nor faster. Worked out ten times a second. */
  stop = Infinity; limit = Infinity;
  constructor(readonly kind: 'crew' | 'van' | 'suv' | 'tractor') {}
  drive(points: P2[], yields: number[] = [], speed = SPEED) { this.track = new Track(points, () => speed, 1.3, 1.5); this.s = 0; this.yields = yields; this.stop = 0; }
  put() { const t = this.track!; this.x = t.px(this.s); this.z = t.pz(this.s); }
  move(dt: number, round: boolean) {
    this.x0 = this.x; this.z0 = this.z; this.heading0 = this.heading;
    const t = this.track; if (!t) return;
    const left = this.stop - this.s, want = left <= 0.03 ? 0 : Math.min(t.speed(this.s), t.speed(this.s + this.v), this.limit, Math.sqrt(2.2 * left) + 0.03);
    this.v = Math.max(0, this.v + Math.max(-3 * dt, Math.min(1.3 * dt, want - this.v)));
    if (left > 0) this.s = Math.min(this.stop, this.s + this.v * dt); else this.v = 0;
    if (round && this.s > t.length - 1) { this.s -= t.length - 1; this.stop -= t.length - 1; }
    this.put(); this.heading += wrapAngle(t.heading(this.s) - this.heading) * Math.min(1, dt * 10);
  }
}

/** `rank`: waiting at the station. `board`: a team gets in. `out`, `there` and `back` tell where the van is; `pack`: the team walks back to it. */
export type VanState = 'rank' | 'board' | 'out' | 'there' | 'pack' | 'back';
export class Van extends Car {
  state: VanState = 'rank'; time = 0;
  /** The stand it serves, as a number in the list of crews. */
  job = -1;
  /** In line with the others at the station, or about to be. */
  lined = true;
  ways: Way[] = [];
  constructor() { super('crew'); }
  enter(s: VanState) { this.state = s; this.time = 0; }
  get settled() { return this.ways.every((w) => w.done); }
}

/** The way from the first place of the rank to a stand, and where on it the van has to give way. */
function there(s: Stand): [P2[], number[]] {
  const x = s.x + PLACE;
  if (x < FRONT_X) return [line([[FRONT_X, RANK_Z], [FRONT_X - 10, RANK_Z, 12], [FRONT_X - 24, WEST, 12], [x - 16, WEST, 6.9], [x - 16, PLACE_Z, 6.9], [x, PLACE_Z]]), [0.5, FRONT_X - x + 8]];
  return [line([[FRONT_X, RANK_Z], [FRONT_X - 9, RANK_Z, 7], [FRONT_X - 9, EAST, 7], [x - 27, EAST, 14], [x - 12, PLACE_Z, 14], [x, PLACE_Z]]), [0.5]];
}
/** Back to the station: a turn across the road, and into the rank from behind. */
function home(s: Stand): [P2[], number[]] {
  const x = s.x + PLACE;
  if (x < FRONT_X) return [line([[x, PLACE_Z], [x + 14, PLACE_Z, 14], [x + 29, EAST, 14], [LEAVES_ROAD - 4, EAST, 7], [LEAVES_ROAD - 4, RANK_Z, 7], [FRONT_X, RANK_Z]]), [0.5, LEAVES_ROAD - 4 - x - 9]];
  return [line([[x, PLACE_Z], [x + 11, PLACE_Z, 6.9], [x + 11, WEST, 6.9], [LEAVES_ROAD, WEST, 14], [LEAVES_ROAD - 15, RANK_Z, 14], [FRONT_X, RANK_Z]]), [0.5]];
}

export class Yard {
  readonly vans: readonly Van[] = Array.from({ length: VANS }, () => new Van());
  /** Others who are always about: mechanics, catering, the airport's own cars. */
  readonly others: readonly Car[] = (['tractor', 'van', 'suv', 'tractor'] as const).map((k) => new Car(k));
  /** Vans at the station, the first to leave in front. */
  private rank: Van[] = [];
  private ticks = 0;
  /** How many trips have been made, for the checks. */
  trips = 0;

  constructor(private readonly crews: readonly Crew[], needed: (stand: Stand) => boolean) {
    const ring = line([[0, EAST], [690, EAST, 3.3], [690, WEST, 3.3], [-690, WEST, 3.3], [-690, EAST, 3.3], [0.7, EAST]]);
    this.others.forEach((c, i) => { c.drive(ring, [], 7); c.s = ((i + 0.3) * c.track!.length) / this.others.length; c.stop = Infinity; c.put(); c.heading = c.heading0 = c.track!.heading(c.s); });
    // whoever has an aircraft at the beginning has a team there as well
    const free = [...this.vans];
    crews.forEach((c, i) => {
      c.staffed = false;
      if (!needed(c.stand)) return;
      const v = free.pop()!; c.staffed = true; v.job = i; v.lined = false; v.enter('there'); v.drive(there(c.stand)[0]); v.s = v.stop = v.track!.length; v.put(); v.heading = v.heading0 = 0;
    });
    free.forEach((v, i) => { v.drive(line([[LEAVES_ROAD - 15, RANK_Z], [FRONT_X, RANK_Z]])); v.s = v.stop = v.track!.length - i * SPOT; v.put(); v.heading = v.heading0 = Math.PI; this.rank.push(v); });
    for (const c of [...this.vans, ...this.others]) { c.x0 = c.x; c.z0 = c.z; }
  }

  /** The van that is setting out or has just done so, for the camera. */
  get leaving(): Van | undefined { return this.vans.find((v) => v.state === 'board') ?? this.vans.find((v) => v.state === 'out' && v.time < 14); }
  /** A team is at this stand. */
  at(i: number) { return this.vans.find((v) => v.job === i); }

  /** `needed`: an aircraft is at this stand, or will be soon. */
  step(dt: number, needed: (stand: Stand) => boolean) {
    if (this.ticks++ % 6 === 0) { this.decide(needed); this.look(); }
    for (const c of this.others) c.move(dt, true);
    for (const v of this.vans) {
      v.move(dt, false); v.time += dt;
      for (const w of v.ways) w.step(dt, v.time);
    }
  }

  private decide(needed: (stand: Stand) => boolean) {
    this.crews.forEach((c, i) => {
      if (this.at(i) || !needed(c.stand)) return;
      const v = this.rank[0];
      if (!v || v.state !== 'rank' || v.v > 0.01 || v.track!.length - v.s > 0.1) return;
      v.job = i; v.enter('board');
      v.ways = [0, 1, 2].map((k) => new Way([DOOR, [DOOR[0] - 2 - k, RANK_Z - 4.6 - k * 0.5], [FRONT_X + 3.5, RANK_Z - 3.2 - k * 0.4], [FRONT_X + 0.4 - k * 0.8, RANK_Z - 1.7]], k * 1.1));
    });
    for (const v of this.vans) {
      const c = this.crews[v.job];
      if (v.state === 'board' && v.settled && v.time > 4) { this.rank.shift(); v.lined = false; v.ways = []; v.drive(...there(c!.stand)); v.enter('out'); this.trips++; }
      else if (v.state === 'out' && this.arrived(v)) { v.enter('there'); v.ways = this.walk(c!.stand, false); }
      else if (v.state === 'there') {
        if (v.settled && v.ways.length) { v.ways = []; c!.staffed = true; }
        // the aircraft has left, everything is back in its place, and nobody else is coming
        if (!v.ways.length && c!.state === 'home' && !needed(c!.stand)) { c!.staffed = false; v.ways = this.walk(c!.stand, true); v.enter('pack'); }
      } else if (v.state === 'pack' && v.settled) {
        if (needed(c!.stand)) { v.ways = this.walk(c!.stand, false); v.enter('there'); } else { v.ways = []; v.drive(...home(c!.stand)); v.job = -1; v.enter('back'); }
      } else if (v.state === 'back') {
        if (!v.lined && v.track!.length - v.s < this.rank.length * SPOT + 34) { v.lined = true; this.rank.push(v); }
        if (v.lined && this.arrived(v)) { v.enter('rank'); const { x } = v; v.ways = [0, 1, 2].map((k) => new Way([[x + 0.5 - k * 0.8, RANK_Z - 1.7], [x - k * 0.6, RANK_Z - 4.2 - k * 0.5], [DOOR[0] + Math.sign(x - DOOR[0]) * 2.5, RANK_Z - 6.4], DOOR], k * 0.9)); }
      } else if (v.state === 'rank' && v.ways.length && v.settled) v.ways = [];
    }
  }
  private arrived(v: Van) { return v.v < 0.05 && this.end(v) - v.s < 0.15; }
  /** On foot between the van and the places where everybody waits, past the noses of the parked vehicles. */
  private walk(s: Stand, back: boolean): Way[] {
    return HOMES[s.kind === 'cargo' ? 'cargo' : 'gate'].map(([dx, z], k) => {
      const door: P2 = [s.x + PLACE + 0.6 - k * 0.8, PLACE_Z + 1.7], to: P2 = [s.x + dx, z], way: P2[] = k < 2 ? [door, [s.x + 43.2, PLACE_Z + 4], [s.x + 43.2, z], to] : [door, [s.x + 30, PLACE_Z + 2.6], [s.x - 16, PLACE_Z + 2.6], to];
      return new Way(back ? [...way].reverse() : way, k * 0.9);
    });
  }

  private end(v: Van) { const n = this.rank.indexOf(v); return v.track!.length - (n > 0 ? n * SPOT : 0); }
  /** Who has to stop or slow down for whom. */
  private look() {
    const all: Car[] = [...this.vans, ...this.others];
    for (const c of all) {
      if (!c.track) continue;
      const van = c instanceof Van ? c : null;
      c.limit = Infinity; c.stop = van ? this.end(van) : Infinity;
      if (van && van.state !== 'out' && van.state !== 'back' && van.state !== 'rank' && van.state !== 'board') continue;
      if (van?.state === 'back' && !van.lined) c.stop -= this.rank.length * SPOT + 30;
      const y = c.yields[0];
      if (y !== undefined) { if (c.s > y + 0.5) c.yields.shift(); else if (y - c.s < 24) { if (this.free(c, y, all)) { if (y - c.s < 1.5) c.yields.shift(); } else c.stop = Math.min(c.stop, y); } }
      for (const q of all) {
        if (q === c || !q.track) continue;
        const dx = q.x - c.x, dz = q.z - c.z, ahead = dx * Math.cos(c.heading) + dz * Math.sin(c.heading), across = Math.abs(dz * Math.cos(c.heading) - dx * Math.sin(c.heading));
        if (ahead > 1 && ahead < 34 && across < 2.4 && Math.cos(q.heading - c.heading) > 0.3) c.limit = Math.min(c.limit, Math.max(0, q.v + (ahead - 10.5) * 0.6));
      }
    }
  }
  /** Where a car will be on its way, from half a second to half a second, slowly round the bends. */
  private foresee(c: Car, s: number, v: number, steps: number): number[] {
    const t = c.track!, round = !(c instanceof Van), long = t.length - 1, out: number[] = [];
    for (let k = 0; k < steps; k++) { out.push(round ? s % long : s); const q = round ? s % long : s; v = Math.min(v + 0.65, t.speed(q), t.speed(q + v)); s = Math.min(s + v * 0.5, c.stop); }
    return out;
  }
  /** Looks some seconds ahead: does anybody who is driving come near the way that lies in front of `c`? */
  private free(c: Car, from: number, all: readonly Car[]): boolean {
    const t = c.track!, wait = Math.round((Math.max(0, from - c.s) / Math.max(2, c.v)) * 2), stop = c.stop; c.stop = Infinity;
    const mine = this.foresee(c, from, Math.min(c.v, t.speed(from)), 26).filter((s) => s < t.length); c.stop = stop;
    for (const q of all) {
      if (q === c || !q.track || q.v < 0.4) continue;
      const w = q.track, theirs = this.foresee(q, q.s, q.v, 30 + wait);
      // give or take a second and a half
      for (const [k, s] of mine.entries()) for (let e = -3; e <= 3; e++) {
        const o = theirs[Math.max(0, k + wait + e)]!, dz = Math.abs(t.pz(s) - w.pz(o));
        if (dz < 5.4 && Math.hypot(t.px(s) - w.px(o), dz) < 9.2) return false;
      }
    }
    return true;
  }

  /** Everybody on foot between station, vans and stands. */
  walkers(): Walker[] { return this.vans.flatMap((v) => v.ways.map((w) => ({ w, a: w.at(v.time) })).filter(({ w }) => !w.done || v.state === 'there' || v.state === 'pack').map(({ a }) => a)); }
}

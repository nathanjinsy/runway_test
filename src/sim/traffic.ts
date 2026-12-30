/**
 * Air traffic control: decides who may move where. One aircraft per block, landings first on every runway, and
 * one wind direction for the whole airport. Nothing here draws anything; the same seed always gives the same flights.
 */
import { isHeavy, numbersOf } from './callsigns';
import { Crew } from './crew';
import type { Flock } from './birds';
import { HANGAR_STANDS, STANDS, type Stand } from './layout';
import { Track } from './path';
import { Plane, type Phase } from './plane';
import { Rescue } from './rescue';
import {
  ALL_STANDS, ARRIVALS, DEPARTURES, HAND_OVER, PAD_IDS, arrivalRoute, circuitRoute, departureRoute, fits, isRunway, moveRoute, pushbackPath, standsBeyond, blockAt,
  ROUND, type ArrivalWay, type DepartureWay, type Dir, type OutRoute, type PadId, type Route, type RunwayId,
} from './routes';
import { Scenario, type ScenarioKind } from './scenario';
import { AIRLINES, GUESTS, MAX_FAMILY, SHARES, SPECS, tailLength, type Guest, type LiveryId, type Spec } from './specs';
import { Tug } from './tug';
import { Yard } from './yard';

export const DT = 1 / 60;

export interface TrafficOptions {
  seed: number;
  /** 1 = traffic moves left to right, -1 = right to left. */
  dir: Dir;
  /** Most aircraft at the airport and on approach together. */
  maxPlanes: number;
  /** Types to use; a type named twice comes twice as often. */
  fleet?: readonly Spec['id'][];
  /** Average seconds between landings, and between arriving at the stand and leaving again. */
  arrivalEvery?: number;
  turnaround?: number;
  /** Seconds between automatic wind changes; 0 leaves the wind alone. */
  windEvery?: number;
  /** Share of aircraft that go to a hangar when they can; 0 keeps the hangars empty. */
  maintenance?: number;
  /** After this many seconds without anybody on the loop beside runway 2, the next aircraft that can takes it. 0 = as in the finished film: hardly ever. */
  loopEvery?: number;
  /** Passenger types that stand at the gates at the beginning; the rest is chance. */
  first?: readonly Spec['id'][];
}
export type EventKind = 'spawn' | 'touchdown' | 'parked' | 'pushback' | 'lift-off' | 'gone' | 'go-around' | 'wind-asked' | 'wind-changed' | 'circle' | 'move' | 'hangar' | 'circuit' | 'bird-strike';
export interface TrafficEvent { t: number; kind: EventKind; plane?: Plane; x?: number; z?: number }

/**
 * The mix of aircraft shown in the demo: two of five at the passenger gates are widebodies. American uses few large aircraft, so its 787 is a
 * rare sight. Of the 737 MAX, the 8 is the most common.
 */
export const FLEET: readonly Spec['id'][] = ['a321', 'b77w', 'b738', 'b38m', 'a321', 'b763', 'b763f', 'b77w', 'b38m', 'b738', 'a321', 'b39m', 'b77w', 'b738', 'b38m', 'b763', 'b77w', 'a321', 'b37m', 'b77w', 'b39m', 'b763f', 'b788', 'b77w'];

/** Each cargo company loads in front of its own half of the hall. */
export const CARGO_HOME: Partial<Record<string, LiveryId>> = { C1: 'fedex', C2: 'ups' };
const suits = (s: Stand, p: Plane) => s.kind !== 'cargo' || p.spec.stand !== 'cargo' || CARGO_HOME[s.id] === p.livery;

const APPROACH_DISTANCE = 9000;
/** A landing takes its runway this many seconds before the threshold, and gives up if it still has none at the second. */
const CLAIM_AT = 24, GIVE_UP_AT = 12;
/** With this many seconds to go the pilot has to be on the path, or goes round. */
const LAST_CHECK = 11;
const LANDING_GAP = 190;
/** Time from the hold line until a take-off has left the runway. */
const TAKEOFF_TIME = 88;
/** An emergency has the runway to itself this many seconds before it lands. */
const CLEAR_FOR_EMERGENCY = 75;
/** Rush hour: most aircraft at once, and the seconds between landings and at the gate. */
export const RUSH_PLANES = 12;
const RUSH_ARRIVALS = 38, RUSH_GAP = 125, RUSH_TURNAROUND = 85;
/** Seconds until an engine has been repaired at the gate, when no hangar is free. */
const REPAIR = 900;
const SOON: ReadonlySet<Phase> = new Set(['flare', 'rollout', 'stopped', 'taxi-in', 'circling']);
/** The fire trucks hold parts of the airport under this number. */
const RESCUE = -1;

/** Seconds until the nose wheel reaches a point further along the route, if nobody is in the way. */
function travelTime(p: Plane, to: number): number {
  let t = 6 + (p.v < 5 ? 7 : 0);
  for (let s = p.s; s < to; s += 5) t += 5 / Math.max(2, p.route!.track.speed(s));
  return t;
}

export class Traffic {
  time = 0;
  planes: Plane[] = [];
  readonly tugs: Tug[] = ALL_STANDS.map((s) => new Tug(s));
  /** Vehicles, people and jet bridges, one crew per gate and cargo stand. */
  readonly crews: Crew[];
  /** The station the ground crews come from, and the road in front of the buildings. */
  readonly yard: Yard;
  dir: Dir;
  /** Direction the wind has turned to while the last aircraft of the old direction finish. */
  turningTo: Dir | null = null;
  /** Called for everything worth showing or checking. */
  onEvent: (e: TrafficEvent) => void = () => {};
  private owner = new Map<string, number>();
  private got = new Map<Plane, boolean[]>();
  private lastLanding = new Map<RunwayId, number>();
  /** When somebody last set out for the loop beside runway 2. */
  private lastLoop = -Infinity;
  private nextArrival = 0;
  private wantArrival = false;
  /** The viewer wants to see an aircraft go to a hangar. */
  wantHangar = false;
  /** The widebody that the viewer has called, until it is on its way. */
  wantWide: Guest | null = null;
  private lastWide = -1;
  /** The 737 MAX that the viewer has called, until it is on its way. */
  wantMax: Spec['id'] | null = null;
  private lastMax = -1;
  /** What the viewer has called for: a special event, from the moment it is being set up until all is as usual again. */
  scenario: Scenario | null = null;
  flock: Flock | null = null;
  readonly rescue = new Rescue({
    take: (b) => { if (this.owner.has(b)) { this.wanted = b; return false; } this.owner.set(b, RESCUE); this.wanted = null; return true; },
    mine: (b) => this.owner.get(b) === RESCUE, give: (b) => { if (this.owner.get(b) === RESCUE) this.owner.delete(b); },
  });
  /** The fire trucks wait for this part of the airport; nobody else gets it before them. */
  private wanted: string | null = null;
  private rush = false;
  private nextWind: number;
  private ids = 0;
  /** How many flight numbers each airline has used, for its small and its large aircraft. */
  private readonly used = new Map<string, number>();
  private state: number;
  private readonly o: Required<TrafficOptions>;

  constructor(options: TrafficOptions) {
    this.o = { fleet: ['a321'], arrivalEvery: 75, turnaround: 150, windEvery: 0, maintenance: 0.14, loopEvery: 480, first: [], ...options };
    const first = [...this.o.first];
    this.dir = this.o.dir;
    this.state = this.o.seed >>> 0;
    this.nextWind = this.o.windEvery || Infinity;
    this.crews = STANDS.map((s) => new Crew(s, SPECS[s.kind === 'cargo' ? 'b763f' : 'a321']));
    // some aircraft are already at their stands
    const start = STANDS.filter((s) => this.specFor(s.kind));
    for (let i = 0; i < Math.min(start.length - 2, Math.floor(this.o.maxPlanes / 2)); i++) {
      const stand = start.splice(Math.floor(this.random() * start.length), 1)[0]!;
      const wish = stand.kind === 'passenger' ? first.shift() : undefined, p = this.create(wish ? SPECS[wish] : this.specFor(stand.kind)!, stand, wish && SHARES[wish]?.[0]);
      p.park(stand);
      p.turnaround = 5 + i * 45 + this.random() * 20;
      this.crewOf(stand)!.serve(p.spec, 70);
      this.owner.set(`S${stand.id}`, p.id);
    }
    // and one is being looked after in the small hangar
    if (this.o.maintenance > 0 && this.o.maxPlanes > 3) {
      const small = this.o.fleet.map((id) => SPECS[id]).find((s) => s.small);
      if (small) { const p = this.create(small), h2 = HANGAR_STANDS[1]!; p.park(h2); p.turnaround = 260 + this.random() * 120; this.owner.set(`S${h2.id}`, p.id); this.tugOf(h2).hold(p); }
    }
    this.yard = new Yard(this.crews, this.expects);
  }

  // ---- things the viewer can ask for
  requestArrival() { this.wantArrival = true; }
  requestHangar() { this.wantHangar = true; if (this.dir === 1) this.requestDeparture(); else this.wantArrival = true; }
  /** Brings in the next widebody of the list, one after the other, but first those that are not here. */
  requestWide() {
    const list = GUESTS.filter((g) => this.o.fleet.includes(g.id)), n = list.length; if (this.wantWide || !n) return;
    const at = (k: number) => (this.lastWide + 1 + k) % n, k = list.findIndex((_, i) => !this.planes.some((p) => p.spec.id === list[at(i)]!.id && p.livery === list[at(i)]!.livery && !this.away(p)));
    this.lastWide = at(Math.max(0, k)); this.wantWide = list[this.lastWide]!; this.wantArrival = true;
  }
  /** Brings in the next member of the 737 MAX family, one after the other, but first those that are not here. */
  requestMax() {
    if (this.wantMax) return;
    const at = (k: number) => MAX_FAMILY[(this.lastMax + 1 + k) % 3]!, k = [0, 1, 2].find((i) => !this.planes.some((p) => p.spec.id === at(i) && !this.away(p))) ?? 0;
    this.lastMax = (this.lastMax + 1 + k) % 3; this.wantMax = MAX_FAMILY[this.lastMax]!; this.wantArrival = true;
  }
  requestDeparture() {
    const next = this.planes.filter((p) => p.phase === 'parked' && !p.failed && p.stand?.kind !== 'hangar' && !this.planes.some((w) => w.waitingFor === p.stand)).sort((a, b) => a.turnaround - a.phaseTime - (b.turnaround - b.phaseTime));
    const p = next.find((q) => q.turnaround > q.phaseTime) ?? next[0];
    if (p) p.turnaround = 0;
  }
  // ---- scenarios
  /** Starts a special event. One at a time. */
  play(kind: ScenarioKind) {
    if (this.scenario) return;
    this.scenario = new Scenario(kind, this);
    if (kind !== 'rush-hour') return;
    this.rush = true; this.nextArrival = this.time; this.wave = { out: false, since: this.time };
  }
  /** The rush hour runs in waves, as at large airports: first the gates fill, then everybody leaves at nearly the same time. */
  private wave = { out: false, since: 0 };
  private waves() {
    const { wave } = this, guests = this.planes.filter((p) => p.phase === 'parked' && p.stand?.kind !== 'hangar' && !p.failed), took = this.time - wave.since;
    if (!wave.out && took > 60 && ((this.planes.length >= this.most - 1 && guests.length >= 5) || took > 420)) {
      this.wave = { out: true, since: this.time };
      for (const p of guests) p.turnaround = Math.min(p.turnaround, p.phaseTime + 45 * this.random());
    } else if (wave.out && took > 90 && (guests.length < 2 || took > 300)) this.wave = { out: false, since: this.time };
  }
  /** Everybody wants to leave now. */
  get waveOut() { return this.rush && this.wave.out; }
  /** Ends the rush hour. Whoever is here finishes, and then it is quiet again. */
  endRush() { if (this.scenario?.kind === 'rush-hour') { this.scenario = null; this.rush = false; } }
  /** Aircraft that stand and wait on their way to the runway. */
  get queue() { return this.planes.filter((p) => p.phase === 'taxi-out' && p.v < 0.05 && p.waited > 3); }
  private get most() { return this.rush ? Math.max(RUSH_PLANES, this.o.maxPlanes) : this.o.maxPlanes + (this.scenario ? 2 : 0); }
  /** For the scenarios: one more landing, soon. */
  bring() {
    this.wantArrival = true;
    // with every gate taken somebody has to leave first
    if (Math.floor(this.time * 4) % 240 === 0 && !STANDS.some((s) => s.kind === 'passenger' && !this.owner.has(`S${s.id}`)) && !this.planes.some((p) => p.phase === 'pushback')) this.requestDeparture();
  }
  chance() { return this.random(); }
  /** How far a landing is from the runway when it appears, in seconds. */
  spawnEta(p: Plane) { const r = p.route!.circuit?.base ?? p.route!; return (APPROACH_DISTANCE - (r.aimS - r.thresholdS)) / (p.spec.approach + 1); }
  /** A second landing on the same runway, much too close behind the first. */
  behind(first: Plane): Plane {
    const place = this.wantWide || this.wantMax ? undefined : this.findStand(), spec = place?.spec ?? SPECS.a321;
    const p = this.create(spec, place?.stand);
    if (place) { p.stand = place.stand; p.pad = place.pad; p.waitingFor = place.waitingFor; if (p.stand) this.owner.set(`S${p.stand.id}`, p.id); if (p.pad) this.owner.set(p.pad, p.id); }
    this.approach(p, first.dir === 1 ? (first.way as ArrivalWay) : first.way === 'W3' ? 'W3' : 'W2');
    this.onEvent({ t: this.time, kind: 'spawn', plane: p });
    return p;
  }
  /** Somebody who is about to take off from runway 1, or can be ready soon. The widest types are too large for this. */
  volunteer(): Plane | null {
    const near = ['line-up', 'taxi-out', 'start-up', 'pushback'] as Phase[];
    for (const phase of near) { const p = this.planes.find((q) => q.phase === phase && this.canPlay(q) && !(phase === 'line-up' && q.phaseTime > 1)); if (p) return p; }
    const p = this.planes.filter((q) => q.phase === 'parked' && q.stand?.kind === 'passenger' && !q.spec.wide && !q.failed && !this.planes.some((w) => w.waitingFor === q.stand)).sort((a, b) => a.turnaround - a.phaseTime - (b.turnaround - b.phaseTime))[0];
    if (p) { p.turnaround = Math.min(p.turnaround, p.phaseTime); this.first = p; }
    return p ?? null;
  }
  /** A passenger aircraft on its way to take off from runway 1. */
  canPlay(p: Plane) { return !!p.way && p.way in DEPARTURES && DEPARTURES[p.way as DepartureWay].runway === 1 && !p.spec.wide && p.spec.stand === 'passenger'; }
  /** Has to use runway 1, and leaves before all others. */
  private first: Plane | null = null;
  /** Works out where a flight will be, and when, without changing anything. */
  foresee(p: Plane, until: (q: Plane) => boolean): { x: number; y: number; z: number; heading: number; pitch: number; time: number } {
    const q = Object.assign(Object.create(Plane.prototype) as Plane, p); let n = 0;
    for (; n < 180 / DT && !until(q); n++) q.step(DT);
    return { x: q.x, y: q.y, z: q.z, heading: q.heading, pitch: q.pitch, time: this.time + n * DT };
  }
  /** Birds have hit an engine just after take-off. */
  strike(p: Plane, side: -1 | 1) {
    p.fail(side); p.reason = 'one engine has failed';
    this.onEvent({ t: this.time, kind: 'bird-strike', plane: p });
    this.drop(p);
    this.comeBack(p, true);
  }

  setWind(dir: Dir) {
    if (dir === (this.turningTo ?? this.dir)) return;
    this.turningTo = dir === this.dir ? null : dir;
    this.onEvent({ t: this.time, kind: 'wind-asked' });
    // aircraft still far out turn away and will be replaced by new ones from the other side
    if (this.turningTo) for (const p of this.planes) if (p.phase === 'approach' && p.eta > 45) this.goAround(p, 'the wind changed');
  }
  /** Aircraft that still have to finish before the direction can change. */
  get stillMoving() { return this.planes.filter((p) => p.phase !== 'parked' && !this.away(p)); }

  advance(seconds: number) { for (let n = Math.round(seconds / DT); n > 0; n--) this.step(); }

  step() {
    this.time += DT;
    const second = Math.floor(this.time * 4) !== Math.floor((this.time - DT) * 4); // decisions are made four times a second
    if (second) { this.scenario?.tick(); if (this.scenario?.over) { this.scenario = null; this.first = null; } this.wind(); this.departures(); this.arrivals(); this.clearances(); }
    this.scenario?.watch(); if (this.flock && this.time > this.flock.when + 30) this.flock = null;
    for (const t of this.tugs) { t.step(DT); if (t.plane) t.plane.hooked = t.hooked; }
    for (const c of this.crews) c.step(DT);
    for (const p of this.planes) {
      const before = p.phase;
      p.step(DT);
      if (p.phase !== before) this.changed(p, before);
      if (p.route && this.got.has(p)) this.release(p);
      if ((p.phase === 'taxi-in' || p.phase === 'tow-in') && p.v === 0) this.arrived(p);
      else if ((p.phase === 'climb' || p.phase === 'go-around') && !p.returning) this.leaving(p);
    }
    this.rescue.step(DT); this.yard.step(DT, this.expects);
    if (second) this.planes = this.planes.filter((p) => p.phase !== 'gone');
  }

  // ---- random numbers that repeat for the same seed
  private random(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** An aircraft is at this stand, or so near that the ground crew has to set out. */
  private readonly expects = (s: Stand) => this.planes.some((p) => (p.stand === s || p.waitingFor === s) && (p.phase === 'parked' || p.phase === 'pushback' || ((p.phase === 'approach' || p.phase === 'circuit') && p.eta < 60) || SOON.has(p.phase)) && !(p.way! in DEPARTURES && p.phase !== 'pushback'));
  private crewOf(s: Stand): Crew | undefined { return this.crews.find((c) => c.stand.id === s.id); }
  private tugOf(s: Stand): Tug { return this.tugs.find((t) => t.stand.id === s.id)!; }
  /** An empty hangar this type fits into; only one aircraft at a time is on its way there. */
  private freeHangar(spec: Spec): Stand | undefined {
    if (this.o.maintenance <= 0 || this.planes.some((p) => p.phase !== 'parked' && (p.stand?.kind === 'hangar' || p.destination?.kind === 'hangar'))) return undefined;
    return this.pick(HANGAR_STANDS.filter((h) => fits(h, spec) && !this.owner.has(`S${h.id}`)));
  }
  private pick<T>(list: readonly T[]): T | undefined { return list[Math.floor(this.random() * list.length)]; }
  private specFor(kind: Stand['kind']): Spec | undefined {
    const fits = this.o.fleet.map((id) => SPECS[id]).filter((s) => s.stand === kind);
    // while only one type is drawn, it uses the cargo stands too
    return this.pick(fits) ?? (this.o.fleet.length === 1 ? SPECS[this.o.fleet[0]!] : undefined);
  }
  private create(spec: Spec, stand?: Stand | null, who?: LiveryId): Plane {
    const home = stand && spec.stand === 'cargo' ? CARGO_HOME[stand.id] : undefined;
    const livery = who ?? home ?? this.pick(SHARES[spec.id] ?? (Object.keys(AIRLINES) as LiveryId[]).filter((l) => AIRLINES[l].flies.includes(spec.id)))!;
    const p = new Plane(++this.ids, spec, this.number(livery, spec), livery);
    this.planes.push(p);
    return p;
  }
  /** The next flight number of an airline that nobody here has now. */
  private number(livery: LiveryId, spec: Spec): string {
    const heavy = isHeavy(spec.id), list = numbersOf(livery, heavy), key = `${livery} ${heavy}`;
    for (let k = 0; ; k++) {
      const n = this.used.get(key) ?? 0, flight = `${AIRLINES[livery].code}${list[n % list.length]}`; this.used.set(key, n + 1);
      if (k >= list.length || !this.planes.some((p) => p.flight === flight)) return flight;
    }
  }
  /** The runway belongs to this landing now. */
  clearedToLand(p: Plane) { return (p.phase === 'approach' || p.phase === 'flare') && this.got.has(p); }
  /** Off the ground and no longer in anybody's way. */
  private away(p: Plane) { return p.phase === 'gone' || (!p.returning && (p.phase === 'go-around' || (p.phase === 'climb' && !this.got.has(p)))); }

  // ---- wind
  private wind() {
    if (this.scenario) this.nextWind = Math.max(this.nextWind, this.time + 60); // the wind does not turn by itself in the middle of it
    if (this.time > this.nextWind && !this.turningTo) { this.nextWind = this.time + this.o.windEvery; this.setWind(-this.dir as Dir); }
    if (this.turningTo && !this.stillMoving.length) {
      this.dir = this.turningTo;
      this.turningTo = null;
      this.lastLanding.clear();
      this.nextArrival = this.time;
      this.onEvent({ t: this.time, kind: 'wind-changed' });
    }
  }

  // ---- arrivals
  private arrivals() {
    for (const p of this.planes) {
      if (this.homeless(p)) this.findPlace(p);
      if (p.phase !== 'approach') continue;
      // all red or all white this close to the runway: a real pilot does not land from there
      if (p.eta < LAST_CHECK && (p.whites === 0 || p.whites === 4)) { this.goAround(p, p.whites ? 'too high to land' : 'too low to land'); continue; }
      if (this.got.has(p)) continue;
      // near the runway the landing needs its clearance; otherwise it climbs away and leaves
      if (p.eta < this.claimAt(p) && (p.stand || p.pad || p.failed) && this.canTake(p, 0, p.route!.stops[0]!.first, 0)) this.take(p, 0, p.route!.stops[0]!.first);
      else if (p.eta < GIVE_UP_AT) { if (this.scenario?.star !== p) this.why(p); this.goAround(p, p.stand || p.pad || this.owner.has(`R${p.route!.runway}`) ? 'the runway was not free' : 'no gate was free'); }
    }
    if (this.turningTo || this.planes.length >= this.most) return;
    if (this.time < this.nextArrival && !this.wantArrival) return;
    const place = this.findStand();
    if (!place) return;
    const ways = (Object.keys(ARRIVALS) as ArrivalWay[]).filter((w) => {
      const a = ARRIVALS[w];
      if (a.dir !== this.dir || a.haltX !== undefined || this.time - (this.lastLanding.get(a.runway) ?? -Infinity) < (this.rush ? RUSH_GAP : LANDING_GAP)) return false;
      // in the rush hour nobody waits for the landing before; it will have left the runway long before the next one arrives
      const on = this.owner.get(`R${a.runway}`);
      if (on !== undefined && !(this.rush && this.planes.some((p) => p.id === on && (p.phase === 'approach' || p.phase === 'flare' || p.phase === 'rollout')))) return false;
      // whoever leaves runway 2 by its first exit is gone too soon to be in somebody's way
      if (w === 'W2' && this.scenario?.kind === 'go-around' && !this.scenario.ready) return false;
      // somebody comes back from a circuit
      if (this.planes.some((p) => p.returning && p.route!.runway === a.runway && p.eta < 330)) return false;
      // leave a gap for anybody who has been waiting at this runway for long
      if (this.planes.some((p) => p.waited > 60 && p.route?.stops[p.nextStop]?.runway === a.runway)) return false;
      return w !== 'W2-loop' || this.rollsOn(place.spec);
    });
    const way = ways.includes('W2-loop') ? 'W2-loop' : this.pick(ways);
    if (!way) return;
    const p = this.create(place.spec, place.stand, place.livery);
    p.stand = place.stand; p.pad = place.pad; p.waitingFor = place.waitingFor;
    if (place.stand) this.owner.set(`S${place.stand.id}`, p.id);
    if (place.pad) this.owner.set(place.pad, p.id);
    this.approach(p, way);
    if (way === 'W2-loop') this.lastLoop = this.time;
    this.nextArrival = this.time + (this.rush ? RUSH_ARRIVALS : this.o.arrivalEvery) * (0.6 + 0.8 * this.random());
    if (place.livery && this.wantWide) this.wantWide = null;
    if (p.spec.id === this.wantMax) this.wantMax = null;
    this.wantArrival = this.wantWide !== null || this.wantMax !== null;
    if (p.stand?.kind === 'hangar') this.wantHangar = false;
    this.onEvent({ t: this.time, kind: 'spawn', plane: p });
  }
  /** Puts an aircraft in the air, on its way to a runway. */
  private approach(p: Plane, way: ArrivalWay) {
    p.way = way;
    // nobody arrives exactly on the ideal path, and the air is never quite still
    const either = () => (this.random() < 0.5 ? -1 : 1);
    const gusts = [5200 + 1800 * this.random(), 2200 + 1500 * this.random()].map((at) => ({ at, push: either() * (1.2 + 1.6 * this.random()), seconds: 4 + 4 * this.random() }));
    p.startApproach(arrivalRoute(way, p.spec, p.stand ?? (p.pad ? null : this.anyStand(p.spec)), p.pad), APPROACH_DISTANCE, either() * (0.1 + 0.6 * this.random()), gusts);
    this.lastLanding.set(ARRIVALS[way].runway, this.time);
  }
  /** A stand for the shape of a route only, as long as none is free. */
  private anyStand(spec: Spec) { return STANDS.find((s) => s.kind === spec.stand)!; }
  private claimAt(p: Plane) { return p.failed ? CLEAR_FOR_EMERGENCY : CLAIM_AT; }
  /** Nobody has been on the loop for a while. */
  private get loopDue() { return this.o.loopEvery > 0 && this.time - this.lastLoop > this.o.loopEvery; }
  /** This landing from the right rolls past the exits and turns round on the loop. Large aircraft need more runway to stop, so they do it more often. */
  private rollsOn(spec: Spec): boolean {
    const chance = this.random();
    if (this.owner.has('LP')) return false;
    return this.o.loopEvery ? this.loopDue || chance < (spec.small ? 0.15 : 0.5) : spec.small && chance < 0.15;
  }
  /** A free stand, or a turning circle to wait on while another aircraft is still at the stand. */
  private findStand(): { spec: Spec; stand: Stand | null; pad: PadId | null; waitingFor: Stand | null; livery?: LiveryId } | undefined {
    if (this.planes.some((q) => this.homeless(q))) return undefined; // the next free place is for somebody who is already in the air
    if (this.wantWide) {
      const gate = this.pick(STANDS.filter((s) => s.kind === 'passenger' && !this.owner.has(`S${s.id}`)));
      return gate && { spec: SPECS[this.wantWide.id], stand: gate, pad: null, waitingFor: null, livery: this.wantWide.livery }; // nobody else takes the next free place
    }
    if (this.wantMax) { const gate = this.pick(STANDS.filter((s) => s.kind === 'passenger' && !this.owner.has(`S${s.id}`))); return gate && { spec: SPECS[this.wantMax], stand: gate, pad: null, waitingFor: null }; }
    if (this.wantHangar || this.random() < this.o.maintenance) {
      const spec = SPECS[this.pick(this.o.fleet.filter((id) => !SPECS[id].wide)) ?? this.o.fleet[0]!], hangar = this.freeHangar(spec); // the widest types do not fit into them
      if (hangar) return { spec, stand: hangar, pad: null, waitingFor: null };
    }
    const free = STANDS.filter((s) => !this.owner.has(`S${s.id}`) && this.specFor(s.kind));
    if (!free.length || this.random() < 0.4) {
      const spec = SPECS[this.o.fleet[0]!];
      for (const pad of spec.small ? PAD_IDS : []) {
        if (this.owner.has(pad)) continue;
        const taken = standsBeyond(pad, this.dir, 'passenger').filter((s) => this.planes.some((p) => p.phase === 'parked' && !p.failed && p.stand === s) && !this.planes.some((p) => p.waitingFor === s));
        const waitingFor = this.pick(taken);
        if (waitingFor) return { spec, stand: null, pad, waitingFor };
      }
    }
    const stand = this.pick(free);
    return stand && { spec: this.specFor(stand.kind)!, stand, pad: null, waitingFor: null };
  }
  /** Explains a landing that had to be called off, for the checks. */
  blocked: string[] = [];
  private why(p: Plane) {
    const r = p.route!;
    for (const e of r.entries.slice(0, r.stops[0]!.first)) {
      const h = this.planes.find((q) => q.id === this.owner.get(e.block));
      if (h) this.blocked.push(`${p.way}: ${e.block} held by ${h.phase} ${h.way} at ${h.x.toFixed(0)},${h.z.toFixed(0)} next runway ${h.route?.stops[h.nextStop]?.runway} waited ${h.waited.toFixed(0)}`);
    }
  }
  private goAround(p: Plane, reason: string) {
    p.reason = reason; p.whites = null; p.nudge = 0;
    const { stand } = p;
    this.drop(p);
    p.stand = null; p.pad = null; p.waitingFor = null; p.returning = false;
    // once round the airport for a second try, unless the wind has turned or somebody else is already up there
    const back = !!p.failed || (!this.turningTo && !this.planes.some((q) => q !== p && q.returning && q.route!.runway === 3));
    if (back) { if (stand && !this.owner.has(`S${stand.id}`)) { p.stand = stand; this.owner.set(`S${stand.id}`, p.id); } this.comeBack(p, !!p.failed); p.enter('go-around'); this.onEvent({ t: this.time, kind: 'go-around', plane: p }); this.onEvent({ t: this.time, kind: 'circuit', plane: p }); return; }
    const r = p.route!, end = p.dir * 13000;
    const z = r.track.pz(p.s), x0 = -p.dir * 14000;
    p.route = { ...r, track: new Track([[x0, z], [end, z]], () => 99), entries: [], stops: [] };
    p.enter('go-around');
    this.onEvent({ t: this.time, kind: 'go-around', plane: p });
  }

  /** Sends an aircraft that is in the air already on a circuit and back to land: on runway 3, which has the most room beside it, or in an emergency on runway 1. */
  private comeBack(p: Plane, emergency: boolean) {
    const d = p.dir, way: ArrivalWay = emergency ? (d === 1 ? 'E1' : 'W1') : d === 1 ? 'E3' : 'W3', n = p.noseWheel;
    p.way = way; p.pad = null; p.waitingFor = null;
    if (!p.stand) this.findPlace(p);
    // somebody who has just taken off from runway 3 climbs much higher; a few kilometres further on there is nothing in the way
    const busy = !emergency && this.planes.some((q) => q !== p && q.route?.runway === 3 && (q.phase === 'take-off' || (q.phase === 'climb' && q.x * d < 7000)));
    p.startCircuit(circuitRoute(this.homeward(p), [n.x, n.z], d * Math.max(emergency ? 4300 : busy ? 6500 : 3500, d * n.x + 1300), emergency ? 1900 : 1500));
  }
  private homeward(p: Plane) { return arrivalRoute(p.way as ArrivalWay, p.spec, p.stand ?? (p.pad ? null : this.anyStand(p.spec)), p.pad); }
  /** It flies a circuit, or stands on the runway after an emergency, and has no place to go yet. */
  private homeless(p: Plane) { return !p.stand && !p.pad && (p.returning || (!!p.route && p.route.haltS !== undefined)); }
  /** Looks for a gate for such an aircraft, or for a turning circle to wait on. */
  private findPlace(p: Plane) {
    const stand = this.pick(STANDS.filter((s) => s.kind === p.spec.stand && suits(s, p) && !this.owner.has(`S${s.id}`)));
    if (stand) { p.stand = stand; this.owner.set(`S${stand.id}`, p.id); }
    else if (p.spec.small && p.eta < 100) for (const pad of PAD_IDS) {
      const next = this.owner.has(pad) ? undefined : standsBeyond(pad, this.dir, 'passenger').find((s) => this.planes.some((q) => q.phase === 'parked' && q.stand === s && !q.failed) && !this.planes.some((q) => q.waitingFor === s));
      if (next) { p.pad = pad; p.waitingFor = next; this.owner.set(pad, p.id); break; }
    }
    if (!p.stand && !p.pad) { if (Math.floor(this.time * 4) % 160 === 0) this.requestDeparture(); return; }
    if (!p.route || (!p.returning && p.route.haltS === undefined)) return;
    const c = p.route.circuit;
    if (c) p.route.circuit = { ...c, base: this.homeward(p) }; else if (this.homeward(p).runway === p.route.runway && p.phase !== 'climb') p.route = this.homeward(p);
  }
  /** Somebody turns across the end of this runway right now, so nobody may take off from it. */
  private crossed(p: Plane) { return p.route!.runway === 3 && this.planes.some((q) => q.returning && q.phase !== 'approach' && q.route!.circuit?.south && q.z < 1500 && q.x * q.dir > -500); }

  // ---- departures
  private departures() {
    if (this.rush) this.waves();
    // an aircraft waiting on a turning circle gets its stand as soon as it is free; the one still there is asked to leave
    for (const w of this.planes) {
      if (!w.waitingFor) continue;
      if (!this.owner.has(`S${w.waitingFor.id}`)) { this.assign(w, w.waitingFor); continue; }
      const there = this.planes.find((p) => p.phase === 'parked' && p.stand === w.waitingFor);
      if (there && w.phase === 'circling') there.turnaround = Math.min(there.turnaround, there.phaseTime);
    }
    for (const p of this.planes) {
      if (p.phase === 'start-up' && p.phaseTime > 11) { p.enter(p.way === 'move' ? 'taxi-in' : 'taxi-out'); p.waited = 0; }
      if (p.phase === 'tow-in') this.tugOf(p.stand!).call(p);
      if (p.phase === 'line-up' && p.v === 0 && p.phaseTime > 4 && p.waited > 2.5 && !this.crossed(p)) p.enter('take-off');
    }
    // whoever has been ready for the longest goes first; what they need is kept free for them
    const late = (p: Plane) => (p === this.first ? 1e6 : p.phaseTime - p.turnaround), ready = this.planes.filter((p) => p.phase === 'parked' && late(p) >= 0).sort((a, b) => late(b) - late(a) || a.id - b.id), kept = new Set<string>();
    let queue = 0;
    for (const p of ready) {
      // somebody is coming for this stand: stay until they are on the turning circle, then go at once
      const next = this.planes.find((w) => w.waitingFor === p.stand);
      if (next && next.phase !== 'circling') { if (next.phase === 'taxi-in') this.crewOf(p.stand!)?.pack(); continue; } // the crew clears up meanwhile
      if ((this.turningTo || (this.rush && !this.wave.out && p.stand?.kind !== 'hangar')) && !next) continue;
      if (!next && p !== this.first && this.planes.filter((q) => q.way && q.way in DEPARTURES && !this.away(q)).length >= (this.rush ? 6 : 4)) continue;
      // first the crew clears the stand
      const crew = this.crewOf(p.stand!);
      if (crew && !crew.clear) { if (next || queue < 2) crew.pack(); queue++; continue; }
      queue++;
      const needs = this.push(p, kept);
      if (needs && late(p) > 60) for (const b of needs) kept.add(b);
    }
  }
  /** Gives a waiting aircraft its stand; its route is the same up to where it is now. */
  private assign(p: Plane, stand: Stand) {
    p.stand = stand; p.waitingFor = null;
    this.owner.set(`S${stand.id}`, p.id);
    const old = p.route!, got = this.got.get(p);
    // straight to the stand if the aircraft has not yet been cleared for the part of the lane beside the circle
    let beside = old.entries.findIndex((e) => e.block === p.pad); while (!old.entries[beside]!.block.startsWith('L')) beside--;
    if (!got || (p.phase === 'taxi-in' && !got[beside] && !got.some((g, i) => g && i > beside))) { this.owner.delete(p.pad!); p.pad = null; }
    this.reroute(p, arrivalRoute(p.way as ArrivalWay, p.spec, stand, p.pad), old);
  }
  /** Swaps to a route that is identical so far, and keeps the clearances already given. */
  private reroute(p: Plane, next: Route, old: Route) {
    const got = this.got.get(p);
    const clearedTo = p.nextStop < old.stops.length ? old.stops[p.nextStop]!.s : old.endS;
    p.route = next;
    p.nextStop = next.stops.findIndex((s) => s.s >= clearedTo - 0.5);
    if (p.nextStop < 0) p.nextStop = next.stops.length;
    if (got) {
      const limit = next.stops[p.nextStop]?.first ?? next.entries.length;
      this.got.set(p, next.entries.map((e, i) => i < limit && this.owner.get(e.block) === p.id && e.b + tailLength(p.spec) > p.s));
    }
  }
  /** Starts the pushback if the way is free. Otherwise returns the blocks it needs. */
  private push(p: Plane, kept: ReadonlySet<string>): ReadonlySet<string> | undefined {
    const stand = p.stand!, plan = this.plan(p, stand);
    if (!plan) return undefined;
    const { route, way, to } = plan, path = pushbackPath(stand, this.dir, p.spec), half = p.spec.span / 2 + 4;
    // the blocks that the swinging tail and wings pass through
    const tail = path.endX + this.dir * (p.spec.length - p.spec.overhang - p.spec.wheelbase + 6), nose = path.endX - this.dir * p.spec.wheelbase;
    const blocks = new Set<string>(stand.way ? ['HG'] : []); if (this.wanted) kept = new Set([...kept, this.wanted]);
    for (let x = Math.min(stand.x - half, tail, nose); x <= Math.max(stand.x + half, tail, nose); x += 5) { const b = blockAt(x, path.z); if (b) blocks.add(b); }
    route.entries.forEach((e, i) => { if (i < (route.stops[0]?.first ?? 0)) blocks.add(e.block); });
    if (p.spec.wide) for (const b of [...blocks]) if (ROUND[b]) blocks.add(ROUND[b]!); // its wings reach over the edge of the turning circles
    if ([...blocks].some((b) => this.owner.has(b))) return blocks;
    if ([...blocks].some((b) => kept.has(b))) return undefined;
    // arrivals about to use the lane go first
    if (this.planes.some((q) => q.phase === 'taxi-in' && q.route && this.got.has(q) && q.route.entries.some((e, i) => !this.got.get(q)![i] && blocks.has(e.block) && e.a > q.s && e.a - q.s < 260))) return blocks;
    for (const b of blocks) this.owner.set(b, p.id);
    if (to) { this.owner.set(`S${to.id}`, p.id); if (to.kind === 'hangar') this.wantHangar = false; }
    p.way = way; p.destination = to; if (p === this.first) this.first = null;
    if (way === 'E2-off') this.lastLoop = this.time;
    if (!to) p.flight = this.number(p.livery, p.spec);
    this.pushed.set(p, { route, startS: route.startS, blocks });
    this.tugOf(stand).call(p);
    p.startPush(this.dir, new Track([[p.x, p.z], ...path.points.slice(1)], (x, z) => (Math.abs(z - path.z) < 40 || (stand.way && z < -440 && x < -850) ? 2.1 : 3.2), 0.25));
    this.onEvent({ t: this.time, kind: to ? 'move' : 'pushback', plane: p });
    return undefined;
  }
  /** What an aircraft does next: a flight, or a trip between its gate and a hangar. */
  private plan(p: Plane, stand: Stand): { route: OutRoute; way: DepartureWay | 'move'; to: Stand | null } | undefined {
    if (p.failed && !stand.way) {
      // with a broken engine it can only go to a hangar. If that takes too long, the mechanics come to the gate
      const to = this.dir === 1 ? this.freeHangar(p.spec) : undefined;
      if (to) return { route: moveRoute(stand, to, this.dir, p.spec), way: 'move', to };
      if (p.phaseTime < REPAIR) return undefined;
    }
    p.failed = 0;
    if (stand.way && this.dir === -1) {
      // taxiway A leads back to the gates now
      const kind = p.spec.stand, to = this.pick(STANDS.filter((s) => s.kind === kind && suits(s, p) && !this.owner.has(`S${s.id}`)));
      return to && { route: moveRoute(stand, to, this.dir, p.spec), way: 'move', to };
    }
    if (!stand.way && this.dir === 1 && p !== this.first && !this.planes.some((w) => w.waitingFor === stand) && (this.wantHangar || this.random() < this.o.maintenance)) {
      const to = this.freeHangar(p.spec);
      if (to) return { route: moveRoute(stand, to, this.dir, p.spec), way: 'move', to };
    }
    const ways = (Object.keys(DEPARTURES) as DepartureWay[]).filter((w) => {
      const d = DEPARTURES[w];
      if (d.dir !== this.dir || (stand.kind === 'cargo' && !d.cargo) || (!p.spec.small && !d.wide) || (stand.way && w !== 'E1-off') || (w === 'E2-off' && !this.o.loopEvery) || (p === this.first && d.runway !== 1)) return false;
      return d.runway === 1 || this.planes.filter((q) => q.way === w && !this.away(q)).length < 1;
    });
    const way = this.loopDue && ways.includes('E2-off') ? 'E2-off' : this.pick(ways);
    return way && { route: departureRoute(way, p.spec, stand), way, to: null };
  }
  private pushed = new Map<Plane, { route: Route; startS: number; blocks: Set<string> }>();

  // ---- clearances
  private clearances() {
    const movers = this.planes.filter((p) => p.route && this.got.has(p) && p.nextStop < p.route.stops.length && !this.away(p));
    const isArrival = (p: Plane) => (p.way! in ARRIVALS ? 0 : 1);
    movers.sort((a, b) => isArrival(a) - isArrival(b) || b.waited - a.waited || a.id - b.id);
    for (const p of movers) {
      if (p.phase === 'start-up') continue;
      const r = p.route!, stop = r.stops[p.nextStop]!;
      if (stop.halt && (!p.inspected || this.homeless(p))) continue; // the fire crew decides
      if (stop.s - p.s > Math.min(p.v ** 2 / 1.1, 170) + 45) continue; // ask in time to roll through without braking
      // reserve up to the next stop; go further at once if that keeps a landing's way out clear
      for (let k = p.nextStop; k < Math.min(p.nextStop + 3, r.stops.length); k++) {
        const upTo = r.stops[k + 1]?.first ?? r.entries.length;
        if (!this.canTake(p, stop.first, upTo, k + 1)) continue;
        this.take(p, stop.first, upTo);
        p.nextStop = k + 1;
        if (p.phase === 'circling') p.enter('taxi-in');
        if (p.way! in DEPARTURES && stop.runway === r.runway && p.nextStop >= r.stops.length) p.enter('line-up');
        break;
      }
    }
  }
  /** Checks entries [from, to) of the route: free, and not needed by a landing before this aircraft is through. */
  private canTake(p: Plane, from: number, to: number, nextStop: number): boolean {
    const r = p.route!, tail = tailLength(p.spec) + 6;
    const end = r.stops[nextStop]?.s ?? Infinity;
    for (let i = from; i < to; i++) {
      const e = r.entries[i]!, holder = this.owner.get(e.block);
      if (holder !== undefined && holder !== p.id) return false;
      if (e.block === this.wanted && holder === undefined) return false;
      if (p.phase === 'approach') continue;
      const leaves = end - tail > e.b;
      const off = p.way! in DEPARTURES && isRunway(e.block) && Number(e.block[1]) === r.runway && i === r.entries.length - 1;
      if (off && this.crossed(p)) return false;
      const time = off
        ? TAKEOFF_TIME : travelTime(p, e.b + tail) + (leaves ? 0 : 100);
      for (const q of this.planes) {
        if (q === p || (q.phase !== 'approach' && !q.returning) || this.got.has(q)) continue;
        const first = q.route!.stops[0]!.first;
        if (q.eta - this.claimAt(q) - (q.failed ? 45 : 0) < time && q.route!.entries.some((n, j) => j < first && n.block === e.block)) return false;
      }
    }
    return true;
  }
  private take(p: Plane, from: number, to: number) {
    const r = p.route!, got = this.got.get(p) ?? this.got.set(p, r.entries.map(() => false)).get(p)!;
    for (let i = from; i < to; i++) { this.owner.set(r.entries[i]!.block, p.id); got[i] = true; }
  }
  /** Frees every block that the tail has left. */
  private release(p: Plane) {
    const r = p.route!, got = this.got.get(p)!, tail = tailLength(p.spec) + 5;
    for (let i = 0; i < got.length; i++) {
      if (!got[i]) continue;
      const e = r.entries[i]!, flown = p.phase === 'climb' && isRunway(e.block) && (p.y > 90 || Math.abs(p.x) > 1330);
      if (p.s - tail <= e.b && !flown) continue;
      got[i] = false;
      if (!r.entries.some((q, j) => got[j] && q.block === e.block)) this.owner.delete(e.block);
    }
    if (p.phase === 'climb' && !got.some((g) => g)) this.got.delete(p);
  }
  /** Gives back everything an aircraft holds. */
  private drop(p: Plane) {
    for (const [b, id] of this.owner) if (id === p.id) this.owner.delete(b);
    this.got.delete(p);
  }

  // ---- phase changes
  private changed(p: Plane, before: Phase) {
    if (p.phase === 'rollout') { p.returning = false; this.onEvent({ t: this.time, kind: 'touchdown', plane: p, x: p.x, z: p.z }); }
    // no other landing appears on this runway for as long as after any other approach
    if (p.phase === 'approach' && before === 'circuit') this.lastLanding.set(p.route!.runway, this.time - (APPROACH_DISTANCE - HAND_OVER) / p.v);
    if (p.phase === 'climb') this.onEvent({ t: this.time, kind: 'lift-off', plane: p, x: p.x, z: p.z });
    if (p.phase === 'start-up' && before === 'pushback') {
      // the tug lets go: the stand is free and the aircraft follows the taxi lines from here
      const { route, startS, blocks } = this.pushed.get(p)!;
      this.pushed.delete(p);
      this.owner.delete(`S${p.stand!.id}`);
      p.stand = p.destination; p.destination = null; p.hooked = false;
      p.startTaxi(route, startS);
      const first = route.stops[0]?.first ?? route.entries.length;
      this.got.set(p, route.entries.map((_, i) => i < first));
      for (const b of blocks) if (!route.entries.some((e, i) => i < first && e.block === b)) this.owner.delete(b);
    }
  }
  /** An arrival that has stopped: on its stand, on a turning circle, or just waiting for others. */
  private arrived(p: Plane) {
    if (p.s < p.route!.endS - 1.5) return;
    if (p.stand) {
      const stand = p.stand;
      this.drop(p);
      this.owner.set(`S${stand.id}`, p.id);
      p.way = null; p.pad = null; p.route = null;
      p.enter('parked');
      p.turnaround = (p.failed ? 100 : this.rush ? RUSH_TURNAROUND : this.o.turnaround) * (0.6 + 0.8 * this.random()) * (stand.way ? 2.4 : 1); // maintenance takes longer
      this.crewOf(stand)?.serve(p.spec);
      this.onEvent({ t: this.time, kind: stand.way ? 'hangar' : 'parked', plane: p });
    } else { p.enter('circling'); this.onEvent({ t: this.time, kind: 'circle', plane: p }); }
  }
  /** Removes aircraft that have flown out of sight. */
  private leaving(p: Plane) {
    if (Math.abs(p.x) < 11500 && p.y < 1700) return;
    this.drop(p);
    p.enter('gone');
    this.onEvent({ t: this.time, kind: 'gone', plane: p });
  }
}

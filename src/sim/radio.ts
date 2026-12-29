/**
 * The tower and ground radio. It only listens to the simulation: every sentence belongs to something that really happens, and is worked out
 * at the moment it is spoken, so nobody hears a clearance that is out of date. One frequency carries one conversation at a time; what matters
 * most goes first, and what has become too late is left out.
 */
import { callsign, isHeavy } from './callsigns';
import type { Phase, Plane } from './plane';
import { ATC, PILOT, crossingAt, voiceOf, windAt, type Part, type Voice } from './phrases';
import { ARRIVALS, DEPARTURES, type ArrivalWay, type DepartureWay, type RunwayId } from './routes';
import { AIRLINES } from './specs';
import type { Traffic } from './traffic';

/** One transmission: somebody presses the button, speaks, and lets go. */
export interface Say { voice: Voice; /** Tower, Ground, or the name of the flight. */ from: string; parts: Part[] }
export type Topic = 'check-in' | 'land' | 'go-around' | 'circuit' | 'mayday' | 'souls' | 'stopped' | 'no-fire' | 'exit' | 'cross' | 'in' | 'gate' | 'push' | 'taxi' | 'hold' | 'take-off' | 'departure' | 'wind';
export interface Exchange { topic: Topic; plane: Plane | null; says: Say[] }
interface Waiting { topic: Topic; plane: Plane | null; weight: number; /** Seconds of the simulation. */ until: number; make: () => Say[] | null }
interface Seen { phase: Phase; next: number; landing: boolean; crossed: boolean; done: Set<Topic> }

/** Below this weight it is small talk, and waits for a quiet moment. */
const SMALL_TALK = 6;
const isArrival = (p: Plane) => !!p.way && p.way in ARRIVALS, isDeparture = (p: Plane) => !!p.way && p.way in DEPARTURES;

export class Radio {
  private readonly seen = new Map<Plane, Seen>();
  private waiting: Waiting[] = [];
  private turning: number | null;
  private first = true;
  constructor(private readonly sim: Traffic) { this.turning = sim.turningTo; }

  private name(p: Plane) { return callsign(p.livery, Number(p.flight.slice(AIRLINES[p.livery].code.length)), isHeavy(p.spec.id)); }
  private pilot(p: Plane, ...parts: (Part | 'end' | 'me')[]): Say {
    const { say, show } = this.name(p);
    return { voice: voiceOf(Number(p.flight.slice(AIRLINES[p.livery].code.length))), from: show, parts: parts.map((q) => (q === 'end' ? { say: `${say}.`, show: `${show}.` } : q === 'me' ? { say: `${say},`, show: `${show},` } : q)) };
  }
  private control(voice: 'tower' | 'ground', p: Plane | null, ...parts: (Part | null)[]): Say {
    const n = p && this.name(p);
    return { voice, from: voice === 'tower' ? 'Tower' : 'Ground', parts: [...(n ? [{ say: `${n.say},`, show: `${n.show},` }] : []), ...parts.filter((q) => !!q)] };
  }
  private ask(topic: Topic, plane: Plane | null, weight: number, seconds: number, make: () => Say[] | null) { this.waiting.push({ topic, plane, weight, until: this.sim.time + seconds, make }); }
  private forget(p: Plane, ...topics: Topic[]) { this.waiting = this.waiting.filter((w) => w.plane !== p || (topics.length > 0 && !topics.includes(w.topic))); }

  /** Looks at what has changed since the last call. To be called after every few steps of the simulation. */
  listen() {
    const { sim } = this;
    if (sim.turningTo !== this.turning) {
      this.turning = sim.turningTo;
      const to = sim.turningTo;
      this.waiting = this.waiting.filter((w) => w.topic !== 'wind');
      if (to) this.ask('wind', null, 11, 40, () => (sim.turningTo === to ? [this.control('tower', null, ATC.attention, ATC.windNow(windAt(to, sim.time)), ATC.change(to))] : null));
    }
    for (const p of sim.planes) {
      const landing = sim.clearedToLand(p), old = this.seen.get(p);
      if (!old) {
        this.seen.set(p, { phase: p.phase, next: p.nextStop, landing, crossed: false, done: new Set() });
        // what was going on before anybody listened needs no words any more
        if (!this.first && p.phase === 'approach') this.checkIn(p); else if (p.phase === 'approach' && !landing && p.eta > 45) this.checkIn(p);
        continue;
      }
      if (landing && !old.landing) this.land(p);
      if (p.failed && p.returning && !old.done.has('mayday') && sim.scenario?.star === p && sim.scenario.called) { old.done.add('mayday'); this.mayday(p); }
      if (p.failed && p.phase === 'circuit' && p.phaseTime > 40 && !old.done.has('souls')) { old.done.add('souls'); this.souls(p); }
      if (p.phase !== old.phase) this.changed(p, old);
      if (p.phase === 'rollout' && p.phaseTime > 4 && !old.done.has('exit')) { old.done.add('exit'); this.exit(p); }
      if (p.nextStop > old.next && p.route) this.crossings(p, old, old.next, p.nextStop);
      // the last runway is behind the aircraft
      if (old.crossed && !old.done.has('in') && p.phase === 'taxi-in' && p.z < -75) { old.done.add('in'); this.inbound(p); }
      if (p.phase === 'taxi-out' && p.waited > 1.2 && !old.done.has('hold') && this.atOwnRunway(p)) { old.done.add('hold'); this.holding(p); }
      if (p.phase === 'climb' && p.y > 260 && !old.done.has('departure')) { old.done.add('departure'); this.goodbye(p); }
      old.phase = p.phase; old.next = p.nextStop; old.landing = landing;
    }
    if (this.seen.size > sim.planes.length) for (const p of this.seen.keys()) if (!sim.planes.includes(p)) { this.seen.delete(p); this.forget(p); }
    this.first = false;
  }

  /** Time has jumped: nobody talks about what happened meanwhile. */
  skip() { this.waiting = []; for (const p of this.sim.planes) { const s = this.seen.get(p); if (s) { s.phase = p.phase; s.next = p.nextStop; s.landing = this.sim.clearedToLand(p); s.done.add('exit').add('hold').add('departure'); if (p.failed && this.sim.scenario?.called) s.done.add('mayday'); if (p.failed && p.phase !== 'climb') s.done.add('souls'); } } }

  /** The next conversation, or null for silence. `focus` is the aircraft in the picture, `quiet` how many seconds nobody has spoken, `least` leaves out what matters less. */
  next(focus: Plane | null, quiet: number, least = 0): Exchange | null {
    const now = this.sim.time;
    this.waiting = this.waiting.filter((w) => w.until > now);
    // a landing is about to need its clearance: the frequency stays free for it
    const soon = this.sim.planes.some((p) => p.phase === 'approach' && p.eta < 38 && !this.sim.clearedToLand(p));
    // and shortly before a landing is called off, or birds are near, nobody begins a long conversation
    const c = this.sim.scenario, hush = c?.step === 'near' && !!c.star && (c.kind === 'go-around' ? c.star.phase === 'approach' && c.star.eta < 24 : c.star.phase === 'take-off' || c.star.phase === 'climb');
    if (hush || (c?.step === 'event' && c.kind === 'bird-strike' && !c.called)) least = Math.max(least, 18);
    const value = (w: Waiting) => w.weight + (w.plane && w.plane === focus ? 4 : 0);
    for (const w of [...this.waiting].sort((a, b) => value(b) - value(a) || a.until - b.until)) {
      if (w.weight < least || quiet < (w.weight >= 15 ? 0 : value(w) >= SMALL_TALK ? 2 : 5) || (soon && w.weight < 11)) continue;
      this.waiting = this.waiting.filter((x) => x !== w);
      const says = w.make();
      if (says) return { topic: w.topic, plane: w.plane, says };
    }
    return null;
  }

  // ---- arrivals
  private runway(p: Plane): RunwayId { return p.route!.runway; }
  private checkIn(p: Plane) {
    this.ask('check-in', p, 5, 30, () => {
      if (p.phase !== 'approach' || this.sim.clearedToLand(p) || p.eta < 34) return null;
      const r = this.runway(p), far = p.eta > 85;
      return [this.pilot(p, PILOT.tower, 'me', ...(far ? [PILOT.final] : []), PILOT.runway(r, p.dir)), this.control('tower', p, ATC.runway(r, p.dir), ATC.continue), this.pilot(p, PILOT.continue, 'end')];
    });
  }
  private land(p: Plane) {
    this.forget(p, 'check-in');
    this.ask('land', p, 20, 18, () => {
      if (!this.sim.clearedToLand(p) || p.y < 12) return null;
      const r = this.runway(p), hurry = p.eta < 14; // no time for the wind any more
      return [this.control('tower', p, hurry ? null : ATC.wind(windAt(p.dir, this.sim.time)), ATC.runway(r, p.dir), ATC.land, p.failed && this.sim.rescue.state === 'standby' ? ATC.standing : null), this.pilot(p, PILOT.land(r, p.dir), 'end')];
    });
  }

  // ---- an emergency
  /** First they fly the aircraft, then they call. Everything else has to wait. */
  private mayday(p: Plane) {
    this.forget(p);
    this.ask('mayday', p, 60, 45, () => (p.failed && p.returning && p.phase !== 'approach' ? [this.pilot(p, PILOT.mayday, 'me', PILOT.birds(p.failed), PILOT.comingBack), this.control('tower', p, ATC.onTheWay, ATC.traffic(p.way as 'E1' | 'W1')), this.pilot(p, PILOT.traffic(p.way as 'E1' | 'W1'), 'end')] : null));
  }
  private souls(p: Plane) { this.ask('souls', p, 16, 60, () => (p.phase === 'circuit' ? [this.control('tower', p, ATC.souls), this.pilot(p, PILOT.souls(p.spec.small), PILOT.fuel, 'end')] : null)); }
  private exit(p: Plane) {
    const way = p.way as ArrivalWay;
    this.ask('exit', p, 9, 16, () => {
      const next = p.route?.stops.slice(p.nextStop).find((s) => s.runway); // the next runway in the way
      if ((p.phase !== 'rollout' && p.phase !== 'taxi-in') || !next?.runway) return null;
      return [this.control('tower', p, ATC.exit(way), ATC.holdShort(next.runway, p.dir)), this.pilot(p, PILOT.exit(way), PILOT.holdShort(next.runway, p.dir), 'end')];
    });
  }
  private inbound(p: Plane) {
    this.ask('in', p, 4, 25, () => {
      if (p.phase !== 'taxi-in' || !p.route) return null;
      const s = p.stand ?? p.waitingFor;
      if (!s) return null;
      const call = this.pilot(p, PILOT.groundCall, 'me', PILOT.clear(1, p.dir));
      if (p.stand && !p.pad) return [call, this.control('ground', p, ATC.taxiTo(s)), this.pilot(p, PILOT.to(s), 'end')];
      return [call, this.control('ground', p, ATC.toPad, ATC.occupied(s)), this.pilot(p, PILOT.toPad, 'end')];
    });
  }

  // ---- crossing runways, and the clearance for take-off
  private crossings(p: Plane, old: Seen, from: number, to: number) {
    const way = p.route!.runway, passed = p.route!.stops.slice(from, to), stops = passed.filter((s) => s.runway && !(isDeparture(p) && s.runway === way)), own = isArrival(p) ? p.route!.runway : 0;
    // back along its own runway to the loop, from where it takes off later
    if (isDeparture(p) && to < p.route!.stops.length && passed.some((s) => s.runway === way)) {
      this.forget(p, 'hold'); old.done.delete('hold');
      this.ask('cross', p, 12, 14, () => (p.phase === 'taxi-out' ? [this.control('tower', p, ATC.backTaxiOut, ATC.holdShort(way, p.dir)), this.pilot(p, PILOT.backTaxiOut, PILOT.holdShort(way, p.dir), 'end')] : null));
    }
    if (!stops.length || !(isArrival(p) || isDeparture(p))) return;
    if (stops.some((s) => s.runway === own)) { this.forget(p, 'exit'); this.ask('cross', p, 10, 14, () => (p.phase === 'taxi-in' ? [this.control('tower', p, ATC.backTaxi), this.pilot(p, PILOT.backTaxi, 'end')] : null)); return; }
    const over = stops.map((s) => ({ id: s.runway as RunwayId, at: crossingAt(p.route!.track.px(s.s)) })), last = isArrival(p) && over[over.length - 1]!.id === 1;
    if (last) old.crossed = true;
    const turnOff = !old.done.has('exit') || this.waiting.some((w) => w.plane === p && w.topic === 'exit');
    if (turnOff) { old.done.add('exit'); this.forget(p, 'exit'); }
    this.ask('cross', p, 12, 14, () => {
      if (p.phase !== 'taxi-in' && p.phase !== 'taxi-out' && p.phase !== 'rollout') return null;
      const who = isArrival(p) ? 'tower' as const : 'ground' as const, off = turnOff && p.phase === 'rollout' ? p.way as ArrivalWay : null;
      return [
        this.control(who, p, off && ATC.exit(off), ...over.map((o, i) => ATC.cross(o.id, p.dir, o.at, last || i < over.length - 1)), last ? ATC.ground : null),
        this.pilot(p, ...(off ? [PILOT.exit(off)] : []), ...over.map((o) => PILOT.cross(o.id, p.dir)), ...(last ? [PILOT.ground] : []), 'end'),
      ];
    });
  }
  private atOwnRunway(p: Plane) { const s = p.route?.stops[p.nextStop]; return !!s && s.runway === p.route!.runway && s.s - p.s < 30; }
  private holding(p: Plane) {
    this.ask('hold', p, 7, 15, () => {
      if (p.phase !== 'taxi-out' || !this.atOwnRunway(p)) return null;
      const r = this.runway(p), final = this.sim.planes.some((q) => (q.phase === 'approach' || q.phase === 'flare') && q.route?.runway === r);
      return [this.pilot(p, PILOT.tower, 'me', PILOT.holding(r, p.dir), PILOT.ready), this.control('tower', p, ATC.holdShort(r, p.dir), final ? ATC.landing : null), this.pilot(p, PILOT.holding(r, p.dir), 'end')];
    });
  }

  // ---- everything that begins with a new phase
  private changed(p: Plane, old: Seen) {
    const s = p.stand;
    if (p.phase === 'parked') { this.forget(p); old.done.clear(); old.crossed = false; }
    else if (p.phase === 'pushback' && s) {
      const at = s, leaves = !p.destination;
      this.ask('push', p, 5, 18, () => {
        if (p.phase !== 'pushback') return null;
        const w = isDeparture(p) ? DEPARTURES[p.way as DepartureWay] : null;
        return [this.pilot(p, PILOT.groundCall, 'me', PILOT.at(at), PILOT.push), this.control('ground', p, ...(leaves && w ? [ATC.push, ATC.expect(w.runway, w.dir)] : [ATC.pushOnly])), this.pilot(p, PILOT.pushing, 'end')];
      });
    } else if (p.phase === 'start-up') {
      this.forget(p, 'push');
      this.ask('taxi', p, 5.5, 20, () => {
        if (p.phase !== 'start-up' && p.phase !== 'taxi-out' && p.phase !== 'taxi-in') return null;
        const call = this.pilot(p, PILOT.groundCall, 'me', PILOT.taxi);
        if (p.way === 'move') return p.stand && [call, this.control('ground', p, ATC.taxiTo(p.stand)), this.pilot(p, PILOT.to(p.stand), 'end')];
        const way = p.way as DepartureWay;
        return [call, this.control('ground', p, ATC.runwayAt(way), ATC.taxi(way), ATC.taxiHold(way)), this.pilot(p, ...PILOT.taxiing(way), 'end')];
      });
    } else if (p.phase === 'line-up') {
      this.forget(p);
      this.ask('take-off', p, 19, 22, () => {
        if (p.phase !== 'line-up' && !(p.phase === 'take-off' && p.phaseTime < 1.5)) return null;
        const r = this.runway(p), hurry = p.v < 0.1 && p.phaseTime > 6;
        return [this.control('tower', p, hurry ? null : ATC.wind(windAt(p.dir, this.sim.time)), ATC.runway(r, p.dir), ATC.takeOff), this.pilot(p, PILOT.takeOff(r, p.dir), 'end')];
      });
    } else if (p.phase === 'stopped' && p.failed) {
      const side = p.failed; this.forget(p, 'land');
      this.ask('stopped', p, 16, 25, () => (p.phase === 'stopped' ? [this.pilot(p, PILOT.tower, 'me', PILOT.look(side)), this.control('tower', p, ATC.withYou)] : null));
    } else if (p.phase === 'taxi-in' && old.phase === 'stopped') {
      this.forget(p, 'stopped'); old.crossed = true;
      this.ask('no-fire', p, 16, 40, () => (p.phase === 'taxi-in' ? [this.control('tower', p, ATC.noFire, ATC.exit(p.way as ArrivalWay), ATC.ground), this.pilot(p, PILOT.thanks, PILOT.exit(p.way as ArrivalWay), PILOT.ground, 'end')] : null));
    } else if (p.phase === 'circuit' && !p.failed) {
      const way = p.way as 'E3' | 'W3';
      this.ask('circuit', p, 13, 60, () => (p.phase === 'circuit' ? [this.control('tower', p, ATC.traffic(way)), this.pilot(p, PILOT.traffic(way), 'end')] : null));
    } else if (p.phase === 'go-around') {
      this.forget(p);
      const own = p.reason.startsWith('too'), busy = p.reason.startsWith('the runway');
      const up = p.returning ? ATC.climbLow : ATC.climb, back = p.returning ? PILOT.climbLow : PILOT.climb; // whoever leaves climbs higher
      this.ask('go-around', p, 25, 20, () => (p.phase !== 'go-around' && p.phase !== 'circuit' ? null : own
        ? [this.pilot(p, PILOT.tower, 'me', PILOT.goingAround), this.control('tower', p, ATC.roger, up), this.pilot(p, back, 'end')]
        : [this.control('tower', p, ATC.goAround, up, busy ? ATC.busy : null), this.pilot(p, PILOT.around, back, 'end')]));
    } else if (p.phase === 'taxi-in' && old.phase === 'circling' && s) {
      this.ask('gate', p, 5, 20, () => (p.phase === 'taxi-in' ? [this.control('ground', p, ATC.open(s)), this.pilot(p, PILOT.toGate, 'end')] : null));
    }
  }
  private goodbye(p: Plane) { this.ask('departure', p, 4, 20, () => (p.phase === 'climb' ? [this.control('tower', p, ATC.departure), this.pilot(p, PILOT.departure, 'end')] : null)); }
}

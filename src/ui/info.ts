import type { Crew } from '../sim/crew';
import type { Stand } from '../sim/layout';
import type { Plane, Phase } from '../sim/plane';
import { ARRIVALS, DEPARTURES, runwayOf, type ArrivalWay, type DepartureWay } from '../sim/routes';
import { AIRLINES, SPECS, type LiveryId } from '../sim/specs';
import type { Traffic } from '../sim/traffic';

const runwayName = (p: Plane): string => {
  const w = p.way && p.way !== 'move' && (p.way in ARRIVALS ? ARRIVALS[p.way as ArrivalWay] : DEPARTURES[p.way as DepartureWay]);
  if (!w) return '';
  const r = runwayOf(w.runway);
  return w.dir === 1 ? r.nameL : r.nameR;
};

const place = (s: Stand | null) => (!s ? '' : s.kind === 'hangar' ? `hangar ${s.id[1]}` : s.kind === 'cargo' ? `cargo stand ${s.id}` : `gate ${s.id}`);

/** What the ground crew is doing with a parked aircraft. */
export function serving(c: Crew | undefined, late = false): string {
  if (!c) return '';
  if (c.state === 'home') return late ? ', waiting for permission to leave' : '';
  if (c.state === 'pack') return c.clear ? ', waiting for permission to leave' : ', the ground crew is clearing the stand';
  return c.bridge && !c.docked ? ', the jet bridge is on its way to the door' : ', being unloaded and refuelled';
}

/** What an aircraft is doing, in plain words. */
export function doing(p: Plane, crew?: Crew): string {
  const waits = p.v < 0.05 && p.waited > 2, rw = runwayName(p), next = p.route?.stops[p.nextStop]?.runway;
  const text: Record<Phase, string> = {
    approach: `landing on runway ${rw}${p.failed ? ' with one engine' : ''}`, flare: `touching down on runway ${rw}`, rollout: 'braking', stopped: 'stopped on the runway, so that the fire crew can look at the engine',
    'taxi-in': waits ? (next ? 'waiting to cross a runway' : 'waiting for other traffic') : p.stand?.kind === 'hangar' ? `taxiing to ${place(p.stand)} for maintenance` : p.stand?.kind === 'cargo' ? `taxiing to cargo stand ${p.stand.id}` : p.stand ? `taxiing to gate ${p.stand.id}` : `taxiing to a turning circle, gate ${p.waitingFor?.id} is still taken`,
    'tow-in': p.hooked ? `being towed into ${place(p.stand)}` : `at the door of ${place(p.stand)}, waiting for the tug`,
    circling: `waiting on a turning circle for gate ${p.waitingFor?.id ?? p.stand?.id}`,
    parked: p.failed && p.stand?.kind !== 'hangar' ? `at gate ${p.stand?.id}, the damaged engine has to be repaired` : p.stand?.kind === 'hangar' ? `in ${place(p.stand)} for maintenance` : p.stand?.kind === 'cargo' ? `at cargo stand ${p.stand.id}${serving(crew, p.phaseTime > p.turnaround)}` : `at gate ${p.stand?.id}${serving(crew, p.phaseTime > p.turnaround)}`,
    pushback: p.hooked ? `being pushed back${p.destination ? `, next stop ${place(p.destination)}` : ''}` : 'waiting for the tug', 'start-up': 'starting engines',
    'taxi-out': waits ? (next ? 'waiting at a runway' : 'waiting for other traffic') : `taxiing to runway ${rw}`,
    'line-up': waits ? `ready on runway ${rw}` : `lining up on runway ${rw}`, 'take-off': `taking off from runway ${rw}`,
    climb: p.failed ? 'birds have hit an engine, climbing with the other one' : 'climbing away', 'go-around': `${p.returning ? 'going round for another try' : 'going round without landing'}: ${p.reason}`, gone: 'gone',
    circuit: p.failed ? `flying a circuit with one engine, to land on runway ${rw}` : `flying a circuit, to try again on runway ${rw}`,
  };
  return text[p.phase];
}

/** The meaning of the PAPI lights, by number of white lamps. */
export const PAPI_WORDS = ['Too low', 'A little low', 'Just right', 'A little high', 'Too high'] as const;

/** Everything the card about one aircraft says. Speed in knots and height in feet, as pilots read them. */
export interface Card { airline: LiveryId; name: string; flight: string; type: string; text: string; speed: string; height: string }
export function card(sim: Traffic, p: Plane): Card {
  const text = doing(p, sim.crews.find((c) => c.stand === p.stand));
  return {
    airline: p.livery, name: AIRLINES[p.livery].name, flight: p.flight, type: p.spec.name, text: text[0]!.toUpperCase() + text.slice(1),
    speed: `${Math.round(p.knots)} kt`, height: p.y > 1 ? `${(Math.round((p.y * 3.281) / 10) * 10).toLocaleString('en-US')} ft` : 'On the ground',
  };
}
const inAbout = (seconds: number) => { const m = Math.round(seconds / 60); return m < 1 ? 'in less than a minute' : m === 1 ? 'in about a minute' : `in about ${m} minutes`; };
/** What the special event the viewer has called is up to. */
export function story(sim: Traffic): string {
  const c = sim.scenario; if (!c) return '';
  if (c.step === 'soon') return 'Setting the scene';
  if (c.kind === 'rush-hour') {
    const n = sim.queue.length, coming = sim.planes.filter((p) => p.phase === 'approach' || p.phase === 'flare' || p.phase === 'circuit').length, taxi = sim.planes.filter((p) => (p.phase === 'taxi-in' || p.phase === 'taxi-out') && p.v > 0.05).length, parts = [n ? `${n} ${n === 1 ? 'waits' : 'wait'} to take off` : '', taxi ? `${taxi} ${taxi === 1 ? 'taxis' : 'taxi'}` : '', coming ? `${coming} ${coming === 1 ? 'comes' : 'come'} in to land` : ''].filter((s) => s);
    return `Rush hour with ${sim.planes.filter((p) => p.phase !== 'gone').length} aircraft${parts.length ? `: ${parts.join(', ')}` : ''}`;
  }
  const p = c.star!, name = p.flight;
  if (c.kind === 'go-around') switch (c.step) {
    case 'near': return `${name} is too close behind ${c.other?.flight ?? 'another landing'}`;
    case 'event': return p.reason.startsWith('the runway') && c.other ? `${c.other.flight} is still on the runway, so ${name} goes around` : `${name} goes around`;
    case 'circuit': return `${name} flies a circuit and tries again ${inAbout(p.eta)}`;
    case 'final': return `Second try for ${name}`;
    default: return `${name} has landed at the second try`;
  }
  switch (c.step) {
    case 'near': return sim.flock?.about(sim.time) ? 'Geese are flying towards the runway' : `${name} is about to take off`;
    case 'event': return `Birds have hit the ${p.failed < 0 ? 'left' : 'right'} engine of ${name}`;
    case 'circuit': return `${name} comes back with one engine and lands ${inAbout(p.eta)}`;
    case 'final': return sim.rescue.state === 'standby' ? 'The fire trucks are waiting beside the runway' : 'The fire trucks are on their way';
    case 'down': return `${name} has landed safely`;
    case 'stopped': return sim.rescue.state === 'there' ? 'The fire crew looks at the engine' : `${name} has stopped, and the fire trucks are coming`;
    default: return p.phase === 'parked' ? 'Everybody is safe' : `No fire: ${name} taxis to its gate`;
  }
}
/** Where the next team of the ground crew is going, for the view of its station. */
export function teams(sim: Traffic): string {
  const v = sim.yard.leaving, s = v && sim.crews[v.job]?.stand;
  if (!s) return 'The teams of the ground crew wait for the next aircraft';
  const p = sim.planes.find((q) => q.stand === s || q.waitingFor === s);
  return `A team ${v.state === 'board' ? 'gets into the van' : 'sets out'} for ${place(s)}${p && p.phase !== 'parked' ? `, to meet ${p.flight}` : ''}`;
}
/** What is worth knowing about the airport as a whole; empty when all is as usual. */
export function news(sim: Traffic): string[] {
  const out: string[] = [], left = sim.stillMoving.length, event = story(sim);
  if (event) out.push(event);
  if (sim.turningTo) out.push(`The wind has turned. ${left ? `${left} aircraft ${left === 1 ? 'finishes' : 'finish'} first, then traffic runs the other way` : 'Traffic now runs the other way'}`);
  if (sim.wantHangar) out.push('The next aircraft that can will go to a hangar');
  if (sim.wantWide) out.push(`${AIRLINES[sim.wantWide.livery].name}’s ${SPECS[sim.wantWide.id].name.replace('Boeing ', '')} has been called`);
  if (sim.wantMax) out.push(`A ${SPECS[sim.wantMax].name.replace('Boeing ', '')} has been called`);
  return out;
}

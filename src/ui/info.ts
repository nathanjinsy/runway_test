import type { Crew } from '../sim/crew';
import type { Stand } from '../sim/layout';
import type { Plane, Phase } from '../sim/plane';
import { ARRIVALS, DEPARTURES, runwayOf, type ArrivalWay, type DepartureWay } from '../sim/routes';
import { AIRLINES, type LiveryId } from '../sim/specs';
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
    approach: `landing on runway ${rw}`, flare: `touching down on runway ${rw}`, rollout: 'braking',
    'taxi-in': waits ? (next ? 'waiting to cross a runway' : 'waiting for other traffic') : p.stand?.kind === 'hangar' ? `taxiing to ${place(p.stand)} for maintenance` : p.stand?.kind === 'cargo' ? `taxiing to cargo stand ${p.stand.id}` : p.stand ? `taxiing to gate ${p.stand.id}` : `taxiing to a turning circle, gate ${p.waitingFor?.id} is still taken`,
    'tow-in': p.hooked ? `being towed into ${place(p.stand)}` : `at the door of ${place(p.stand)}, waiting for the tug`,
    circling: `waiting on a turning circle for gate ${p.waitingFor?.id ?? p.stand?.id}`,
    parked: p.stand?.kind === 'hangar' ? `in ${place(p.stand)} for maintenance` : p.stand?.kind === 'cargo' ? `at cargo stand ${p.stand.id}${serving(crew, p.phaseTime > p.turnaround)}` : `at gate ${p.stand?.id}${serving(crew, p.phaseTime > p.turnaround)}`,
    pushback: p.hooked ? `being pushed back${p.destination ? `, next stop ${place(p.destination)}` : ''}` : 'waiting for the tug', 'start-up': 'starting engines',
    'taxi-out': waits ? (next ? 'waiting at a runway' : 'waiting for other traffic') : `taxiing to runway ${rw}`,
    'line-up': waits ? `ready on runway ${rw}` : `lining up on runway ${rw}`, 'take-off': `taking off from runway ${rw}`,
    climb: 'climbing away', 'go-around': `going round without landing: ${p.reason}`, gone: 'gone',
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
/** What is worth knowing about the airport as a whole; empty when all is as usual. */
export function news(sim: Traffic): string[] {
  const out: string[] = [], left = sim.stillMoving.length;
  if (sim.turningTo) out.push(`The wind has turned. ${left ? `${left} aircraft ${left === 1 ? 'finishes' : 'finish'} first, then traffic runs the other way` : 'Traffic now runs the other way'}`);
  if (sim.wantHangar) out.push('The next aircraft that can will go to a hangar');
  if (sim.wantWide) out.push('American’s 787 has been called');
  return out;
}

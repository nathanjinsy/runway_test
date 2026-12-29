/**
 * The words of the radio, as controllers and pilots in the United States use them (FAA order 7110.65). A sentence is put together
 * from parts that end at a comma or a full stop, as people on the radio speak. Every part exists as a recording for every voice that needs it.
 */
import { ALL_CALLSIGNS, callsign } from './callsigns';
import { ARRIVALS, DEPARTURES, runwayOf, type ArrivalWay, type DepartureWay, type Dir, type RunwayId } from './routes';
import type { Stand } from './layout';

/** `say` is what the voice reads, `show` what the screen shows. */
export interface Part { say: string; show: string }
const part = (say: string, show = say): Part => ({ say, show });

const DIGITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'niner'];
const SIDE: Record<string, string> = { L: 'left', C: 'center', R: 'right' };
const LETTER: Record<string, string> = { A: 'Alpha', B: 'Bravo', C: 'Charlie', L: 'Lima', M: 'Mike', N: 'November', P: 'Papa', R: 'Romeo' };
const taxiway = (l: string) => LETTER[l[0]!]! + (l[1] ? ` ${DIGITS[Number(l[1])]}` : '');

/** The painted name of a runway: 09L for traffic to the right, 27R for traffic to the left. */
export const runwayName = (id: RunwayId, dir: Dir) => (dir === 1 ? runwayOf(id).nameL : runwayOf(id).nameR);
/** In the United States the zero is left out: 09L is "niner left". */
const rwy = (id: RunwayId, dir: Dir) => { const n = runwayName(id, dir); return `${n.slice(0, 2).replace(/^0/, '').split('').map((d) => DIGITS[Number(d)]).join(' ')} ${SIDE[n[2]!]}`; };

/** Where a landing leaves its runway, and where it crosses the others. */
export const EXITS: Record<ArrivalWay, string> = { E1: 'R', W1: 'A3', E2: 'R', E3: 'R', W2: 'B', 'W2-loop': 'L', W3: 'C' };
/** The way to the runway, and the runway entrance if it is not at the end. */
const TAXI: Record<DepartureWay, { via: readonly string[]; at?: string; hold?: RunwayId }> = {
  'E1-off': { via: ['A'] }, 'E1a-off': { via: ['A'], at: 'A2' }, 'E1b-off': { via: ['A'], at: 'A3' }, 'E2-off': { via: ['A', 'M', 'B'], hold: 1 }, 'E3-off': { via: ['A', 'M', 'C'], hold: 1 },
  'W1-off': { via: ['A', 'R'] }, 'W1p-off': { via: ['A'], at: 'P' }, 'W3-off': { via: ['A', 'R'], hold: 1 },
};
/** Letter of the taxiway that crosses a runway at this place. */
export const crossingAt = (x: number) => (x > 700 ? 'R' : x > 240 ? 'N' : 'M');

const stand = (s: Stand) => {
  const n = ONES[Number(s.id.slice(-1))]!;
  return s.kind === 'hangar' ? part(`hangar ${n}`, `hangar ${s.id[1]}`) : s.kind === 'cargo' ? part(`cargo stand ${n}`, `cargo stand ${s.id}`) : part(`gate ${n}`, `gate ${s.id}`);
};
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five'];

/** Direction and speed of the wind. It always blows roughly against the traffic, and is never quite the same. */
const WINDS: Record<Dir, readonly (readonly [number, number])[]> = { 1: [[90, 12], [80, 10], [100, 9], [110, 13]], [-1]: [[260, 12], [270, 10], [280, 9], [250, 13]] };
export const windAt = (dir: Dir, time: number) => WINDS[dir][Math.floor(time / 240) % 4]!;
const spell = (n: number, digits: number) => String(n).padStart(digits, '0').split('').map((d) => DIGITS[Number(d)]).join(' ');

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const both = (say: (r: string) => string, show = say) => (id: RunwayId, dir: Dir) => part(say(rwy(id, dir)), show(runwayName(id, dir)));

/** Which way an aircraft flies round the airport to land again: towards the runway from its left or its right side. */
export const CIRCUITS = { E1: 'left', W1: 'right', E3: 'right', W3: 'left' } as const;
type Back = keyof typeof CIRCUITS;
/** Pilots count the engines from the left. */
const ENGINE = { [-1]: ['one', '1'], 1: ['two', '2'] } as const;

/** What the two controllers say. */
export const ATC = {
  runway: both((r) => `runway ${r},`),
  wind: ([d, k]: readonly [number, number]) => part(`wind ${spell(d, 3)} at ${k < 10 ? DIGITS[k] : spell(k, 2)},`, `wind ${String(d).padStart(3, '0')} at ${k},`),
  continue: part('continue.'),
  land: part('cleared to land.'),
  takeOff: part('cleared for takeoff.'),
  goAround: part('go around,'), roger: part('roger,'),
  climb: part('fly runway heading, climb and maintain three thousand.', 'fly runway heading, climb and maintain 3,000.'),
  exit: (way: ArrivalWay) => { const s = way[0] === 'E' ? 'left' : 'right'; return part(`turn ${s} at ${taxiway(EXITS[way])},`, `turn ${s} at ${EXITS[way]},`); },
  holdShort: both((r) => `hold short of runway ${r}.`),
  climbLow: part('climb and maintain one thousand five hundred.', 'climb and maintain 1,500.'),
  traffic: (way: Back) => { const { runway, dir } = ARRIVALS[way]; return part(`make ${CIRCUITS[way]} traffic, runway ${rwy(runway, dir)}.`, `make ${CIRCUITS[way]} traffic, runway ${runwayName(runway, dir)}.`); },
  onTheWay: part('roger, emergency vehicles are on the way,'), souls: part('say souls on board, and fuel remaining.', 'say souls on board and fuel remaining.'),
  standing: part('Emergency vehicles are standing by.'), withYou: part('roger, the fire crew is with you.'), noFire: part('the fire crew sees no fire, and no leaks,', 'the fire crew sees no fire and no leaks,'),
  landing: part('traffic on final.', 'Traffic on final.'), busy: part('traffic on the runway.', 'Traffic on the runway.'),
  cross: (id: RunwayId, dir: Dir, at: string, more: boolean) => part(`cross runway ${rwy(id, dir)} at ${taxiway(at)}${more ? ',' : '.'}`, `cross runway ${runwayName(id, dir)} at ${at}${more ? ',' : '.'}`),
  ground: part('contact ground, point niner.', 'contact ground, 121.9.'),
  backTaxi: part('back-taxi runway two seven center, left at Bravo.', 'back-taxi runway 27C, left at B.'),
  backTaxiOut: part('back-taxi runway niner center, right at Lima,', 'back-taxi runway 09C, right at L,'),
  departure: part('contact departure, good day.'),
  attention: part('Attention all aircraft,'), windNow: ([d, k]: readonly [number, number]) => part(`wind now ${spell(d, 3)} at ${k < 10 ? DIGITS[k] : spell(k, 2)},`, `wind now ${String(d).padStart(3, '0')} at ${k},`),
  change: (dir: Dir) => { const n = dir === 1 ? 'niner' : 'two seven', s = dir === 1 ? '09' : '27'; return part(`runway change in progress, expect runways ${n} left, ${n} center, and ${n} right.`, `runway change in progress, expect runways ${s}L, ${s}C and ${s}R.`); },
  // ground
  push: part('pushback approved,'), pushOnly: part('pushback approved.'), expect: both((r) => `expect runway ${r}.`),
  runwayAt: (way: DepartureWay) => { const d = DEPARTURES[way], { at } = TAXI[way]; return part(`runway ${rwy(d.runway, d.dir)}${at ? ` at ${taxiway(at)}` : ''},`, `runway ${runwayName(d.runway, d.dir)}${at ? ` at ${at}` : ''},`); },
  taxi: (way: DepartureWay) => { const { via, hold } = TAXI[way], end = hold ? ',' : '.'; return part(`taxi via ${via.map(taxiway).join(', ')}${end}`, `taxi via ${via.join(', ')}${end}`); },
  taxiHold: (way: DepartureWay) => { const { hold } = TAXI[way]; return hold ? ATC.holdShort(hold, DEPARTURES[way].dir) : null; },
  taxiTo: (s: Stand) => { const p = stand(s); return part(`taxi to ${p.say} via Alpha.`, `taxi to ${p.show} via A.`); },
  toPad: part('taxi to the holding pad via Alpha,', 'taxi to the holding pad via A,'),
  occupied: (s: Stand) => { const p = stand(s); return part(`${p.say} is occupied.`, `${p.show} is occupied.`); },
  open: (s: Stand) => { const p = stand(s); return part(`${p.say} is open, taxi to the gate.`, `${p.show} is open, taxi to the gate.`); },
};
/** What pilots say. The name of the flight goes last when they repeat an instruction. */
export const PILOT = {
  tower: part('Tower,'), groundCall: part('Ground,'),
  final: part('four mile final,'), runway: both((r) => `runway ${r}.`), continue: part('Continue,'),
  land: both((r) => `Cleared to land, runway ${r},`), takeOff: both((r) => `Cleared for takeoff, runway ${r},`),
  climbLow: part('one thousand five hundred,', '1,500,'), traffic: (way: Back) => { const { runway, dir } = ARRIVALS[way], side = cap(CIRCUITS[way]); return part(`${side} traffic, runway ${rwy(runway, dir)},`, `${side} traffic, runway ${runwayName(runway, dir)},`); },
  mayday: part('Mayday, mayday, mayday,'), birds: (side: -1 | 1) => part(`bird strike, number ${ENGINE[side][0]} engine has failed,`, `bird strike, number ${ENGINE[side][1]} engine has failed,`), comingBack: part('we need to return.'),
  souls: (small: boolean) => (small ? part('One hundred fifty-eight souls,', '158 souls,') : part('Two hundred four souls,', '204 souls,')), fuel: part('two hours of fuel,'),
  look: (side: -1 | 1) => part(`we are stopping on the runway, please check the number ${ENGINE[side][0]} engine.`, `we are stopping on the runway, please check the number ${ENGINE[side][1]} engine.`), thanks: part('Good news, thank you,'),
  goingAround: part('going around.'), around: part('Going around,'), climb: part('runway heading, three thousand,', 'runway heading, 3,000,'),
  exit: (way: ArrivalWay) => { const s = way[0] === 'E' ? 'Left' : 'Right'; return part(`${s} at ${taxiway(EXITS[way])},`, `${s} at ${EXITS[way]},`); },
  holdShort: both((r) => `hold short runway ${r},`), holding: both((r) => `holding short runway ${r},`), ready: part('ready.'),
  cross: both((r) => `Cross runway ${r},`), ground: part('ground, point niner,', 'ground, 121.9,'), backTaxi: part('Back-taxi, left at Bravo,', 'Back-taxi, left at B,'), backTaxiOut: part('Back-taxi, right at Lima,', 'Back-taxi, right at L,'),
  departure: part('Departure, good day,'),
  clear: both((r) => `clear of runway ${r}.`),
  at: (s: Stand) => { const p = stand(s); return part(`${p.say},`, `${p.show},`); },
  to: (s: Stand) => { const p = stand(s); return part(`${cap(p.say)} via Alpha,`, `${cap(p.show)} via A,`); }, toPad: part('Holding pad via Alpha,', 'Holding pad via A,'), toGate: part('Taxi to the gate,'),
  push: part('ready for push and start.'), pushing: part('Push approved,'), taxi: part('ready to taxi.'),
  taxiing: (way: DepartureWay) => { const d = DEPARTURES[way], { via, hold } = TAXI[way]; return [part(`Runway ${rwy(d.runway, d.dir)},`, `Runway ${runwayName(d.runway, d.dir)},`), part(`via ${via.map(taxiway).join(', ')},`, `via ${via.join(', ')},`), ...(hold ? [PILOT.holdShort(hold, d.dir)] : [])]; },
};
/** Heard in the cockpit: heights from the radio altimeter, and what the second pilot calls out during the take-off. */
export const CALLS = {
  heights: [[1000, 'One thousand.'], [500, 'Five hundred.'], [100, 'One hundred.'], [50, 'Fifty.'], [40, 'Forty.'], [30, 'Thirty.'], [20, 'Twenty.'], [10, 'Ten.']] as readonly (readonly [number, string])[],
  retard: 'Retard. Retard.', eighty: 'Eighty knots.', hundred: 'One hundred knots.', v1: 'V one.', rotate: 'Rotate.', positive: 'Positive rate.', gear: 'Gear up.',
};

export const VOICES = ['tower', 'ground', 'pilot0', 'pilot1', 'pilot2', 'pilot3', 'pilot4', 'pilot5', 'pilot6', 'pilot7'] as const;
export type Voice = (typeof VOICES)[number];
/** Each flight has a voice of its own that stays the same. */
export const voiceOf = (n: number): Voice => `pilot${(n * 7 + Math.floor(n / 10)) % 8}` as Voice;

const BACK = Object.keys(CIRCUITS) as Back[];
/** Everything each voice has to be able to say. */
export function script(stands: readonly Stand[], arrivals: readonly ArrivalWay[], departures: readonly DepartureWay[]): Record<Voice, string[]> {
  const out = Object.fromEntries(VOICES.map((v) => [v, new Set<string>()])) as Record<Voice, Set<string>>;
  const dirs: Dir[] = [1, -1], ids: RunwayId[] = [1, 2, 3], add = (v: Voice, ...p: (Part | null)[]) => { for (const q of p) if (q) out[v].add(q.say); };
  for (const v of ['tower', 'ground'] as const) {
    for (const c of ALL_CALLSIGNS) add(v, part(`${callsign(c.livery, c.n, c.heavy).say},`));
    for (const d of dirs) for (const id of ids) add(v, ATC.holdShort(id, d));
    for (const d of dirs) for (const id of [1, 2] as const) for (const at of ['M', 'N', 'R']) if (at !== 'N' || (id === 1 && d === -1)) for (const more of [true, false]) add(v, ATC.cross(id, d, at, more));
  }
  for (const d of dirs) { for (const id of ids) add('tower', ATC.runway(id, d)); for (const w of WINDS[d]) add('tower', ATC.wind(w), ATC.windNow(w)); add('tower', ATC.change(d)); add('ground', ATC.expect(1, d), ATC.expect(3, d)); }
  add('ground', ATC.expect(2, 1));
  add('tower', ATC.continue, ATC.land, ATC.takeOff, ATC.goAround, ATC.roger, ATC.climb, ...arrivals.map(ATC.exit), ATC.landing, ATC.busy, ATC.ground, ATC.backTaxi, ATC.backTaxiOut, ATC.departure, ATC.attention, ATC.climbLow, ...BACK.map(ATC.traffic), ATC.onTheWay, ATC.souls, ATC.standing, ATC.withYou, ATC.noFire);
  add('ground', ATC.push, ATC.pushOnly, ...departures.flatMap((w) => [ATC.runwayAt(w), ATC.taxi(w)]), ATC.toPad, ...stands.flatMap((s) => [ATC.taxiTo(s), ...(s.kind === 'passenger' ? [ATC.occupied(s), ATC.open(s)] : [])]));
  for (const c of ALL_CALLSIGNS) { const n = callsign(c.livery, c.n, c.heavy).say; add(voiceOf(c.n), part(`${n},`), part(`${n}.`)); }
  for (const v of VOICES.slice(2)) {
    for (const d of dirs) {
      for (const id of ids) add(v, PILOT.holding(id, d));
      for (const id of [2, 3] as const) add(v, PILOT.runway(id, d), PILOT.land(id, d));
      for (const id of [1, 3] as const) add(v, PILOT.takeOff(id, d));
      for (const id of [1, 2] as const) add(v, PILOT.holdShort(id, d), PILOT.cross(id, d));
      add(v, PILOT.clear(1, d));
    }
    add(v, PILOT.takeOff(2, 1), PILOT.backTaxiOut);
    add(v, PILOT.climbLow, ...BACK.map(PILOT.traffic), PILOT.mayday, ...([-1, 1] as const).flatMap((s) => [PILOT.birds(s), PILOT.look(s)]), PILOT.comingBack, PILOT.souls(true), PILOT.souls(false), PILOT.fuel, PILOT.thanks, PILOT.land(1, 1), PILOT.land(1, -1));
    add(v, PILOT.tower, PILOT.groundCall, PILOT.final, PILOT.continue, PILOT.goingAround, PILOT.around, PILOT.climb, ...arrivals.map(PILOT.exit), PILOT.ready, PILOT.ground, PILOT.backTaxi, PILOT.departure,
      ...stands.flatMap((s) => [PILOT.at(s), PILOT.to(s)]), PILOT.toPad, PILOT.toGate, PILOT.push, PILOT.pushing, PILOT.taxi, ...departures.flatMap((w) => PILOT.taxiing(w)));
  }
  return Object.fromEntries(VOICES.map((v) => [v, [...out[v]]])) as Record<Voice, string[]>;
}

/**
 * Flight numbers, and how they are said on the radio. The numbers are made up, but look like those the airlines use; numbers of flights
 * that had a well-known accident are left out. Aircraft as heavy as the 767, 777 and 787 add "heavy" to their name.
 */
import type { LiveryId, Spec } from './specs';

const LIGHT: Partial<Record<LiveryId, readonly number[]>> = {
  american: [1247, 306, 2518, 734, 1865, 419, 2093, 163, 1622, 988, 2371, 845, 1536],
  united: [1538, 642, 2216, 377, 1190, 805, 2471, 1723, 264, 1959, 518, 2037, 1346],
  delta: [1483, 627, 2149, 358, 1916, 745, 2532, 1074, 871, 1365, 436, 2268, 1751],
  southwest: [1126, 437, 2384, 719, 1653, 268, 2947, 582, 3071, 941, 1517],
};
const HEAVY: Record<LiveryId, readonly number[]> = {
  american: [82, 137, 268, 951], united: [57, 934, 119, 886, 76], delta: [42, 284, 173, 466, 98],
  fedex: [1412, 3607, 1824, 903, 1156, 2238], ups: [1432, 856, 2014, 1188, 766, 2742], southwest: [], cathay: [872, 883, 841, 806, 885, 811],
};
/** Names on the radio. FedEx and UPS use their own names too. */
const SPOKEN: Record<LiveryId, string> = { american: 'American', united: 'United', delta: 'Delta', fedex: 'FedEx', ups: 'U P S', southwest: 'Southwest', cathay: 'Cathay' };
const NAMES: Record<LiveryId, string> = { american: 'American', united: 'United', delta: 'Delta', fedex: 'FedEx', ups: 'UPS', southwest: 'Southwest', cathay: 'Cathay' };

/** Weighs more than 136 tonnes at take-off. */
export const isHeavy = (id: Spec['id']) => id === 'b763' || id === 'b763f' || id === 'b788' || id === 'b77w';
export const numbersOf = (l: LiveryId, heavy: boolean): readonly number[] => (heavy ? HEAVY[l] : LIGHT[l] ?? HEAVY[l]);

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const pair = (n: number) => (n < 20 ? ONES[n]! : TENS[Math.floor(n / 10)]! + (n % 10 ? `-${ONES[n % 10]}` : ''));
const tail = (n: number) => (n < 10 ? `zero ${ONES[n]}` : pair(n));
/** Airline flights are said in groups: 1247 is "twelve forty-seven", 642 is "six forty-two". */
export const group = (n: number): string => (n < 100 ? pair(n) : `${pair(Math.floor(n / 100))} ${tail(n % 100)}`);

export interface Callsign { say: string; show: string }
export function callsign(l: LiveryId, n: number, heavy: boolean): Callsign {
  const end = heavy ? ' heavy' : '';
  return { say: `${SPOKEN[l]} ${group(n)}${end}`, show: `${NAMES[l]} ${n}${end}` };
}
/** Every name that can be heard, for the recording of the voices. */
export const ALL_CALLSIGNS: readonly { livery: LiveryId; n: number; heavy: boolean }[] = (Object.keys(HEAVY) as LiveryId[]).flatMap((livery) =>
  [false, true].flatMap((heavy) => (!heavy && !LIGHT[livery] ? [] : numbersOf(livery, heavy).map((n) => ({ livery, n, heavy })))));

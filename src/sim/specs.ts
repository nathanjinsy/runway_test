/**
 * Real airlines and the types they fly today; livery.ts paints them. American retired its last 767 in 2020. Southwest received the first
 * 737 MAX 7 of all airlines on 15 December 2026 and starts flying it in 2027; Delta gets its first MAX in 2027 and has none here. Delta
 * retired its last 777 in 2020. Cathay Pacific, the flag carrier of Hong Kong, flies the 777-300ER to Los Angeles and San Francisco.
 */
export type LiveryId = 'american' | 'united' | 'delta' | 'fedex' | 'ups' | 'southwest' | 'cathay';
export const AIRLINES: Record<LiveryId, { name: string; code: string; flies: readonly Spec['id'][] }> = {
  american: { name: 'American', code: 'AA', flies: ['a321', 'b738', 'b788', 'b38m', 'b77w'] },
  united: { name: 'United', code: 'UA', flies: ['a321', 'b738', 'b763', 'b38m', 'b39m', 'b77w'] },
  delta: { name: 'Delta', code: 'DL', flies: ['a321', 'b738', 'b763'] },
  fedex: { name: 'FedEx', code: 'FX', flies: ['b763f'] },
  ups: { name: 'UPS', code: '5X', flies: ['b763f'] },
  southwest: { name: 'Southwest', code: 'WN', flies: ['b37m', 'b38m'] },
  cathay: { name: 'Cathay Pacific', code: 'CX', flies: ['b77w'] },
};
/** Who comes how often with a type, where not every airline that has it is seen equally often. American uses few large aircraft. */
export const SHARES: Partial<Record<Spec['id'], readonly LiveryId[]>> = { b77w: ['cathay', 'cathay', 'cathay', 'united', 'united', 'american'] };
/** The widebodies the viewer can call, in this order. */
export interface Guest { id: Spec['id']; livery: LiveryId }
export const GUESTS: readonly Guest[] = [{ id: 'b77w', livery: 'cathay' }, { id: 'b788', livery: 'american' }, { id: 'b77w', livery: 'united' }, { id: 'b77w', livery: 'american' }];

/** Sizes and speeds of the aircraft types. Metres and seconds, as drawn: everything is 1.25 times life size. */
export interface Spec {
  id: 'a321' | 'b738' | 'b37m' | 'b38m' | 'b39m' | 'b77w' | 'b788' | 'b763' | 'b763f';
  name: string;
  /** Fits the turning circles, the small hangar and the short runway entrances. */
  small: boolean;
  /** Wings so wide that nobody may go round a turning circle while it passes; too large for the hangars. */
  wide?: true;
  length: number;
  span: number;
  /** Main wheels to nose wheel. */
  wheelbase: number;
  /** Nose tip to nose wheel. */
  overhang: number;
  /** Pilot's eyes: ahead of the main wheels, and above them. */
  eye: readonly [ahead: number, up: number];
  /** Speeds on final approach and when the nose is raised for take-off. */
  approach: number;
  rotate: number;
  /** Take-off acceleration from standstill. */
  thrust: number;
  stand: 'passenger' | 'cargo';
  service: Service;
}
/** Where the ground crew works. Life-size metres: distance from the nose tip, then height of the door sill above the ground. */
export interface Service {
  /** Front doors: passengers on the left, galley truck on the right; the third number is half the width of the body there. */
  door: readonly [s: number, sill: number, half: number];
  /** The same half width for the galley truck, where the body gets wider behind the door. */
  galley?: number;
  /** Half the width of the body, and the cargo doors on the right side. */
  half: number;
  front: readonly [s: number, sill: number];
  rear: readonly [s: number, sill: number];
  /** Containers go in with loaders, single bags with belts. */
  containers: boolean;
  /** Freighters: the big door on the left. */
  main?: readonly [s: number, sill: number];
  /** Fuel connection under the front edge of the wing: from the nose, from the centre line, and on which side. */
  fuel: readonly [s: number, out: number, side: 1 | -1];
}
const K = 1.25;
const LARGE_SERVICE: Service = { door: [6.15, 4.0, 2.47], half: 2.515, front: [11.8, 2.58], rear: [36.6, 2.81], containers: true, fuel: [27.4, 13.7, -1] };
const LARGE = { small: false, length: 54.94 * K, span: 50.9 * K, wheelbase: 22.76 * K, overhang: 4.95 * K, eye: [25.3 * K, 6.0 * K], approach: 72, rotate: 77 } as const;
/** The 737 MAX, from Boeing's document D6-38A004: `front` and `rear` are metres more than the MAX 8 before and behind the wing. */
const max = (id: Spec['id'], name: string, length: number, front: number, rear: number, approach: number, rotate: number, thrust: number): Spec => ({
  id, name, small: true, length: length * K, span: 35.92 * K, wheelbase: (15.6 + front) * K, overhang: 4.03 * K, eye: [(17.4 + front) * K, 4.1 * K], approach, rotate, thrust, stand: 'passenger',
  service: { door: [5.0, 2.68, 1.86], half: 1.88, front: [8.53, 1.62], rear: [27.97 + front + rear, 1.78], containers: false, fuel: front < 0 ? [19.6 + front, 11.0, 1] : [19.4 + front, 10.6, 1] }, // further out on the MAX 7, whose front cargo door is nearer to the wing
});
/** In the order in which the viewer calls them. */
export const MAX_FAMILY = ['b37m', 'b38m', 'b39m'] as const;
export const SPECS: Record<Spec['id'], Spec> = {
  b37m: max('b37m', 'Boeing 737 MAX 7', 35.56, -2.24, -1.68, 69, 72, 2.7), b38m: max('b38m', 'Boeing 737 MAX 8', 39.47, 0, 0, 71, 75, 2.6), b39m: max('b39m', 'Boeing 737 MAX 9', 42.11, 1.57, 1.07, 73, 77, 2.55),
  a321: { id: 'a321', name: 'Airbus A321neo', small: true, length: 44.51 * K, span: 35.8 * K, wheelbase: 16.9 * K, overhang: 5.07 * K, eye: [19.6 * K, 4.7 * K], approach: 71, rotate: 75, thrust: 2.55, stand: 'passenger', service: { door: [5.05, 3.1, 1.96], half: 1.975, front: [9.4, 2.0], rear: [30.6, 2.1], containers: false, fuel: [21.3, 10.5, 1] } },
  b738: { id: 'b738', name: 'Boeing 737-800', small: true, length: 39.47 * K, span: 35.79 * K, wheelbase: 15.6 * K, overhang: 4.03 * K, eye: [17.4 * K, 4.1 * K], approach: 71, rotate: 74, thrust: 2.6, stand: 'passenger', service: { door: [5.0, 2.68, 1.86], half: 1.88, front: [9.0, 1.62], rear: [26.6, 1.78], containers: false, fuel: [19.4, 10.6, 1] } },
  b763: { ...LARGE, id: 'b763', name: 'Boeing 767-300ER', thrust: 2.45, stand: 'passenger', service: LARGE_SERVICE },
  // the 777-300ER from Boeing's document D6-58329-2
  b77w: { small: false, wide: true, id: 'b77w', name: 'Boeing 777-300ER', length: 73.86 * K, span: 64.8 * K, wheelbase: 31.22 * K, overhang: 5.89 * K, eye: [34.85 * K, 5.5 * K], approach: 75, rotate: 81, thrust: 2.45, stand: 'passenger', service: { door: [6.74, 5.12, 2.82], galley: 3.04, half: 3.1, front: [11.8, 3.05], rear: [51.2, 3.05], containers: true, fuel: [33.4, 14.1, -1] } },
  b788: { small: false, wide: true, id: 'b788', name: 'Boeing 787-8', length: 56.72 * K, span: 60.12 * K, wheelbase: 22.78 * K, overhang: 5.41 * K, eye: [24.9 * K, 5.7 * K], approach: 72, rotate: 77, thrust: 2.45, stand: 'passenger', service: { door: [6.3, 4.48, 2.52], half: 2.885, front: [11.0, 2.6], rear: [37.21, 2.76], containers: true, fuel: [26.4, 13.2, -1] } },
  b763f: { ...LARGE, id: 'b763f', name: 'Boeing 767-300F', thrust: 2.4, stand: 'cargo', service: { ...LARGE_SERVICE, main: [10.1, 3.98] } },
};
/** Height of the pilot's eyes above the main wheels on the approach, with the nose slightly up. */
export const eyeHeight = (s: Spec, pitch = 0.056) => s.eye[1] * Math.cos(pitch) + s.eye[0] * Math.sin(pitch);
/** Nose wheel to tail tip. */
export const tailLength = (s: Spec) => s.length - s.overhang;

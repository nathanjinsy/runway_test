import { profile, type V3 } from './shape';

/**
 * Real aircraft types as measurements. Metres, life size; airliner.ts turns them into shapes. Lengths, spans and wheel
 * positions are the published ones; body curves, doors and windows were read off side-view photographs.
 * Local axes: +X forward, +Y up, +Z right wing. The origin is on the ground between the main wheels.
 * Distances called `s` run back from the nose tip, heights in body curves are relative to the body centre line.
 */
/** A321neo, 737-800, 737 MAX 7, 8 and 9, 777-300ER, 787-8, 767-300ER with winglets, and the 767-300F freighter without and with winglets. */
export type TypeId = 'a321' | 'b738' | 'b37m' | 'b38m' | 'b39m' | 'b77w' | 'b788' | 'b763' | 'b763f' | 'b763fw';
type Curve = (s: number) => number;
type Pt = readonly [s: number, y: number];

/** An opening in the rear end of the body, on its lower edge: height of its middle, width, length along the skin, and how much narrower it gets towards the top. */
export interface Opening { y: number; w: number; l: number; taper: number; /** Width of the metal around it. */ rim: number }
/** Where the small engine in the tail (the APU) lets out its exhaust. */
export interface TailEnd {
  /** Bare metal from here to the end. */
  metal: number;
  /** An open pipe at the very end: radius, and how far it stands out behind the body. */
  pipe?: { r: number; out: number };
  /** The 737 ends in a slanted face instead: the exhaust, flush in a steel plate, and above it the smaller inlet for cooling air. */
  face?: { exhaust: Opening; plate: Opening; inlet: Opening };
  /** The 777 ends in an upright edge like a blade. Its exhaust is a rounded notch in the left side only: where it begins, height of its middle, and half its height at the end. */
  notch?: { s: number; y: number; h: number };
}
export interface BodyShape { length: number; top: Curve; bottom: Curve; half: Curve; mid: Curve }
/** Doors, windows and panel lines. Pane corners are [s, angle from the top]. */
export interface BodyPaint {
  /** Height of the body compared with the A321; small parts and lettering follow it. */
  k: number;
  rings: readonly number[];
  windows: { from: number; to: number; y: number; w: number; h: number } | null;
  doors: readonly { s: number; y0: number; y1: number; w: number }[];
  exits: readonly number[];
  /** Hatches without a window: on the right side below the cabin floor, or the big one on the left of the freighter. */
  hatches: readonly { s: number; y0: number; y1: number; w: number; side: 1 | -1 }[];
  panes: readonly (readonly Pt[])[];
  /** Where the nose cone is joined to the body, if not in the usual place. */
  cone?: number;
}
export interface WingDef {
  /** Side of the body, where the leading edge is at `lead`. */
  root: number; lead: number; y: number;
  /** Degrees. */
  sweep: number; dihedral: number;
  /** Upward curve of the outer wing: from this station, this strong, and how fast it tilts in degrees per metre. */
  curve: readonly [from: number, bend: number, tilt: number];
  /** [z, chord, thickness, twist in degrees]; the first one lies inside the body. */
  stations: readonly (readonly [number, number, number, number])[];
  /** The end of the wing bends up to `cant` degrees over `steps` pieces of `step` metres. */
  tip: {
    steps: number; step: number; cant: number; sweep: readonly [number, number]; taper: number;
    /** Share of the tip in which it bends up; 0.55 if not given. */
    bend?: number;
    /** A second blade that points down: how far behind the front edge it starts, its length, how far it sweeps back, its angle in degrees, and its chord at root, middle and end. */
    blade?: { from: number; length: number; back: number; down: number; chord: readonly [number, number, number] };
  };
  /** Stations along the wing: start of the visible wing, inner flap, gap, outer flap, aileron. */
  parts: { start: number; flapIn: readonly [number, number]; flapOut: readonly [number, number]; aileron: number };
  cut: readonly [inner: number, outer: number];
  spoilers: readonly (readonly [number, number])[];
  /** Slats, as [from, to]; the engine pylon sits between the first two. */
  slats: readonly (readonly [number, number])[];
  /** Covers of the flap tracks: [z, length, radius]. */
  tracks: readonly (readonly [number, number, number])[];
  /** Highest upward bend in flight, in degrees. */
  flex: number;
}
export interface AirlinerDef {
  id: TypeId;
  main: number; nose: number; yc: number;
  body: BodyShape;
  paint: BodyPaint;
  tail: TailEnd;
  /** The bulge where wing and body meet: grows between the first two stations, fades between the last two. */
  fairing: readonly [number, number, number, number];
  wing: WingDef;
  /** Stations of tailplane and fin: [s, height above the centre line, z or 0, chord, thickness]. */
  tailplane: readonly (readonly [number, number, number, number, number])[];
  elevatorEnd: number;
  fin: readonly (readonly [number, number, number, number])[];
  rudder: readonly [number, number];
  /** Areas covered by the paint textures: [lowest x, width, height]. */
  maps: { wing: readonly [number, number, number]; tail: readonly [number, number, number]; finBase: number };
  /** Long low fillet in front of the fin: from, to, and height where it meets the fin. */
  dorsal?: readonly [number, number, number];
  /** `flat` squeezes the lower side of the cover, as on the 737. */
  engine: { s: number; y: number; z: number; size: number; flat: number; /** Saw-tooth rear edge, as on the 787. */ teeth?: boolean; /** Number of fan blades, 18 if not given. */ blades?: number };
  gear: {
    z: number; top: number; radius: number; width: number; spread: number;
    /** Distance between the first and the last axle of one leg; 0 = a single axle. */
    bogie: number;
    /** Three axles on each leg, as on the 777. */
    three?: boolean;
    /** How the wheels of one leg hang in the air, in radians: the front ones lower (-) or higher (+). -0.2 if not given. */
    tilt?: number;
    noseTop: number; noseRadius: number; noseWidth: number; noseSpread: number;
    /** Travel of the main legs. */
    travel: number;
    /** The 737 has no doors over its main wheels. */
    doors: boolean;
  };
  /** Side length of the square around the aircraft in which contact shadows on the ground are calculated. */
  shade: number;
}

const a321: AirlinerDef = {
  id: 'a321', main: 21.97, nose: 5.07, yc: 3.72,
  body: {
    length: 44.51,
    top: profile([[0, -0.55], [0.06, -0.27], [0.25, 0.0], [0.6, 0.27], [1.1, 0.53], [1.65, 0.80], [2.1, 1.14], [2.6, 1.50], [3.2, 1.76], [4.0, 1.94], [5.0, 2.04], [6.2, 2.07], [33.94, 2.07], [36.94, 2.05], [39.94, 1.93], [41.94, 1.66], [43.4, 1.36], [44.2, 1.28], [44.4, 1.24], [44.51, 1.16]]),
    bottom: profile([[0, -0.55], [0.06, -0.82], [0.25, -1.06], [0.6, -1.28], [1.1, -1.48], [1.8, -1.68], [2.8, -1.86], [4.2, -2.01], [6.0, -2.07], [32.0, -2.07], [33.4, -1.95], [35.0, -1.66], [37.8, -1.01], [40.6, -0.43], [42.0, -0.09], [43.4, 0.32], [44.2, 0.55], [44.4, 0.61], [44.51, 0.69]]),
    half: profile([[0, 0], [0.06, 0.30], [0.25, 0.60], [0.6, 0.91], [1.1, 1.20], [1.8, 1.48], [2.6, 1.70], [3.6, 1.87], [4.8, 1.955], [6.0, 1.975], [30.44, 1.975], [32.94, 1.92], [34.94, 1.79], [36.94, 1.57], [38.94, 1.27], [40.94, 0.92], [42.94, 0.55], [44.2, 0.36], [44.4, 0.32], [44.51, 0.24]]),
    mid: profile([[0, -0.55], [0.6, -0.50], [1.8, -0.36], [3.5, -0.16], [6, 0], [29.94, 0], [33.94, 0.22], [37.94, 0.62], [41.94, 0.90], [44.51, 0.935]]),
  },
  paint: {
    k: 1,
    rings: [2.05, 4.25, 6.05, 8.0, 10.6, 13.4, 16.0, 18.6, 21.2, 23.9, 26.5, 29.1, 31.7, 34.2, 36.7, 39.4, 41.9, 43.5],
    windows: { from: 6.62, to: 35.0, y: 0.40, w: 0.225, h: 0.335 },
    doors: [{ s: 5.05, y0: -0.62, y1: 1.24, w: 0.84 }, { s: 27.3, y0: -0.60, y1: 1.05, w: 0.76 }, { s: 36.9, y0: -0.62, y1: 1.24, w: 0.84 }],
    exits: [18.95, 19.9],
    hatches: [{ s: 9.4, y0: -1.72, y1: -0.72, w: 1.85, side: 1 }, { s: 30.6, y0: -1.62, y1: -0.66, w: 1.85, side: 1 }, { s: 33.6, y0: -1.35, y1: -0.66, w: 0.95, side: 1 }],
    panes: [
      [[1.70, 0.035], [2.58, 0.028], [2.62, 0.30], [2.60, 0.52], [2.52, 0.70], [2.20, 0.86], [1.96, 0.92], [1.84, 0.62], [1.74, 0.30]],
      [[2.05, 0.975], [2.30, 0.91], [2.62, 0.755], [2.98, 0.735], [3.03, 0.80], [3.03, 1.115], [2.60, 1.115], [2.12, 1.105]],
      [[3.10, 0.735], [3.42, 0.765], [3.72, 0.90], [3.86, 1.03], [3.84, 1.10], [3.10, 1.115]],
    ],
  },
  tail: { metal: 44.2, pipe: { r: 0.2, out: 0 } },
  fairing: [13.9, 16.9, 22.7, 27.5],
  wing: {
    root: 1.97, lead: 16.86, y: 2.60, sweep: 27.6, dihedral: 5.1, curve: [6, 0.0022, 0.25],
    stations: [[0.9, 7.05, 0.155, 3.6], [1.97, 6.35, 0.152, 3.2], [4.2, 5.08, 0.133, 2.4], [6.4, 3.88, 0.120, 1.6], [9.5, 3.18, 0.114, 0.7], [13.0, 2.40, 0.109, -0.4], [16.4, 1.66, 0.106, -1.2]],
    tip: { steps: 9, step: 0.33, cant: 80, sweep: [0.52, 0.30], taper: 0.70 },
    parts: { start: 1.4, flapIn: [2.35, 6.35], flapOut: [6.45, 12.75], aileron: 15.7 },
    cut: [0.80, 0.735],
    spoilers: [[2.6, 4.3], [6.7, 8.2], [8.25, 9.75], [9.8, 11.3], [11.35, 12.7]],
    slats: [[2.7, 5.2], [6.35, 9.2], [9.25, 12.2], [12.25, 15.6]],
    tracks: [[5.3, 2.9, 0.2], [8.6, 2.6, 0.17], [11.7, 2.2, 0.145]],
    flex: 1.7,
  },
  tailplane: [[38.29, 0.86, 0.5, 4.1, 0.10], [39.94, 1.14, 3.2, 2.72, 0.10], [41.66, 1.44, 6.0, 1.42, 0.095], [41.94, 1.466, 6.22, 1.02, 0.08]],
  elevatorEnd: 5.7,
  fin: [[35.0, 1.35, 7.35, 0.095], [36.49, 2.25, 6.05, 0.10], [37.29, 3.1, 5.45, 0.10], [40.89, 7.55, 2.30, 0.10], [41.29, 7.84, 1.72, 0.085]],
  rudder: [2.35, 7.5],
  maps: { wing: [-7, 14, 20], tail: [-23.7, 9, 8], finBase: 1.4 },
  engine: { s: 15.96, y: -1.93, z: 5.75, size: 1, flat: 0.045 },
  gear: { z: 3.795, top: 2.52, radius: 0.585, width: 0.43, spread: 0.465, bogie: 0, noseTop: 2.15, noseRadius: 0.38, noseWidth: 0.225, noseSpread: 0.25, travel: 0.42, doors: true },
  shade: 56,
};

/** Every 737 has the same nose. */
const NOSE737 = {
  top: [[0, -0.72], [0.06, -0.50], [0.25, -0.27], [0.6, -0.02], [1.1, 0.23], [1.6, 0.47], [2.0, 0.80], [2.45, 1.17], [3.0, 1.48], [3.8, 1.74], [4.8, 1.92], [6.0, 2.00]],
  bottom: [[0, -0.72], [0.06, -0.94], [0.25, -1.13], [0.6, -1.32], [1.1, -1.50], [1.8, -1.68], [2.8, -1.84], [4.2, -1.95], [6.0, -2.00]],
  half: [[0, 0], [0.06, 0.24], [0.25, 0.49], [0.6, 0.77], [1.1, 1.05], [1.8, 1.34], [2.6, 1.57], [3.6, 1.74], [4.8, 1.84], [6.0, 1.88]],
  mid: [[0, -0.72], [0.6, -0.64], [1.8, -0.42], [3.5, -0.18], [6, 0]],
} as const;
const b738: AirlinerDef = {
  id: 'b738', main: 19.63, nose: 4.03, yc: 3.28,
  body: {
    length: 38.02,
    top: profile([...NOSE737.top, [27.5, 2.00], [30.5, 1.98], [33, 1.90], [35.5, 1.77], [36.8, 1.68], [37.4, 1.62], [37.7, 1.555], [37.9, 1.46], [37.98, 1.39], [38.02, 1.33]]),
    bottom: profile([...NOSE737.bottom, [26.2, -2.00], [28.0, -1.90], [29.4, -1.69], [30.9, -1.38], [32.4, -1.06], [35.3, -0.36], [36.6, 0.0], [37.2, 0.24], [37.48, 0.39], [37.66, 0.53], [37.82, 0.72], [37.93, 0.93], [37.99, 1.12], [38.02, 1.27]]),
    half: profile([...NOSE737.half, [24.5, 1.88], [27, 1.82], [29, 1.68], [31, 1.45], [33, 1.16], [35, 0.84], [36.4, 0.60], [37.2, 0.44], [37.6, 0.33], [37.85, 0.22], [37.98, 0.12], [38.02, 0.05]]),
    mid: profile([...NOSE737.mid, [24, 0], [28, 0.14], [32, 0.52], [36, 0.98], [37.4, 1.12], [37.85, 1.24], [38.02, 1.30]]),
  },
  paint: {
    k: 0.97,
    rings: [1.35, 3.6, 5.9, 8.2, 10.7, 13.2, 15.7, 18.2, 20.7, 23.2, 25.7, 28.2, 30.7, 33.2, 35.6, 37.0],
    windows: { from: 6.75, to: 30.3, y: 0.40, w: 0.24, h: 0.355 },
    doors: [{ s: 5.0, y0: -0.60, y1: 1.23, w: 0.86 }, { s: 32.0, y0: -0.55, y1: 1.23, w: 0.76 }],
    exits: [17.4, 18.42],
    hatches: [{ s: 9.0, y0: -1.66, y1: -0.80, w: 1.22, side: 1 }, { s: 26.6, y0: -1.50, y1: -0.70, w: 1.22, side: 1 }],
    panes: [
      [[1.66, 0.04], [2.40, 0.03], [2.44, 0.28], [2.36, 0.50], [2.04, 0.64], [1.80, 0.60], [1.69, 0.30]],
      [[1.90, 0.72], [2.12, 0.69], [2.42, 0.575], [2.72, 0.62], [2.80, 0.72], [2.78, 0.98], [2.34, 1.05], [2.02, 0.94]],
      [[2.87, 0.66], [3.10, 0.71], [3.34, 0.86], [3.40, 0.97], [2.86, 0.98]],
    ],
  },
  // after photographs from below and from the side
  tail: { metal: 38.02, face: { exhaust: { y: 0.70, w: 0.33, l: 0.46, taper: 0.12, rim: 0 }, plate: { y: 0.62, w: 0.56, l: 0.86, taper: 0.30, rim: 0 }, inlet: { y: 1.105, w: 0.185, l: 0.17, taper: 0.2, rim: 0.035 } } },
  fairing: [11.8, 14.8, 20.8, 25.6],
  wing: {
    root: 1.88, lead: 14.7, y: 2.16, sweep: 27.4, dihedral: 6.0, curve: [6, 0.0015, 0.15],
    stations: [[0.9, 7.7, 0.150, 3.0], [1.88, 6.9, 0.148, 2.8], [4.0, 5.2, 0.130, 2.0], [5.9, 4.15, 0.118, 1.4], [9.5, 3.30, 0.112, 0.5], [13.0, 2.48, 0.108, -0.5], [16.6, 1.65, 0.104, -1.3]],
    tip: { steps: 10, step: 0.33, cant: 82, sweep: [0.50, 0.42], taper: 0.74 },
    parts: { start: 1.35, flapIn: [2.25, 5.75], flapOut: [5.9, 12.4], aileron: 15.9 },
    cut: [0.79, 0.73],
    spoilers: [[2.5, 4.2], [6.3, 7.8], [7.85, 9.3], [9.35, 10.8], [10.85, 12.2]],
    slats: [[2.3, 3.9], [5.7, 8.9], [8.95, 12.2], [12.25, 15.7]],
    tracks: [[4.9, 2.9, 0.2], [8.3, 2.7, 0.18], [11.5, 2.3, 0.15]],
    flex: 1.8,
  },
  tailplane: [[33.8, 0.95, 0.6, 4.0, 0.10], [35.6, 1.32, 3.6, 2.85, 0.10], [37.75, 1.75, 6.85, 1.55, 0.095], [38.05, 1.78, 7.15, 1.1, 0.08]],
  elevatorEnd: 6.5,
  fin: [[30.25, 1.36, 7.15, 0.10], [31.6, 2.35, 6.0, 0.10], [32.3, 3.0, 5.5, 0.10], [36.35, 8.85, 2.55, 0.10], [36.75, 9.25, 1.95, 0.085]],
  rudder: [2.35, 8.75],
  maps: { wing: [-7.4, 13.4, 20], tail: [-20.2, 9.4, 8.4], finBase: 1.4 },
  dorsal: [28.6, 32.8, 3.1],
  engine: { s: 13.1, y: -1.70, z: 4.83, size: 0.885, flat: 0.13 },
  gear: { z: 2.86, top: 2.15, radius: 0.565, width: 0.42, spread: 0.43, bogie: 0, noseTop: 1.95, noseRadius: 0.345, noseWidth: 0.2, noseSpread: 0.22, travel: 0.36, doors: false },
  shade: 56,
};

/**
 * The 737 MAX, from Boeing's airport planning document D6-38A004, revision K. The body is that of the 737-800 up to the fin; the tail cone is longer
 * and ends in metal, the engines are larger, sit further forward and have a saw-tooth edge, and each wing tip has one blade up and one down.
 */
const b38m: AirlinerDef = {
  ...b738, id: 'b38m',
  body: {
    length: 39.12,
    top: profile([...NOSE737.top, [27.5, 2.00], [30.5, 1.98], [33, 1.89], [35.5, 1.75], [36.8, 1.68], [37.8, 1.62], [38.4, 1.55], [39.0, 1.43], [39.12, 1.395]]),
    bottom: profile([...NOSE737.bottom, [26.2, -2.00], [28.0, -1.90], [29.4, -1.69], [30.9, -1.38], [32.4, -1.06], [35.3, -0.34], [36.5, 0.05], [37.5, 0.41], [38.1, 0.64], [38.6, 0.86], [39.0, 1.02], [39.12, 1.075]]),
    half: profile([...NOSE737.half, [24.5, 1.88], [27, 1.82], [29, 1.68], [31, 1.45], [33, 1.16], [35, 0.85], [36.4, 0.64], [37.4, 0.50], [38.4, 0.35], [39.0, 0.19], [39.12, 0.16]]),
    mid: profile([...NOSE737.mid, [24, 0], [28, 0.14], [32, 0.52], [36, 0.94], [37.4, 1.09], [39.12, 1.235]]),
  },
  paint: { ...b738.paint, rings: [...b738.paint.rings, 38.05], hatches: [{ s: 8.53, y0: -1.64, y1: -0.78, w: 1.22, side: 1 }, { s: 27.97, y0: -1.40, y1: -0.60, w: 1.22, side: 1 }] },
  tail: { metal: 38.37, pipe: { r: 0.115, out: 0.02 } },
  wing: { ...b738.wing, tip: { steps: 9, step: 0.272, cant: 61, sweep: [0.56, 0], taper: 0.81, bend: 0.3, blade: { from: 0.18, length: 1.4, back: 1.36, down: 27, chord: [1.12, 0.72, 0.36] } } },
  engine: { s: 13.03, y: -1.77, z: 4.82, size: 1.0, flat: 0.08, teeth: true },
};
/** The same aircraft, `front` metres longer before the wing and `rear` metres behind it. */
function stretched(id: TypeId, d: AirlinerDef, front: number, rear: number): AirlinerDef {
  const more = front + rear, long = (f: Curve): Curve => (s) => f(s < 10 ? s : Math.max(10, s - more)), { body, paint } = d;
  // panel joints: those of nose and tail stay where they are, those between them are spread evenly
  const nose = paint.rings.filter((s) => s < 7), tail = paint.rings.filter((s) => s > 27).map((s) => s + more), a = nose[nose.length - 1]!, gap = tail[0]! - a, n = Math.round(gap / 2.48);
  return {
    ...d, id, main: d.main + front,
    body: { length: body.length + more, top: long(body.top), bottom: long(body.bottom), half: long(body.half), mid: long(body.mid) },
    paint: {
      ...paint, rings: [...nose, ...Array.from({ length: n - 1 }, (_, i) => a + (gap * (i + 1)) / n), ...tail], windows: { ...paint.windows!, to: paint.windows!.to + more },
      doors: paint.doors.map((q, i) => (i ? { ...q, s: q.s + more } : q)), exits: paint.exits.map((s) => s + front), hatches: paint.hatches.map((q, i) => (i ? { ...q, s: q.s + more } : q)),
    },
    tail: { ...d.tail, metal: d.tail.metal + more },
    fairing: d.fairing.map((s) => s + front) as unknown as AirlinerDef['fairing'], wing: { ...d.wing, lead: d.wing.lead + front },
    tailplane: d.tailplane.map(([s, ...r]) => [s + more, ...r] as const), fin: d.fin.map(([s, ...r]) => [s + more, ...r] as const),
    maps: { ...d.maps, tail: [d.maps.tail[0] - rear, d.maps.tail[1], d.maps.tail[2]] }, dorsal: [d.dorsal![0] + more, d.dorsal![1] + more, d.dorsal![2]],
    engine: { ...d.engine, s: d.engine.s + front },
  };
}
const b37m = stretched('b37m', b38m, -2.24, -1.68), b39m = stretched('b39m', b38m, 1.57, 1.07);

const b763: AirlinerDef = {
  id: 'b763', main: 27.71, nose: 4.95, yc: 4.86,
  body: {
    length: 53.67,
    top: profile([[0, -0.42], [0.08, -0.12], [0.3, 0.14], [0.7, 0.41], [1.25, 0.70], [1.8, 1.14], [2.4, 1.60], [3.2, 2.02], [4.2, 2.35], [5.4, 2.57], [6.8, 2.68], [8.4, 2.70], [36.5, 2.70], [41.5, 2.67], [46, 2.47], [49.6, 2.06], [51.4, 1.62], [52.2, 1.32], [52.8, 1.08], [53.3, 0.86], [53.67, 0.70]]),
    bottom: profile([[0, -0.42], [0.08, -0.78], [0.3, -1.08], [0.8, -1.45], [1.5, -1.78], [2.4, -2.08], [3.8, -2.40], [5.6, -2.62], [8.0, -2.70], [37.0, -2.70], [40, -2.52], [43.3, -2.08], [46.4, -1.40], [50.1, -0.65], [52.1, -0.23], [52.8, 0.00], [53.3, 0.23], [53.67, 0.38]]),
    half: profile([[0, 0], [0.08, 0.36], [0.3, 0.72], [0.8, 1.17], [1.5, 1.58], [2.4, 1.94], [3.6, 2.22], [5.0, 2.40], [6.6, 2.49], [8.2, 2.515], [33.5, 2.515], [36.5, 2.47], [39.5, 2.32], [42.5, 2.02], [45.6, 1.60], [48.7, 1.14], [51.6, 0.70], [52.8, 0.46], [53.3, 0.30], [53.67, 0.16]]),
    mid: profile([[0, -0.42], [0.8, -0.36], [2.4, -0.24], [4.6, -0.10], [8, 0], [32.6, 0], [36.5, 0.20], [41.5, 0.40], [47.6, 0.66], [52, 0.56], [53.67, 0.54]]),
  },
  paint: {
    k: 1.3,
    rings: [1.5, 4.1, 6.9, 9.7, 12.5, 15.3, 18.1, 20.9, 23.7, 26.5, 29.3, 32.1, 34.9, 37.7, 40.5, 43.3, 46.1, 48.9, 51.6],
    windows: { from: 8.0, to: 41.4, y: 0.46, w: 0.27, h: 0.40 },
    doors: [{ s: 6.15, y0: -0.86, y1: 1.02, w: 1.07 }, { s: 43.2, y0: -0.80, y1: 1.06, w: 1.07 }],
    exits: [24.4, 25.5],
    hatches: [{ s: 11.8, y0: -2.28, y1: -1.0, w: 3.4, side: 1 }, { s: 36.6, y0: -2.05, y1: -0.95, w: 1.8, side: 1 }, { s: 39.6, y0: -1.55, y1: -0.85, w: 1.0, side: -1 }],
    panes: [
      [[1.34, 0.035], [2.08, 0.03], [2.12, 0.24], [2.05, 0.44], [1.68, 0.57], [1.48, 0.47], [1.38, 0.24]],
      [[1.62, 0.66], [1.92, 0.605], [2.15, 0.51], [2.45, 0.545], [2.54, 0.63], [2.50, 0.89], [1.92, 0.93], [1.72, 0.81]],
      [[2.60, 0.585], [2.88, 0.63], [3.26, 0.78], [3.34, 0.88], [2.56, 0.90]],
    ],
  },
  tail: { metal: 53.12, pipe: { r: 0.135, out: 0 } },
  fairing: [15.0, 19.6, 29.6, 36.8],
  wing: {
    root: 2.515, lead: 19.9, y: 3.34, sweep: 33.6, dihedral: 5.8, curve: [9, 0.0016, 0.16],
    stations: [[1.2, 10.45, 0.152, 3.4], [2.515, 9.55, 0.150, 3.0], [5.0, 8.02, 0.130, 2.2], [8.2, 6.05, 0.116, 1.4], [12.5, 4.86, 0.108, 0.5], [17.5, 3.52, 0.102, -0.6], [22.9, 2.14, 0.098, -1.5]],
    tip: { steps: 11, step: 0.42, cant: 78, sweep: [0.46, 0.34], taper: 0.70 },
    parts: { start: 1.9, flapIn: [3.05, 8.05], flapOut: [8.2, 17.1], aileron: 21.5 },
    cut: [0.80, 0.745],
    spoilers: [[3.4, 5.6], [8.6, 10.6], [10.65, 12.65], [12.7, 14.7], [14.75, 16.9]],
    slats: [[3.4, 7.2], [8.65, 13.0], [13.05, 17.4], [17.45, 21.6]],
    tracks: [[6.6, 4.4, 0.29], [11.4, 3.8, 0.25], [15.6, 3.1, 0.2]],
    flex: 2.5,
  },
  tailplane: [[46.6, 1.20, 0.7, 6.3, 0.10], [49.6, 1.60, 4.8, 4.2, 0.10], [52.35, 1.98, 8.8, 2.2, 0.095], [52.8, 2.01, 9.2, 1.5, 0.08]],
  elevatorEnd: 8.4,
  fin: [[42.3, 1.45, 9.25, 0.095], [45.1, 2.95, 7.15, 0.10], [46.2, 3.9, 6.5, 0.10], [52.0, 10.3, 2.9, 0.10], [52.45, 10.75, 2.3, 0.085]],
  rudder: [3.05, 10.2],
  maps: { wing: [-13.4, 23, 27], tail: [-27.4, 14, 10], finBase: 1.9 },
  engine: { s: 19.7, y: -2.50, z: 7.92, size: 1.16, flat: 0.045 },
  gear: { z: 4.65, top: 3.38, radius: 0.585, width: 0.44, spread: 0.57, bogie: 1.42, noseTop: 2.95, noseRadius: 0.47, noseWidth: 0.29, noseSpread: 0.31, travel: 0.5, doors: true },
  shade: 66,
};

/** Measurements from Boeing's airport planning document D6-58333, revision Q. */
const b788: AirlinerDef = {
  id: 'b788', main: 28.19, nose: 5.41, yc: 4.88,
  body: {
    length: 55.8,
    top: profile([[0, -1.12], [0.08, -0.84], [0.3, -0.58], [0.7, -0.24], [1.3, 0.19], [2.0, 0.66], [2.8, 1.16], [3.6, 1.62], [4.6, 2.08], [5.8, 2.46], [7.2, 2.74], [8.8, 2.91], [10.5, 2.97], [43.5, 2.97], [46.5, 2.84], [49.5, 2.50], [52.7, 1.80], [54.1, 1.45], [55.8, 0.99]]),
    bottom: profile([[0, -1.12], [0.08, -1.32], [0.3, -1.50], [0.8, -1.72], [1.6, -1.95], [3.1, -2.24], [5.0, -2.52], [7.5, -2.79], [10, -2.94], [12, -2.97], [39.5, -2.97], [42.5, -2.62], [45, -2.10], [48, -1.42], [51, -0.70], [53.95, 0.02], [55.8, 0.47]]),
    half: profile([[0, 0], [0.08, 0.28], [0.3, 0.52], [0.8, 0.88], [1.6, 1.26], [2.6, 1.64], [4.0, 2.04], [5.7, 2.41], [7.5, 2.70], [9.5, 2.86], [11, 2.885], [40, 2.885], [43, 2.70], [46, 2.28], [49, 1.68], [52, 1.06], [54.1, 0.66], [55.8, 0.26]]),
    mid: profile([[0, -1.12], [0.8, -0.98], [1.6, -0.80], [4, -0.44], [8, -0.10], [11, 0], [40, 0], [44, 0.24], [48, 0.58], [52, 0.76], [55.8, 0.73]]),
  },
  paint: {
    k: 1.43,
    rings: [1.55, 5.2, 9.4, 13.2, 17.4, 21.6, 25.8, 30.0, 34.2, 38.4, 42.0, 45.4, 48.6, 51.9, 54.2],
    windows: { from: 8.9, to: 42.2, y: 0.80, w: 0.29, h: 0.47 },
    doors: [{ s: 6.30, y0: -0.40, y1: 1.50, w: 1.07 }, { s: 15.32, y0: -0.40, y1: 1.50, w: 1.07 }, { s: 32.39, y0: -0.40, y1: 1.50, w: 1.07 }, { s: 43.56, y0: -0.24, y1: 1.62, w: 1.07 }],
    exits: [],
    hatches: [{ s: 11.0, y0: -2.28, y1: -0.58, w: 2.7, side: 1 }, { s: 37.21, y0: -2.12, y1: -0.42, w: 2.7, side: 1 }, { s: 41.66, y0: -2.02, y1: -0.86, w: 1.0, side: -1 }],
    panes: [
      [[2.02, 0.03], [3.02, 0.028], [3.10, 0.24], [3.12, 0.50], [2.98, 0.66], [2.66, 0.72], [2.34, 0.62], [2.12, 0.34]],
      [[2.78, 0.79], [3.10, 0.73], [3.42, 0.70], [3.86, 0.745], [4.16, 0.83], [4.02, 0.93], [3.52, 1.02], [3.02, 1.01], [2.80, 0.92]],
    ],
  },
  tail: { metal: 54.1, pipe: { r: 0.235, out: 0.11 } },
  fairing: [16.2, 20.4, 31.2, 36.6],
  wing: {
    root: 2.885, lead: 19.4, y: 3.62, sweep: 33.6, dihedral: 6.4, curve: [9, 0.0018, 0.2],
    stations: [[1.3, 12.3, 0.140, 3.2], [2.885, 11.2, 0.138, 2.8], [6.2, 9.1, 0.122, 2.0], [9.7, 7.15, 0.110, 1.4], [14.5, 6.0, 0.102, 0.6], [20, 4.5, 0.097, -0.4], [25, 3.1, 0.094, -1.2], [27.2, 2.42, 0.092, -1.5]],
    // the raked tip: swept far back, hardly bent upwards
    tip: { steps: 11, step: 0.265, cant: 15, sweep: [0.62, 1.15], taper: 0.88 },
    parts: { start: 2.1, flapIn: [3.5, 9.2], flapOut: [9.9, 19.6], aileron: 25.2 },
    cut: [0.80, 0.755],
    spoilers: [[4.0, 6.4], [10.2, 12.3], [12.35, 14.4], [14.45, 16.5], [16.55, 18.7]],
    slats: [[4.2, 8.6], [10.6, 15.4], [15.45, 20.2], [20.25, 26.2]],
    tracks: [[8.9, 4.3, 0.29], [14.7, 3.9, 0.26], [19.0, 3.3, 0.21]],
    flex: 4.6,
  },
  tailplane: [[46.6, 0.42, 0.6, 6.5, 0.10], [48.9, 0.86, 3.2, 4.9, 0.10], [54.2, 1.94, 9.1, 2.35, 0.095], [55.1, 2.04, 9.85, 1.35, 0.08]],
  elevatorEnd: 8.9,
  fin: [[43.5, 2.5, 8.6, 0.095], [44.9, 3.1, 7.35, 0.10], [46.0, 4.2, 6.6, 0.10], [52.3, 10.9, 2.95, 0.10], [53.0, 11.55, 2.3, 0.09], [53.7, 11.95, 1.55, 0.08]],
  rudder: [3.3, 10.7],
  maps: { wing: [-13.2, 24, 32], tail: [-29.6, 16, 11], finBase: 2.1 },
  engine: { s: 17.76, y: -2.12, z: 9.73, size: 1.5, flat: 0.03, teeth: true },
  gear: { z: 4.9, top: 3.5, radius: 0.635, width: 0.5, spread: 0.65, bogie: 1.46, noseTop: 3.1, noseRadius: 0.51, noseWidth: 0.36, noseSpread: 0.37, travel: 0.5, doors: true },
  shade: 72,
};

/**
 * Measurements from Boeing's airport planning document D6-58329-2, revision G; the outline of body, wing and tail was traced on its drawing
 * of the 777-300ER. The tail end was drawn after photographs.
 */
const b77w: AirlinerDef = {
  id: 'b77w', main: 37.11, nose: 5.89, yc: 5.66,
  body: {
    length: 73.08,
    top: profile([[0, -0.62], [0.08, -0.40], [0.2, -0.16], [0.45, 0.12], [0.8, 0.36], [1.05, 0.49], [1.25, 0.64], [1.5, 0.87], [2.0, 1.28], [2.4, 1.51], [2.8, 1.70], [3.3, 1.90], [3.8, 2.08], [4.5, 2.30], [5.2, 2.48], [6, 2.65], [7, 2.83], [8, 2.98], [9, 3.07], [10.4, 3.10], [57, 3.10], [60, 3.03], [62, 2.95], [64, 2.80], [66, 2.58], [68, 2.33], [70, 2.09], [71.6, 1.92], [73.08, 1.77]]),
    bottom: profile([[0, -0.62], [0.08, -0.84], [0.2, -1.03], [0.45, -1.27], [0.8, -1.51], [1.25, -1.72], [2, -1.98], [2.8, -2.22], [3.8, -2.49], [5.2, -2.78], [6, -2.90], [7, -3.01], [8.5, -3.08], [10, -3.10], [53.8, -3.10], [55, -3.07], [56, -2.99], [57, -2.87], [58, -2.71], [59, -2.51], [60, -2.29], [62, -1.84], [64, -1.39], [66, -0.95], [68, -0.50], [70, -0.05], [72, 0.40], [73.08, 0.63]]),
    half: profile([[0, 0], [0.08, 0.25], [0.2, 0.40], [0.45, 0.62], [0.8, 0.86], [1.25, 1.11], [2, 1.46], [2.8, 1.77], [3.8, 2.09], [5.2, 2.47], [6, 2.66], [7, 2.85], [8, 2.99], [9, 3.07], [10.2, 3.10], [54.5, 3.10], [56, 3.06], [58, 2.94], [60, 2.73], [62, 2.44], [64, 2.05], [66, 1.62], [68, 1.24], [69, 1.05], [70, 0.82], [71, 0.57], [72, 0.31], [72.6, 0.16], [73.08, 0.04]]),
    mid: profile([[0, -0.62], [0.8, -0.55], [2, -0.35], [4.5, -0.15], [8, -0.03], [10, 0], [53.8, 0], [58, 0.20], [62, 0.55], [66, 0.82], [70, 1.02], [73.08, 1.20]]),
  },
  paint: {
    k: 1.5, cone: 1.08,
    rings: [3.9, 5.75, 9.2, 13.9, 18.6, 23.3, 27.6, 31.6, 35.6, 39.6, 43.6, 48.2, 52.9, 57.6, 61.2, 64.4, 68.0, 71.2],
    windows: { from: 8.08, to: 58.5, y: 0.43, w: 0.26, h: 0.39 },
    doors: [6.74, 17.07, 32.92, 46.46, 59.67].map((s) => ({ s, y0: -0.54, y1: 1.34, w: 1.07 })),
    exits: [],
    hatches: [{ s: 11.8, y0: -2.62, y1: -0.70, w: 2.7, side: 1 }, { s: 51.2, y0: -2.62, y1: -0.80, w: 2.05, side: 1 }, { s: 56.5, y0: -2.40, y1: -1.30, w: 0.95, side: 1 }],
    panes: [
      [[1.26, 0.035], [1.90, 0.03], [1.95, 0.25], [1.98, 0.45], [1.98, 0.62], [1.74, 0.87], [1.50, 0.70], [1.34, 0.42]],
      [[1.86, 0.955], [2.14, 0.71], [2.48, 0.81], [2.34, 1.17]],
      [[2.46, 1.185], [2.60, 0.845], [2.98, 0.945], [2.91, 1.20]],
    ],
  },
  tail: { metal: 73.08, notch: { s: 72.02, y: 1.18, h: 0.46 } },
  fairing: [22.0, 27.4, 40.4, 45.6],
  wing: {
    root: 3.1, lead: 26.89, y: 4.18, sweep: 34.36, dihedral: 5.7, curve: [10, 0.0011, 0.13],
    stations: [[1.4, 14.4, 0.140, 3.2], [3.1, 13.23, 0.138, 2.8], [6.5, 10.88, 0.122, 2.0], [10.6, 8.30, 0.110, 1.3], [12.4, 7.68, 0.106, 1.1], [18, 5.77, 0.100, 0.2], [24, 3.76, 0.096, -0.8], [28, 2.68, 0.094, -1.3], [31.2, 2.12, 0.092, -1.6]],
    // the raked tip: the front edge turns sharply backwards, hardly upwards
    tip: { steps: 8, step: 0.152, cant: 9, sweep: [1.30, 0.22], taper: 0.70 },
    parts: { start: 2.3, flapIn: [3.7, 10.2], flapOut: [11.2, 22.8], aileron: 29.6 },
    cut: [0.80, 0.76],
    spoilers: [[4.2, 7.4], [11.6, 14.3], [14.35, 17.0], [17.05, 19.7], [19.75, 22.4]],
    slats: [[4.3, 8.3], [10.9, 17.2], [17.25, 23.6], [23.65, 30.6]],
    tracks: [[8.4, 4.7, 0.31], [13.9, 4.3, 0.28], [19.3, 3.7, 0.23]],
    flex: 3.8,
  },
  tailplane: [[63.3, 0.80, 0.7, 6.8, 0.10], [65.0, 1.02, 2.81, 5.9, 0.10], [70.44, 1.88, 9.5, 2.98, 0.095], [71.75, 2.03, 10.72, 2.05, 0.075]],
  elevatorEnd: 9.9,
  fin: [[60.15, 2.0, 8.85, 0.095], [61.0, 2.85, 8.32, 0.10], [62.05, 3.92, 7.68, 0.10], [69.5, 11.5, 3.15, 0.10], [70.45, 12.4, 2.56, 0.09], [71.3, 12.82, 1.9, 0.07]],
  rudder: [3.3, 12.05],
  maps: { wing: [-13.2, 25.8, 34.6], tail: [-37.7, 15.6, 11.5], finBase: 1.95 },
  dorsal: [58.4, 62.4, 4.2],
  engine: { s: 25.76, y: -2.80, z: 9.61, size: 1.59, flat: 0, blades: 22 },
  gear: { z: 5.485, top: 4.15, radius: 0.66, width: 0.53, spread: 0.70, bogie: 2.93, three: true, tilt: 0.2, noseTop: 3.55, noseRadius: 0.546, noseWidth: 0.42, noseSpread: 0.44, travel: 0.5, doors: true },
  shade: 90,
};

/** The freighter: no cabin windows, a crew door, and a large cargo door on the left. */
const cargoPaint: BodyPaint = { ...b763.paint, windows: null, exits: [], doors: [b763.paint.doors[0]!], hatches: [...b763.paint.hatches, { s: 10.1, y0: -0.88, y1: 1.72, w: 3.4, side: -1 }] };
const b763fw: AirlinerDef = { ...b763, id: 'b763fw', paint: cargoPaint };
const b763f: AirlinerDef = {
  ...b763, id: 'b763f', paint: cargoPaint,
  wing: { ...b763.wing, stations: [...b763.wing.stations.slice(0, -1), [22.3, 2.28, 0.098, -1.5]], tip: { steps: 8, step: 0.19, cant: 26, sweep: [0.62, 0.55], taper: 0.72 } },
};

export const TYPES: Record<TypeId, AirlinerDef> = { a321, b738, b37m, b38m, b39m, b77w, b788, b763, b763f, b763fw };

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export { smooth };
export const bulgeOf = (d: AirlinerDef) => (s: number) => smooth(d.fairing[0], d.fairing[1], s) * (1 - smooth(d.fairing[2], d.fairing[3], s));

/** A point on the skin: `s` metres from the nose, `a` radians from the top, positive to the right. `off` lifts it off the skin. */
export function bodyPointOf(d: AirlinerDef): (s: number, a: number, off?: number) => V3 {
  const { top, bottom, half, mid } = d.body, bulge = bulgeOf(d), k = d.paint.k;
  return (s, a, off = 0) => {
    const c = Math.cos(a), n = Math.sin(a), m = mid(s);
    const y = c > 0 ? c * (top(s) - m + off) : c * (m - bottom(s) + off);
    let z = n * (half(s) + off), dy = 0;
    const b = bulge(s);
    if (b > 0) {
      z *= 1 + 0.13 * b * smooth(1.45, 2.2, Math.abs(a)) * smooth(0, 0.55, Math.abs(n));
      dy = -0.36 * k * b * smooth(1.9, 2.75, Math.abs(a));
    }
    return [d.main - s, d.yc + m + y + dy, z];
  };
}

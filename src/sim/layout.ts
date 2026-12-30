/**
 * Nathan's sketch as data. Everything drawn on the ground and every route comes from here, so pavement,
 * painted lines and aircraft always agree.
 *
 * Metres. X runs left to right with 0 at the middle; Z runs top to bottom of the sketch with 0 on the
 * runway 1 centreline. Up on the sketch is north. In reference/sketch.jpg:
 * X = (pixelX - 1057) * 1.347, Z = (pixelY - 775) * 1.347.
 */
import { roundedPath, type Corner, type P2 } from './path';

export const SKETCH_SCALE = 1.347;
export const SKETCH_ORIGIN: P2 = [1057, 775];

export interface Runway {
  id: 1 | 2 | 3;
  z: number;
  /** Ends of the paved strip. */
  x0: number;
  x1: number;
  /** Landing thresholds, for traffic moving right (from the left end) and left (from the right end). */
  thresholdL: number;
  thresholdR: number;
  /** Numbers painted at the left end and at the right end. */
  nameL: string;
  nameR: string;
}
export const RUNWAY_WIDTH = 64;
export const RUNWAY_SHOULDER = 9;
export const RUNWAYS: readonly Runway[] = [
  { id: 1, z: 0, x0: -1273, x1: 1300, thresholdL: -680, thresholdR: 1091, nameL: '09L', nameR: '27R' },
  { id: 2, z: 431, x0: -1327, x1: 1300, thresholdL: -990, thresholdR: 1051, nameL: '09C', nameR: '27C' },
  { id: 3, z: 943, x0: -1300, x1: 1300, thresholdL: -1003, thresholdR: 1091, nameL: '09R', nameR: '27L' },
];

export const TAXI_WIDTH = 36;
export const Z_TWA = -249;
export const Z_LANE = -411;
export const Z_TWB = 195;
export const Z_TWC = 714;
export const X_CENTRE = 141;
export const X_SECOND = 333;
export const X_RIGHT = 1051;
export const Z_TERMINAL = -700;

/** 'concrete' is the pale yellow of the sketch, 'dark' its dark grey pencil. */
export type Pavement = 'concrete' | 'dark' | 'runway' | 'apron';
export interface Taxiway {
  id: string;
  corners: readonly Corner[];
  pavement: Pavement;
  /** Paved width; 0 draws only the painted line. */
  width?: number;
}

const R1 = 0, R2 = 431, R3 = 943;
export const TAXIWAYS: readonly Taxiway[] = [
  // Taxiway A, from the left end of runway 1 round to the right-hand side
  { id: 'A-loop', pavement: 'concrete', corners: [[-1080, R1], [-1256, R1, 78], [-1256, Z_TWA, 105], [-1120, Z_TWA]] },
  { id: 'A-dark', pavement: 'dark', corners: [[-1140, Z_TWA], [-285, Z_TWA]] },
  { id: 'A-pale', pavement: 'concrete', corners: [[-300, Z_TWA], [X_RIGHT, Z_TWA, 115], [X_RIGHT, -60]] },
  // Links from taxiway A to runway 1
  { id: 'A1-r', pavement: 'dark', corners: [[-790, Z_TWA], [-869, Z_TWA, 52], [-869, R1, 78], [-705, R1]] },
  { id: 'A1-l', pavement: 'dark', corners: [[-948, Z_TWA], [-869, Z_TWA, 52], [-869, -150]] },
  { id: 'A2-r', pavement: 'dark', corners: [[-440, Z_TWA], [-519, Z_TWA, 52], [-519, R1, 78], [-405, R1]] },
  { id: 'A2-l', pavement: 'dark', corners: [[-598, Z_TWA], [-519, Z_TWA, 52], [-519, -150]] },
  // Short dark stub drawn beside that link, without a taxi line
  { id: 'A2-stub', pavement: 'dark', width: 26, corners: [[-478, -178], [-350, -70], [-290, -30]] },
  // Centre crossing, through all three runways
  { id: 'M-1', pavement: 'concrete', corners: [[X_CENTRE, Z_TWA], [X_CENTRE, 40]] },
  { id: 'M-1d', pavement: 'dark', corners: [[X_CENTRE, Z_TWA + 18], [X_CENTRE, -20]] },
  { id: 'M-1l', pavement: 'concrete', corners: [[X_CENTRE - 85, Z_TWA], [X_CENTRE, Z_TWA, 55], [X_CENTRE, -150]] },
  { id: 'M-1r', pavement: 'concrete', corners: [[X_CENTRE + 85, Z_TWA], [X_CENTRE, Z_TWA, 55], [X_CENTRE, -150]] },
  { id: 'M-2', pavement: 'concrete', corners: [[X_CENTRE, 20], [X_CENTRE, 860]] },
  { id: 'M-3l', pavement: 'concrete', corners: [[X_CENTRE, 800], [X_CENTRE, R3, 82], [-30, R3]] },
  { id: 'M-3r', pavement: 'concrete', corners: [[X_CENTRE, 800], [X_CENTRE, R3, 82], [370, R3]] },
  // Second crossing of runway 1, and the angled exit beside it
  { id: 'N', pavement: 'concrete', corners: [[X_SECOND, Z_TWA], [X_SECOND, Z_TWB]] },
  { id: 'N-l', pavement: 'concrete', corners: [[X_SECOND - 80, Z_TWA], [X_SECOND, Z_TWA, 50], [X_SECOND, -150]] },
  { id: 'N-exit', pavement: 'concrete', corners: [[700, Z_TWA], [598, Z_TWA, 90], [352, R1, 110], [200, R1]] },
  { id: 'N-exit-d', pavement: 'dark', corners: [[552, -202], [352, R1, 110], [200, R1]] },
  // Link at the right-hand side of runway 1, curling onto the runway from both sides
  { id: 'P-top', pavement: 'concrete', corners: [[790, Z_TWA], [718, Z_TWA, 48], [718, R1, 74], [600, R1]] },
  { id: 'P-top-d', pavement: 'dark', corners: [[718, Z_TWA + 18], [718, R1, 74], [600, R1]] },
  { id: 'P-top2', pavement: 'concrete', corners: [[640, Z_TWA], [718, Z_TWA, 48], [718, -150]] },
  { id: 'P-bottom', pavement: 'concrete', corners: [[560, Z_TWB], [718, Z_TWB, 92], [718, R1, 74], [600, R1]] },
  // Far-right taxiway, straight through every runway with a curve onto each one
  { id: 'R', pavement: 'concrete', corners: [[X_RIGHT, -140], [X_RIGHT, R3, 88], [925, R3]] },
  { id: 'R-1t', pavement: 'concrete', corners: [[X_RIGHT, -130], [X_RIGHT, R1, 80], [945, R1]] },
  { id: 'R-1b', pavement: 'concrete', corners: [[X_RIGHT, 130], [X_RIGHT, R1, 80], [945, R1]] },
  { id: 'R-2t', pavement: 'concrete', corners: [[X_RIGHT, 300], [X_RIGHT, R2, 80], [915, R2]] },
  { id: 'R-2b', pavement: 'concrete', corners: [[X_RIGHT, 562], [X_RIGHT, R2, 80], [915, R2]] },
  // Taxiway B between runways 1 and 2, with its curved exits from runway 2
  { id: 'B', pavement: 'concrete', corners: [[-150, Z_TWB], [600, Z_TWB]] },
  { id: 'B-e1', pavement: 'concrete', corners: [[60, R2], [-118, R2, 76], [-6, Z_TWB, 78], [110, Z_TWB]] },
  { id: 'B-e2', pavement: 'concrete', corners: [[-140, R2], [-368, R2, 84], [-262, Z_TWB, 84], [-140, Z_TWB]] },
  { id: 'B-e2f', pavement: 'concrete', corners: [[-520, R2], [-405, R2, 150], [-262, Z_TWB, 84], [-140, Z_TWB]] },
  // Curves from taxiway B up towards runway 1, at both crossings
  { id: 'B-m', pavement: 'concrete', corners: [[55, Z_TWB], [X_CENTRE, Z_TWB, 52], [X_CENTRE, 110]] },
  { id: 'B-n', pavement: 'concrete', corners: [[245, Z_TWB], [X_SECOND, Z_TWB, 52], [X_SECOND, 110]] },
  // Loop above the left end of runway 2
  { id: 'L', pavement: 'concrete', corners: [[-735, R2], [-826, R2, 74], [-826, 182, 70], [-1262, 182, 90], [-1262, R2, 78], [-1140, R2]] },
  // Taxiway C, along the top of runway 3
  { id: 'C', pavement: 'concrete', corners: [[X_CENTRE - 10, Z_TWC], [-1165, Z_TWC, 92], [-1165, R3, 78], [-1050, R3]] },
  { id: 'C-t', pavement: 'concrete', corners: [[X_CENTRE - 82, Z_TWC], [X_CENTRE, Z_TWC, 52], [X_CENTRE, 620]] },
  { id: 'C-b', pavement: 'concrete', corners: [[X_CENTRE - 82, Z_TWC], [X_CENTRE, Z_TWC, 52], [X_CENTRE, 806]] },
  // Angled exit from runway 3
  { id: 'C-x', pavement: 'concrete', corners: [[600, R3], [716, R3, 190], [1012, 706, 90], [X_RIGHT, 560, 120], [X_RIGHT, 480]] },
  // Apron taxi lane and its links to taxiway A
  { id: 'LANE', pavement: 'apron', corners: [[-560, Z_LANE], [700, Z_LANE]] },
  { id: 'LANE-r', pavement: 'concrete', corners: [[690, Z_LANE], [815, Z_LANE, 84], [815, Z_TWA, 40], [860, Z_TWA]] },
  { id: 'LANE-r2', pavement: 'concrete', corners: [[815, -340], [815, Z_TWA, 48], [745, Z_TWA]] },
  { id: 'LANE-l', pavement: 'dark', corners: [[-840, Z_TWA], [-748, Z_TWA, 120], [-600, Z_LANE, 60], [-556, Z_LANE]] },
  { id: 'LANE-l2', pavement: 'dark', corners: [[-600, Z_TWA], [-716, Z_TWA, 52], [-660, -345]] },
  { id: 'LANE-m1', pavement: 'concrete', corners: [[-420, Z_LANE], [-333, Z_LANE, 52], [-333, Z_TWA, 52], [-415, Z_TWA]] },
  { id: 'LANE-m2', pavement: 'concrete', corners: [[-246, Z_LANE], [-333, Z_LANE, 52], [-333, Z_TWA, 52], [-250, Z_TWA]] },
  // Turning circles
  { id: 'T1', pavement: 'apron', width: 0, corners: [[-10, Z_LANE], [74, Z_LANE, 46], [74, -352]] },
  { id: 'T1b', pavement: 'apron', width: 0, corners: [[158, Z_LANE], [74, Z_LANE, 46], [74, -352]] },
  { id: 'T2', pavement: 'apron', width: 0, corners: [[270, Z_LANE], [354, Z_LANE, 46], [354, -358]] },
  { id: 'T2b', pavement: 'apron', width: 0, corners: [[438, Z_LANE], [354, Z_LANE, 46], [354, -358]] },
  // Hangar driveways, dark in the sketch and without taxi lines
  { id: 'H1', pavement: 'dark', width: 46, corners: [[-1006, Z_TWA], [-1006, -525, 60], [-968, -563]] },
  { id: 'H2', pavement: 'dark', width: 40, corners: [[-1052, Z_TWA], [-1127, -422, 50], [-1127, -470]] },
  // Road of the fire trucks: from their station over taxiway A to the runway nearest the terminal. Not in the sketch
  { id: 'F', pavement: 'dark', width: 9, corners: [[-800, -462], [-800, -150, 30], [-650, -150, 30], [-650, -30]] },
  // The insides of the tightest corners are paved a little wider, as at real airports, because the wheels of a 777 cut them. Not in the sketch
  { id: 'X-r', pavement: 'concrete', corners: [[815, -330], [815, Z_TWA, 57], [900, Z_TWA]] },
  { id: 'X-m', pavement: 'concrete', corners: [[-245, Z_LANE], [-333, Z_LANE, 65], [-333, Z_TWA, 65], [-245, Z_TWA]] },
  { id: 'X-c', pavement: 'concrete', corners: [[X_CENTRE - 90, Z_TWC], [X_CENTRE, Z_TWC, 63], [X_CENTRE, 620]] },
  { id: 'X-b', pavement: 'concrete', corners: [[X_CENTRE - 90, Z_TWB], [X_CENTRE, Z_TWB, 63], [X_CENTRE, 105]] },
  { id: 'X-n', pavement: 'concrete', corners: [[X_SECOND - 90, Z_TWB], [X_SECOND, Z_TWB, 63], [X_SECOND, 105]] },
  { id: 'X-a', pavement: 'concrete', corners: [[X_CENTRE - 90, Z_TWA], [X_CENTRE, Z_TWA, 66], [X_CENTRE, -155]] },
  { id: 'X-s', pavement: 'concrete', corners: [[X_SECOND - 90, Z_TWA], [X_SECOND, Z_TWA, 61], [X_SECOND, -155]] },
  { id: 'X-l', pavement: 'concrete', corners: [[-826, 290], [-826, 182, 77], [-960, 182]] },
  { id: 'X-k', pavement: 'dark', corners: [[-520, Z_LANE], [-600, Z_LANE, 95], [-681, -322]] },
];
/** Taxiways that have pavement but no orange line, as drawn. */
export const UNPAINTED = new Set(['A2-stub', 'H1', 'H2', 'F', 'M-1d', 'N-exit-d', 'P-top-d', 'X-r', 'X-m', 'X-c', 'X-b', 'X-n', 'X-a', 'X-s', 'X-l', 'X-k']);

export const taxiPath = (t: Taxiway): P2[] => roundedPath(t.corners);

export interface TurnPad { x: number; z: number; r: number; box: readonly [number, number, number, number] }
/** Sized so that an aircraft can go round while others pass on the lane and on taxiway A. */
export const TURN_PADS: readonly TurnPad[] = [
  { x: 74, z: -330, r: 25, box: [10, -390, 138, -284] },
  { x: 354, z: -330, r: 25, box: [272, -390, 436, -284] },
];

export interface Stand {
  id: string; kind: 'passenger' | 'cargo' | 'hangar'; x: number; /** Nose-wheel stop. */ stopZ: number;
  /** Hangars: the way from taxiway A to the stop inside, and how far before the end aircraft wait for the tug. */
  way?: readonly Corner[]; pause?: number;
}
export const STANDS: readonly Stand[] = [
  { id: 'C1', kind: 'cargo', x: -532, stopZ: -676 },
  { id: 'C2', kind: 'cargo', x: -370, stopZ: -676 },
  { id: '1', kind: 'passenger', x: 61, stopZ: -650 },
  { id: '2', kind: 'passenger', x: 200, stopZ: -650 },
  { id: '3', kind: 'passenger', x: 338, stopZ: -650 },
  { id: '4', kind: 'passenger', x: 476, stopZ: -650 },
  { id: '5', kind: 'passenger', x: 613, stopZ: -650 },
];

/**
 * The two hangars on the left of the sketch. Aircraft taxi up the dark driveways, stop at the door, and are towed inside.
 * Hangar 1 stands at 45 degrees and is deep enough for a 767; hangar 2 takes the smaller types.
 */
export const HANGAR_STANDS: readonly Stand[] = [
  { id: 'H1', kind: 'hangar', x: -1006, stopZ: -617, way: [[-1006, Z_TWA, 45], [-1006, -525, 60], [-914, -617]], pause: 96 },
  { id: 'H2', kind: 'hangar', x: -1052, stopZ: -529, way: [[-1052, Z_TWA, 45], [-1127, -422, 50], [-1127, -529]], pause: 80 },
];

export type Rect = readonly [x0: number, z0: number, x1: number, z1: number];
export interface Area { rect: Rect; pavement: Pavement; radius?: number; angle?: number }
/** Large paved areas. `angle` turns the rectangle about its own centre, in radians. */
export const AREAS: readonly Area[] = [
  { rect: [-712, -850, 712, -395], pavement: 'apron', radius: 6 },
  // road side: lorry yard behind the cargo hall, kerb and car parks behind the terminal
  { rect: [-664, -912, -252, -848], pavement: 'dark', radius: 4 },
  { rect: [60, -915, 520, -822], pavement: 'apron', radius: 2 },
  { rect: [-70, -1026, 70, -938], pavement: 'dark', radius: 3 }, { rect: [510, -1026, 640, -938], pavement: 'dark', radius: 3 },
  { rect: [85, -1028, 500, -928], pavement: 'dark', radius: 3 },
  { rect: [-94, -400, 700, -225], pavement: 'apron', radius: 4 },
  { rect: [-1059, -582, -929, -492], pavement: 'dark', angle: 0.785, radius: 3 },
  { rect: [-1232, -470, -1040, -410], pavement: 'dark', radius: 4 },
  // in front of the fire station
  { rect: [-808, -488, -724, -446], pavement: 'dark', radius: 3 },
];
/** Public roads behind the buildings. They join the country roads at the northern edge. */
export interface Road { corners: readonly Corner[]; width: number }
export const ROADS: readonly Road[] = [
  // in from the north, once round in front of the terminal, and out again
  { width: 15, corners: [[290, -1240], [290, -1044]] },
  { width: 12, corners: [[290, -1044], [-92, -1044, 26], [-92, -896, 26], [670, -896, 26], [670, -1044, 26], [290, -1044]] },
  { width: 10, corners: [[-92, -1044], [-420, -1044, 24], [-420, -905]] },
];
/** Car parks in the open: rows of parked cars run along X. */
export const CAR_PARKS: readonly Rect[] = [[-66, -1022, 66, -942], [514, -1022, 636, -942]];

/** Pale boxes over the runway ends, and the chevron box, as drawn. */
export const RUNUPS: readonly { runway: 1 | 2; x0: number; x1: number }[] = [
  { runway: 1, x0: -1273, x1: -1024 },
  { runway: 2, x0: 1057, x1: 1300 },
];
export const CHEVRON = { runway: 3 as const, x0: -1300, x1: -1212 };

/** Grass islands on the apron side of taxiway A, light green in the sketch. */
export const ISLANDS: readonly { rect: Rect; radius: number }[] = [
  { rect: [-640, -389, -356, -272], radius: 44 },
  { rect: [-309, -389, -102, -272], radius: 50 },
  { rect: [707, -374, 790, -272], radius: 14 },
];
/** Grass with a white look inside the runway 2 loop. */
export const LOOP_ISLAND: Rect = [-1240, 204, -848, 380];

export interface Building { id: 'terminal' | 'cargo' | 'hangar1' | 'hangar2' | 'fire' | 'crew'; x: number; z: number; w: number; d: number; h: number; angle: number }
export const BUILDINGS: readonly Building[] = [
  { id: 'terminal', x: 290, z: -768, w: 756, d: 104, h: 24, angle: 0 },
  { id: 'cargo', x: -458, z: -800, w: 390, d: 104, h: 17, angle: 0 },
  { id: 'hangar1', x: -934, z: -597, w: 118, d: 96, h: 30, angle: 0.785 },
  { id: 'hangar2', x: -1142, z: -508, w: 128, d: 78, h: 24, angle: 0 },
  // every airport with airliners has to have one, so it is here although the sketch does not show it, like the tower
  { id: 'fire', x: -770, z: -501, w: 58, d: 26, h: 9, angle: 0 },
  // the ground crews' station, between the cargo hall and the terminal, so that no stand is far away
  { id: 'crew', x: -180, z: -742, w: 120, d: 34, h: 10, angle: 0 },
];
/** Middle of each door of the fire station, one per truck; the doors face the runways. */
export const FIRE_BAYS: readonly number[] = [-787, -775.5, -764];
export const TOWER: P2 = [-150, -838];

/**
 * PAPI (Precision Approach Path Indicator) lights: the black and red dots beside each runway in the sketch; papi.ts
 * says how they work. The nearest unit stands 15 m from the runway edge, as the standard asks.
 *
 * Two things follow the standard rather than the sketch:
 * - Distance past the landing threshold. It has to be about 320 m or more so that the wheels of a large aircraft
 *   clear the threshold, so all groups but those of runway 3 on the right were moved along.
 * - Side. The row belongs on the pilot's left; a second one may stand on the right. Where the sketch has only the
 *   right-hand row, a left-hand one is added (`added`). Runway 1 from the left has no room for it: a taxiway is there.
 */
export interface Papi { runway: 1 | 2 | 3; x: number; z: number; /** Travel direction of the traffic it serves. */ faces: 1 | -1; added?: true }
export const PAPIS: readonly Papi[] = [
  { runway: 1, x: -340, z: R1 + 60, faces: 1 },
  { runway: 1, x: 760, z: R1 - 60, faces: -1 }, { runway: 1, x: 760, z: R1 + 60, faces: -1, added: true },
  { runway: 2, x: -650, z: R2 + 60, faces: 1 }, { runway: 2, x: -650, z: R2 - 60, faces: 1, added: true },
  { runway: 2, x: 711, z: R2 - 60, faces: -1 }, { runway: 2, x: 711, z: R2 + 60, faces: -1 },
  { runway: 3, x: -663, z: R3 - 60, faces: 1 },
  { runway: 3, x: 586, z: R3 - 60, faces: -1 }, { runway: 3, x: 586, z: R3 + 60, faces: -1 },
];
/** Where along the runway the PAPI for one direction stands. The aiming-point stripes start level with it. */
export const papiX = (runway: 1 | 2 | 3, faces: 1 | -1): number => PAPIS.find((p) => p.runway === runway && p.faces === faces)!.x;

/** Hold lines are this far from every runway centreline. */
export const HOLD_DISTANCE = 88;
/** Hold points: the dots on the orange lines, where aircraft stop before a runway. */
export const HOLDS: readonly { x: number; z: number; /** Line direction in radians, 0 = along X. */ a: number; line: string; /** Half the width of the pavement there, where it is wider than one taxiway. */ half?: number }[] = [
  { x: -1256, z: -88, a: Math.PI / 2, line: 'A-loop' },
  { x: -869, z: -88, a: Math.PI / 2, line: 'A1-r' },
  { x: -519, z: -88, a: Math.PI / 2, line: 'A2-r' },
  { x: X_CENTRE, z: -88, a: Math.PI / 2, line: 'M-1' },
  { x: X_CENTRE, z: 88, a: Math.PI / 2, line: 'M-2' },
  { x: X_CENTRE, z: 343, a: Math.PI / 2, line: 'M-2' },
  { x: X_CENTRE, z: 519, a: Math.PI / 2, line: 'M-2' },
  { x: X_CENTRE, z: R3 - HOLD_DISTANCE, a: Math.PI / 2, line: 'M-3l' },
  { x: X_SECOND, z: -88, a: Math.PI / 2, line: 'N' },
  { x: X_SECOND, z: 88, a: Math.PI / 2, line: 'N' },
  { x: 718, z: -88, a: Math.PI / 2, line: 'P-top' },
  { x: 718, z: 88, a: Math.PI / 2, line: 'P-bottom' },
  { x: X_RIGHT, z: -88, a: Math.PI / 2, line: 'R-1t' },
  { x: X_RIGHT, z: 88, a: Math.PI / 2, line: 'R-1b' },
  { x: X_RIGHT, z: 343, a: Math.PI / 2, line: 'R-2t' },
  { x: X_RIGHT, z: 519, a: Math.PI / 2, line: 'R-2b' },
  { x: X_RIGHT, z: R3 - HOLD_DISTANCE, a: Math.PI / 2, line: 'R' },
  { x: -1165, z: R3 - HOLD_DISTANCE, a: Math.PI / 2, line: 'C' },
  // one line across both curves between taxiway B and runway 2; aircraft enter here to roll back to the loop
  { x: -338, z: 343, a: Math.PI / 2, line: 'B-e2f', half: 34 },
  { x: -826, z: 343, a: Math.PI / 2, line: 'L' },
  { x: -1262, z: 343, a: Math.PI / 2, line: 'L' },
];

/** Area covered by the ground maps. */
export const MAP_RECT: Rect = [-1560, -1100, 1560, 1240];

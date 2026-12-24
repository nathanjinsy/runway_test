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
  { id: 'H1', pavement: 'dark', width: 46, corners: [[-1006, Z_TWA], [-1006, -400, 60], [-992, -520]] },
  { id: 'H2', pavement: 'dark', width: 40, corners: [[-1052, Z_TWA], [-1100, -360, 40], [-1122, -430]] },
];
/** Taxiways that have pavement but no orange line, as drawn. */
export const UNPAINTED = new Set(['A2-stub', 'H1', 'H2', 'M-1d', 'N-exit-d', 'P-top-d']);

export const taxiPath = (t: Taxiway): P2[] => roundedPath(t.corners);

export interface TurnPad { x: number; z: number; r: number; box: readonly [number, number, number, number] }
export const TURN_PADS: readonly TurnPad[] = [
  { x: 74, z: -323, r: 30, box: [10, -390, 138, -284] },
  { x: 354, z: -323, r: 36, box: [272, -390, 436, -284] },
];

export interface Stand { id: string; kind: 'passenger' | 'cargo'; x: number; /** Nose-wheel stop. */ stopZ: number }
export const STANDS: readonly Stand[] = [
  { id: 'C1', kind: 'cargo', x: -532, stopZ: -676 },
  { id: 'C2', kind: 'cargo', x: -370, stopZ: -676 },
  { id: '1', kind: 'passenger', x: 61, stopZ: -650 },
  { id: '2', kind: 'passenger', x: 200, stopZ: -650 },
  { id: '3', kind: 'passenger', x: 338, stopZ: -650 },
  { id: '4', kind: 'passenger', x: 476, stopZ: -650 },
  { id: '5', kind: 'passenger', x: 613, stopZ: -650 },
];

export type Rect = readonly [x0: number, z0: number, x1: number, z1: number];
export interface Area { rect: Rect; pavement: Pavement; radius?: number; angle?: number }
/** Large paved areas. `angle` turns the rectangle about its own centre, in radians. */
export const AREAS: readonly Area[] = [
  { rect: [-712, -960, 712, -395], pavement: 'apron', radius: 6 },
  { rect: [-94, -400, 700, -225], pavement: 'apron', radius: 4 },
  { rect: [-1059, -582, -929, -492], pavement: 'dark', angle: 0.785, radius: 3 },
  { rect: [-1232, -470, -1040, -410], pavement: 'dark', radius: 4 },
];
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

export interface Building { id: 'terminal' | 'cargo' | 'hangar1' | 'hangar2'; x: number; z: number; w: number; d: number; h: number; angle: number }
export const BUILDINGS: readonly Building[] = [
  { id: 'terminal', x: 290, z: -768, w: 756, d: 104, h: 24, angle: 0 },
  { id: 'cargo', x: -458, z: -800, w: 390, d: 104, h: 17, angle: 0 },
  { id: 'hangar1', x: -934, z: -597, w: 118, d: 96, h: 30, angle: 0.785 },
  { id: 'hangar2', x: -1142, z: -508, w: 128, d: 78, h: 24, angle: 0 },
];
export const TOWER: P2 = [-150, -838];

/** Landing-guidance lights: groups of dots in the sketch. `faces` is the travel direction they serve. */
export const PAPIS: readonly { x: number; z: number; faces: 1 | -1 }[] = [
  { x: 892, z: -58, faces: -1 }, { x: 878, z: 250, faces: -1 }, { x: 862, z: 520, faces: -1 }, { x: 593, z: 880, faces: -1 },
  { x: 579, z: 1008, faces: -1 }, { x: -649, z: 62, faces: 1 }, { x: -734, z: 500, faces: 1 }, { x: -1007, z: 862, faces: 1 },
];

/** Hold points: the dots on the orange lines, where aircraft stop before a runway. */
export const HOLDS: readonly { x: number; z: number; /** Line direction in radians, 0 = along X. */ a: number; line: string }[] = [
  { x: -1256, z: -88, a: Math.PI / 2, line: 'A-loop' },
  { x: -869, z: -88, a: Math.PI / 2, line: 'A1-r' },
  { x: -519, z: -88, a: Math.PI / 2, line: 'A2-r' },
  { x: X_CENTRE, z: -88, a: Math.PI / 2, line: 'M-1' },
  { x: X_CENTRE, z: 88, a: Math.PI / 2, line: 'M-2' },
  { x: X_CENTRE, z: 343, a: Math.PI / 2, line: 'M-2' },
  { x: X_CENTRE, z: 519, a: Math.PI / 2, line: 'M-2' },
  { x: X_CENTRE, z: 850, a: Math.PI / 2, line: 'M-3l' },
  { x: X_SECOND, z: -88, a: Math.PI / 2, line: 'N' },
  { x: X_SECOND, z: 88, a: Math.PI / 2, line: 'N' },
  { x: 718, z: -88, a: Math.PI / 2, line: 'P-top' },
  { x: 718, z: 88, a: Math.PI / 2, line: 'P-bottom' },
  { x: X_RIGHT, z: -88, a: Math.PI / 2, line: 'R-1t' },
  { x: X_RIGHT, z: 88, a: Math.PI / 2, line: 'R-1b' },
  { x: X_RIGHT, z: 343, a: Math.PI / 2, line: 'R-2t' },
  { x: X_RIGHT, z: 519, a: Math.PI / 2, line: 'R-2b' },
  { x: X_RIGHT, z: 850, a: Math.PI / 2, line: 'R' },
  { x: -1165, z: 850, a: Math.PI / 2, line: 'C' },
  { x: -826, z: 343, a: Math.PI / 2, line: 'L' },
  { x: -1262, z: 343, a: Math.PI / 2, line: 'L' },
];

/** Area covered by the ground maps. */
export const MAP_RECT: Rect = [-1560, -1100, 1560, 1240];

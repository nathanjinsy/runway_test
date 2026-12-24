import * as THREE from 'three';
import type { World } from '../world/world';
import type { TIMES } from '../world/atmosphere';
import { SKETCH_ORIGIN, SKETCH_SCALE } from '../sim/layout';

/** A fixed picture: where the camera is, the time of day, and what the first aircraft is doing. */
export interface Shot {
  time: keyof typeof TIMES;
  aspect: number;
  fov: number;
  position: [number, number, number];
  target: [number, number, number];
  aperture: number;
  focusOn: [number, number, number];
  lineWeight?: number;
  shadow: { center: [number, number, number]; radius: number; height: number };
  /** Sets the scene; `t` is the moment within the exposure, 0 to 1. */
  stage(w: World, t: number): void;
}

const deg = THREE.MathUtils.degToRad;
/** The part of the world covered by reference/sketch.jpg. */
const SKETCH_W = 2045 * SKETCH_SCALE, SKETCH_H = 1600 * SKETCH_SCALE;
const SX = (2045 / 2 - SKETCH_ORIGIN[0]) * SKETCH_SCALE, SZ = (800 - SKETCH_ORIGIN[1]) * SKETCH_SCALE;
const TOP = 6000;

export const SHOTS: Record<string, Shot> = {
  /** Straight down, framed exactly like the photo of the drawing. */
  sketch: {
    time: 'day', aspect: 2045 / 1600, fov: THREE.MathUtils.radToDeg(2 * Math.atan(SKETCH_H / 2 / TOP)),
    position: [SX, TOP, SZ + 0.01], target: [SX, 0, SZ], aperture: 0, focusOn: [SX, 0, SZ], lineWeight: 2.6,
    shadow: { center: [SX, 0, SZ], radius: SKETCH_W / 2, height: 80 },
    stage(w) { w.place(0, -330, 431, 0, 0, 0, 0, { landing: 0, flaps: 1 }); },
  },
  /** Landing towards the camera with the low sun behind. */
  sunset: {
    time: 'sunset', aspect: 16 / 9, fov: 24,
    position: [-425, 1.9, -25], target: [-560, 10.5, 1.0], aperture: 0.02, focusOn: [-585, 8, 0],
    shadow: { center: [-560, 0, 0], radius: 110, height: 40 },
    stage(w, t) {
      const x = -588 + 72 * (t / 320);
      w.place(0, x, 0, 0, 5.2 - 0.02 * t, deg(3.6), deg(0.8), { gear: 1, flaps: 0.9, landing: 1, lights: 1, fan: 0.9, elevator: 0.15, aileron: 0.1 });
    },
  },
  /** The aircraft on the apron taxi lane, seen from close by. */
  closeup: {
    time: 'day', aspect: 16 / 9, fov: 19,
    position: [166, 2.5, -352], target: [247.5, 7.4, -411], aperture: 0.04, focusOn: [228, 5, -409],
    shadow: { center: [247, 0, -412], radius: 75, height: 30 },
    stage(w) { w.place(0, 250, -411, Math.PI, 0, 0, 0, { gear: 1, flaps: 0, landing: 0.25, lights: 1, steer: 0.06, fan: 0.2 }); },
  },
  /** The whole airport from the air. */
  overview: {
    time: 'day', aspect: 16 / 9, fov: 30,
    position: [-1080, 330, 1330], target: [70, 10, -120], aperture: 0, focusOn: [0, 0, 0], lineWeight: 1.4,
    shadow: { center: [60, 0, -100], radius: 1500, height: 80 },
    stage(w) { w.place(0, -330, 431, 0, 0, 0, 0, { landing: 1, flaps: 1, spoilers: 1 }); },
  },
};

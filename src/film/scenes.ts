/**
 * The finished film: one day at the airport, told by four flights. American lands and goes to its gate by day, Delta
 * leaves at sunset, the wind turns, UPS lands at dusk, and United leaves at night. No drawing in here, so the tests can
 * check every camera: the same seed always gives the same flights.
 */
import type { Plane } from '../sim/plane';
import type { ScenarioKind } from '../sim/scenario';
import { Traffic, type TrafficOptions } from '../sim/traffic';
import type { Spec } from '../sim/specs';
import { SKETCH_ORIGIN, SKETCH_SCALE } from '../sim/layout';
import type { TimeName } from '../world/atmosphere';
import type { V3 } from '../view/spots';

export interface Where { x: number; y: number; z: number; heading: number; pitch: number; roll: number }
/** What the camera does at one moment. */
export interface Look {
  eye: V3; at: V3;
  /** Height of the picture in degrees. */
  fov: number;
  /** Opening of the lens in metres; 0 keeps everything sharp. `focus` is the sharp point if it is not what the camera looks at. */
  open?: number; focus?: V3; up?: V3;
  /** Sits in the aircraft: its own model is hidden. */
  inside?: true;
}
export interface Scene {
  name: string; time: TimeName; traffic: Pick<TrafficOptions, 'seed' | 'dir'> & Partial<TrafficOptions>;
  /** A special event, and when it is called, in seconds of the simulation. */
  play?: readonly [ScenarioKind, number] | undefined;
  seconds: number;
  /** Seconds during which the scene before it melts into this one; 0 is a plain cut. */
  melt: number;
  /** The aircraft the scene is about, once its moment has come, and how many seconds before that moment the scene begins. */
  moment: (p: Plane, sim: Traffic) => boolean; lead: number;
  /** `t` seconds and `u`, from 0 to 1, since the scene began. */
  look: (s: { t: number; u: number; w: Where; p: Plane; sim: Traffic }) => Look;
  /** Out of a cabin window: the live camera knows how. */
  window?: { side: 1 | -1 };
  /** Area with sharp shadows when it is not the aircraft's surroundings. */
  shadow?: { center: V3; radius: number; height: number };
  /** Darker (below 0) or brighter than usual, in stops, and how much of the usual exposure time is used, from 0 to 1. */
  stops?: number; shutter?: number;
  /** Thinnest painted line in pixels, as a function of `u`. */
  line?: (u: number) => number;
}

const DEG = Math.PI / 180, clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Starts and ends gently. */
export const ease = (k: number) => { const t = clamp(k); return t * t * t * (t * (t * 6 - 15) + 10); };
export const mix3 = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
/** A point given in metres ahead of, above and to the right of an aircraft. */
export const by = (w: Where, [ahead, up, right]: V3): V3 => { const c = Math.cos(w.heading), s = Math.sin(w.heading); return [w.x + c * ahead - s * right, w.y + up, w.z + s * ahead + c * right]; };
export const middle = (p: Plane, w: Where): V3 => by(w, [p.spec.wheelbase + p.spec.overhang - p.spec.length / 2, 6.5, 0]);
/** The slight unrest of a camera held by a person, in metres at the thing it looks at. */
export const hand = (at: V3, eye: V3, fov: number, t: number, k = 1): V3 => { const a = Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]) * fov * DEG * 0.0055 * k; return [at[0] + a * (Math.sin(t * 0.83) + 0.6 * Math.sin(t * 1.91 + 1)), at[1] + a * 0.7 * (Math.sin(t * 0.67 + 2) + 0.5 * Math.sin(t * 2.23)), at[2] + a * (Math.sin(t * 0.71 + 4) + 0.6 * Math.sin(t * 1.7 + 3))]; };
/** Lens that lets something of this length fill a share of the picture's width. */
export const lens = (eye: V3, at: V3, length: number, share: number) => { const d = Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]); return (2 * Math.atan(length / share / 2 / Math.max(20, d) / (16 / 9))) / DEG; };
/** Looks a little above something, so that it sits lower in the picture: by this share of the picture's height. */
const above = (at: V3, eye: V3, fov: number, share: number): V3 => [at[0], at[1] + Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]) * 2 * Math.tan((fov * DEG) / 2) * share, at[2]];
const landing = (way: string, livery: string) => (p: Plane) => p.phase === 'rollout' && p.way === way && p.livery === livery;

/** Towards the moon, as in atmosphere.ts, and the point below the climbing aircraft that lies in line with it. */
export const MOON: V3 = [Math.cos(13.8 * DEG) * Math.cos(-72 * DEG), Math.sin(13.8 * DEG), Math.cos(13.8 * DEG) * Math.sin(-72 * DEG)];
export const MOON_EYE: V3 = [-2072, 2, 635];

/** The part of the world that Nathan's drawing shows, and where the camera looks first. */
export const DRAWING = { x0: -SKETCH_ORIGIN[0] * SKETCH_SCALE, z0: -SKETCH_ORIGIN[1] * SKETCH_SCALE, width: 2045 * SKETCH_SCALE, height: 1600 * SKETCH_SCALE };
/** The drawing lies there alone until the first of these seconds, and has become the airport by the second. */
export const DRAWING_FADES = [2.6, 4.6] as const;

export const SCENES: readonly Scene[] = [
  {
    // straight down, framed like the drawing; then the map tips over and becomes an airport
    name: 'map', time: 'day', traffic: { seed: 14, dir: 1 }, seconds: 9, melt: 0, moment: (p, sim) => sim.time > 312 && p.way === 'E1-off' && p.phase === 'taxi-out', lead: 0,
    look: ({ t }) => {
      const cx = DRAWING.x0 + DRAWING.width / 2, wide = DRAWING.width / (16 / 9) / 2;
      // first along the drawing from top to bottom, close enough to fill the picture
      const down = ease(t / 3.4), tip = ease((t - 3.7) / 5.3);
      const z = mix(DRAWING.z0 + wide * 1.02, DRAWING.z0 + DRAWING.height - wide * 1.04, down), at: V3 = [mix(cx, 20, tip), 0, mix(z, -130, tip)];
      const high = (90 - 64 * tip) * DEG, round = (90 - 20 * tip) * DEG, far = Math.exp(mix(Math.log(6000), Math.log(1500), tip)), half = mix(wide, 500, tip);
      const flat = Math.cos(high) * far;
      return { eye: [at[0] + flat * Math.cos(round), Math.sin(high) * far, at[2] + flat * Math.sin(round)], at, fov: (2 * Math.atan(half / far)) / DEG, up: [-Math.cos(round) * Math.sin(high), Math.cos(high), -Math.sin(round) * Math.sin(high)] };
    },
    shadow: { center: [60, 0, -100], radius: 1500, height: 80 }, line: (u) => mix(2.2, 1.2, ease((u - 0.45) / 0.4)),
  },
  {
    name: 'touchdown', time: 'day', traffic: { seed: 14, dir: 1 }, seconds: 6.6, melt: 0.7, moment: landing('E2', 'american'), lead: 3.9,
    look: ({ t, w, p }) => { const eye: V3 = [-548, 2.4, 431 + 66], m = middle(p, w); return { eye, at: hand(m, eye, 14, t), fov: clamp(lens(eye, m, p.spec.length, 0.66), 4, 44), open: 0.03 }; },
  },
  {
    name: 'to-the-gate', time: 'day', traffic: { seed: 14, dir: 1 }, seconds: 5.2, melt: 0, moment: (p) => p.livery === 'american' && p.stand?.id === '5' && p.phase === 'parked', lead: 8.5,
    look: ({ t, u, w, p }) => { const eye: V3 = mix3([694, 5, -560], [688, 9, -548], ease(u)), m = middle(p, w); return { eye, at: hand([m[0] - 6, m[1] + 0.5, m[2] - 4], eye, 30, t, 0.6), fov: 31, open: 0.02 }; },
  },
  {
    name: 'bridge', time: 'day', traffic: { seed: 14, dir: 1 }, seconds: 4, melt: 0, moment: (p, sim) => p.livery === 'american' && p.stand?.id === '5' && p.phase === 'parked' && !!sim.crews.find((c) => c.stand === p.stand)?.docked, lead: 3.4,
    look: ({ t, u, w }) => { const eye = by(w, mix3([50, 9, -40], [45, 11, -45], ease(u))); return { eye, at: hand(by(w, [17, 5, -8]), eye, 34, t, 0.4), fov: 33, open: 0.02 }; },
  },
  {
    name: 'pushback', time: 'sunset', traffic: { seed: 1, dir: 1 }, seconds: 5.2, melt: 0.8, moment: (p) => p.livery === 'delta' && p.spec.id === 'b763' && p.phase === 'pushback' && p.hooked && p.v > 1.2, lead: 1,
    look: ({ t, u, w }) => { const eye = by(w, mix3([62, 5, 40], [66, 8, 30], ease(u))); return { eye, at: hand(by(w, [12, 6.5, 0]), eye, 40, t, 0.5), fov: 38, open: 0.02 }; },
  },
  {
    // the roll before it, seen from a seat behind the wing: the lit terminal rushes past
    name: 'window', time: 'sunset', traffic: { seed: 1, dir: 1 }, seconds: 4.6, melt: 0, moment: (p) => p.livery === 'delta' && p.spec.id === 'b763' && p.phase === 'take-off' && p.v > 47, lead: 0, window: { side: -1 },
    look: ({ w }) => ({ eye: by(w, [-12, 8, -3]), at: by(w, [-4, 7, -20]), fov: 50, inside: true }),
  },
  {
    // from beside the runway, straight towards the low sun: the air trembles behind the engines, and the aircraft climbs away over the camera
    name: 'take-off', time: 'sunset', traffic: { seed: 1, dir: 1 }, seconds: 7.4, melt: 0, moment: (p) => p.livery === 'delta' && p.spec.id === 'b763' && p.phase === 'climb', lead: 4.7,
    look: ({ t, u, w, p }) => { const eye: V3 = [800, 2.2, 47], m = middle(p, w), fov = clamp(lens(eye, m, p.spec.span, mix(0.42, 0.78, u * u)), 5, 44); return { eye, at: hand(above([m[0], m[1] - 1, m[2]], eye, fov, 0.05), eye, 8, t), fov, open: 0.04 }; },
  },
  {
    name: 'pilot', time: 'dusk', traffic: { seed: 4, dir: -1 }, seconds: 5, melt: 1, moment: landing('W2', 'ups'), lead: 17,
    look: ({ w, p }) => { const [a, h] = p.spec.eye, eye = by(w, [a, h, 0]), c = Math.cos(w.heading), s = Math.sin(w.heading); return { eye, at: [eye[0] + c * 300, eye[1] - 300 * 0.052, eye[2] + s * 300], fov: 30, inside: true, up: [0, 1, 0] }; },
    shadow: { center: [700, 0, 431], radius: 300, height: 40 },
  },
  {
    // it comes in over the camera and settles on the runway, into the last light
    name: 'dusk-landing', time: 'dusk', traffic: { seed: 4, dir: -1 }, seconds: 8.6, melt: 0, moment: landing('W2', 'ups'), lead: 7.6,
    look: ({ t, w, p }) => {
      const eye: V3 = [1352, 2.4, 431 + 17], m = middle(p, w), k = ease((eye[0] - m[0] - 60) / 420), at = mix3([900, 58, 436], [m[0], m[1] + 2, m[2]], k);
      const fov = mix(44, clamp(lens(eye, m, p.spec.span, 0.42), 9, 44), ease((t - 1.7) / 4.2));
      return { eye, at: hand(above(at, eye, fov, 0.17 * k), eye, 20, t, 0.7), fov, open: 0.02, focus: m };
    },
  },
  {
    name: 'apron', time: 'night', traffic: { seed: 19, dir: -1 }, seconds: 4.8, melt: 0.8, moment: (p) => p.livery === 'united' && p.stand?.id === '1' && p.phase === 'pushback' && p.hooked && p.v > 1, lead: 1,
    look: ({ t, u, w, p }) => { const eye = mix3([118, 4, -562], [112, 12, -548], ease(u)), m = middle(p, w); return { eye, at: hand([m[0] + 5, m[1] + 1, m[2] - 6], eye, 36, t, 0.4), fov: 37, open: 0.015 }; },
  },
  {
    name: 'night-take-off', time: 'night', traffic: { seed: 19, dir: -1 }, seconds: 6.4, melt: 0, moment: (p) => p.livery === 'united' && p.way === 'W1-off' && p.phase === 'climb', lead: 2.6,
    look: ({ t, w, p }) => { const eye: V3 = [-770, 2.4, 66], m = middle(p, w), fov = clamp(lens(eye, m, p.spec.length, 0.62), 5, 46); return { eye, at: hand(above(m, eye, fov, 0.12), eye, 14, t), fov, open: 0.02 }; },
  },
  {
    // the one place on the ground from which the aircraft crosses the full moon
    name: 'moon', time: 'night', traffic: { seed: 19, dir: -1 }, seconds: 4.4, melt: 0, moment: (p) => p.livery === 'united' && p.way === 'W1-off' && p.phase === 'climb' && p.y > 160, lead: 2.5, stops: -1.1, shutter: 0.35,
    look: ({ t }) => ({ eye: MOON_EYE, at: hand([MOON_EYE[0] + MOON[0] * 700, MOON_EYE[1] + MOON[1] * 700, MOON_EYE[2] + MOON[2] * 700], MOON_EYE, 6, t, 0.5), fov: 6.2 }),
  },
  {
    name: 'good-night', time: 'night', traffic: { seed: 19, dir: -1 }, seconds: 6, melt: 1, moment: (p) => p.livery === 'united' && p.way === 'W1-off' && p.phase === 'climb' && p.y > 260, lead: 0,
    look: ({ u }) => { const k = ease(0.5 + u * 0.5) * 2 - 1, eye: V3 = mix3([-780, 170, 900], [-1120, 380, 1440], k); return { eye, at: mix3([40, 0, -330], [60, 0, -190], k), fov: 32 }; },
    shadow: { center: [60, 0, -100], radius: 1500, height: 80 }, line: () => 1.2,
  },
];
/** Not part of the film: the hot air behind the engines through a very long lens, as spotters see it from far behind the runway. */
export const HOT_AIR: Scene = {
  name: 'hot-air', time: 'day', traffic: { seed: 14, dir: 1 }, seconds: 5, melt: 0, moment: (p) => p.way === 'E1-off' && p.phase === 'take-off' && p.v > 22, lead: 0,
  look: ({ t, w, p }) => { const eye: V3 = [-1262, 5.5, 74], m = middle(p, w), fov = 3.4; return { eye, at: hand([m[0] + 40, 6.5, m[2]], eye, fov, t, 0.5), fov, open: 0 }; },
};
export const FRAME = 1 / 30;
export const framesOf = (s: Pick<Scene, 'seconds'>) => Math.round(s.seconds / FRAME);
/** Length of the finished film: melting scenes overlap. */
export const filmSeconds = (list: readonly Scene[] = SCENES) => list.reduce((n, s, i) => n + s.seconds - (i ? s.melt : 0), 0);

/** The fleet of the days when the film was made, before the 737 MAX came. */
const FLEET: readonly Spec['id'][] = ['a321', 'b738', 'a321', 'b738', 'b763', 'b763f', 'a321', 'b738', 'a321', 'b738', 'b763', 'b788'];
type Told = Pick<Scene, 'traffic' | 'play' | 'moment' | 'lead'>;
export const trafficOf = (s: Pick<Told, 'traffic' | 'play'>) => { const sim = new Traffic({ maxPlanes: 8, fleet: FLEET, loopEvery: 0, ...s.traffic }); if (s.play) { sim.advance(s.play[1]); sim.play(s.play[0]); } return sim; };
/** Simulation time at which a scene begins, and the aircraft it is about. */
export function findScene(s: Told, limit = 1500): { begins: number; id: number } | null {
  const sim = trafficOf(s);
  while (sim.time < limit) { sim.step(); const p = sim.planes.find((q) => s.moment(q, sim)); if (p) return { begins: sim.time - s.lead, id: p.id }; }
  return null;
}

/**
 * The film with sound: the finished film, and between its scenes what else the airport can do. In some scenes a hand works the control
 * panel; those run through the same page, buttons and cameras a viewer uses. No drawing in here either.
 */
import type { Topic } from '../sim/radio';
import { Traffic } from '../sim/traffic';
import type { Mode } from '../view/cameras';
import type { Act } from './hand';
import { FRAME, HOT_AIR, SCENES, by, ease, findScene, framesOf, hand, lens, mix3, middle, trafficOf, type Scene } from './scenes';
import type { V3 } from '../view/spots';

/** The control panel is in the picture, and somebody uses it. */
export interface Panel { mode: Mode; angle?: number; acts: readonly Act[]; /** The bar appears when the mouse first moves. */ quiet?: boolean }
export type PanelScene = Omit<Scene, 'look'> & { panel: Panel };
export type AnyScene = Scene | PanelScene;
export const hasPanel = (s: AnyScene): s is PanelScene => 'panel' in s;

/** The aircraft at the airport when this film was made, before the 777 came. */
const FLEET = ['a321', 'b738', 'b38m', 'a321', 'b763', 'b763f', 'b38m', 'b738', 'a321', 'b39m', 'b738', 'b38m', 'b763', 'a321', 'b37m', 'b39m', 'b763f', 'b788'] as const;
const NOW = { fleet: FLEET, loopEvery: 480 } as const, CREWS = { ...NOW, first: ['b38m', 'b39m', 'b37m'] } as const;
const BIRDS = { traffic: { seed: 13, dir: 1, ...CREWS }, play: ['bird-strike', 150] } as const satisfies Partial<Scene>;

const ADDED: readonly AnyScene[] = [
  {
    // the cameras: from the air, from the tower, and at the ground crew station, where a team sets out for its aircraft
    name: 'cameras', time: 'day', traffic: { seed: 8, dir: 1, ...CREWS }, seconds: 11, melt: 0.7, moment: (_, sim) => sim.time > 330 && sim.yard.leaving?.state === 'out', lead: 7.2,
    panel: { mode: 'air', quiet: true, acts: [{ at: 2.6, press: 'Tower' }, { at: 5.4, press: 'Crew' }, { at: 9.7, press: 'MAX' }] },
  },
  {
    // the called 737 MAX comes in, with the camera flying beside it
    name: 'max', time: 'day', traffic: { seed: 26, dir: 1, ...NOW }, seconds: 5.4, melt: 0, moment: (p) => p.livery === 'southwest' && p.spec.id === 'b37m' && p.phase === 'rollout', lead: 3.4,
    look: ({ t, u, w, p }) => { const eye = by(w, mix3([52, 2.2, 33], [38, 3.2, 38], ease(u))); eye[1] = Math.max(2.6, eye[1]); return { eye, at: hand(by(w, [p.spec.wheelbase - 7, 6.5, 0]), eye, 36, t, 0.5), fov: 37, open: 0.02 }; },
  },
  {
    name: 'scenario', time: 'day', ...BIRDS, seconds: 4.6, melt: 0, moment: (p, sim) => sim.scenario === null && sim.time > 120 && p.phase !== 'gone', lead: 0, play: undefined,
    panel: { mode: 'tower', acts: [{ at: 1.3, press: 'Scenario' }, { at: 3.7, press: 'Bird strike' }] },
  },
  {
    // geese in the right engine: seen from beside the aircraft
    name: 'bird-strike', time: 'day', ...BIRDS, seconds: 6.4, melt: 0, moment: (p) => p.failed !== 0, lead: 2.8,
    look: ({ t, u, w }) => { const eye = by(w, mix3([-52, 7, 50], [-44, 4, 54], ease(u))); return { eye, at: hand(by(w, mix3([5, 3, 4], [-1, 5, 3], ease(u))), eye, 37, t, 0.8), fov: 37, open: 0 }; },
  },
  {
    name: 'fire-trucks', time: 'day', ...BIRDS, seconds: 7.6, melt: 0, moment: (p, sim) => p.failed !== 0 && sim.rescue.state === 'out', lead: -14,
    look: ({ t, sim }) => { const k = sim.rescue.trucks[0]!, eye: V3 = [-829, 2.8, -421], at: V3 = [k.x + Math.cos(k.heading) * 3, 3.4, k.z + Math.sin(k.heading) * 3], fov = Math.min(40, Math.max(20, lens(eye, at, 15, 0.42))); return { eye, at: hand(at, eye, fov, t), fov, open: 0.01, focus: at }; }, shadow: { center: [-806, 0, -430], radius: 90, height: 30 },
  },
  {
    // one engine was enough: the aircraft has landed, and the fire crew looks at the other one
    name: 'fire-crew', time: 'day', ...BIRDS, seconds: 7.9, melt: 0, moment: (p, sim) => p.failed !== 0 && sim.rescue.state === 'there' && sim.scenario?.step === 'stopped' && sim.scenario.star!.phaseTime > 70, lead: 0,
    look: ({ t, u, w, p }) => { const eye = by(w, mix3([64, 9, 62], [50, 6, 50], ease(u))), m = middle(p, w); return { eye, at: hand([m[0] - 2, 4, m[2] + 4], eye, 34, t, 0.5), fov: 36, open: 0.01 }; },
  },
  {
    name: 'sunset-light', time: 'day', traffic: { seed: 8, dir: 1, ...CREWS }, seconds: 3.8, melt: 0.7, moment: (_, sim) => sim.time > 470, lead: 0,
    panel: { mode: 'air', angle: 1, acts: [{ at: 1.4, press: 'Sunset' }] },
  },
  {
    // the map, like Nathan's drawing: the wind turns, and it gets dark
    name: 'wind', time: 'sunset', traffic: { seed: 1, dir: 1 }, seconds: 7, melt: 0, moment: (p) => p.livery === 'delta' && p.spec.id === 'b763' && p.phase === 'climb' && p.y > 150, lead: 0,
    panel: { mode: 'sketch', acts: [{ at: 1.5, press: 'To the left' }, { at: 5, press: 'Dusk' }] },
  },
  {
    // the PAPI lights from the pilot's seat: a little low, and back on the path
    name: 'papi', time: 'dusk', traffic: { seed: 4, dir: -1 }, seconds: 9.4, melt: 0, moment: (p) => p.phase === 'rollout' && p.way === 'W2' && p.livery === 'ups', lead: 34,
    panel: { mode: 'pilot', quiet: true, acts: [{ at: 0.3, wheel: -1300, hold: 1.5 }, { at: 2, key: 'ArrowDown', hold: 1.6 }, { at: 4.2, key: 'ArrowUp', hold: 2.4 }] },
  },
  {
    name: 'rush-hour', time: 'night', traffic: { seed: 7, dir: -1, ...CREWS }, play: ['rush-hour', 150], seconds: 7, melt: 0, moment: (_, sim) => sim.time > 584, lead: 0,
    panel: { mode: 'air', angle: 0, acts: [{ at: 2, press: '4×' }] },
  },
];
const known = [...SCENES, HOT_AIR, ...ADDED] as readonly AnyScene[];
export const sceneNamed = (name: string) => { const s = known.find((k) => k.name === name); if (!s) throw new Error(`no scene ${name}`); return s; };
/** All scenes of the film with sound, in order. The view from the cockpit now has the PAPI lamps on the card. */
export const LONG: readonly AnyScene[] = ['map', 'touchdown', 'to-the-gate', 'bridge', 'cameras', 'max', 'scenario', 'bird-strike', 'fire-trucks', 'fire-crew', 'sunset-light', 'pushback', 'window', 'take-off', 'wind', 'papi', 'dusk-landing', 'apron', 'night-take-off', 'moon', 'rush-hour', 'good-night'].map(sceneNamed);
/** What is said on the radio, and from which second of a scene on. Real words of the simulation; a sentence may go on over the next cut. */
export interface Talk { scene: string; at: number; topic: Topic; /** The aircraft of this scene, if it is not the present one. */ of?: string; /** Which parts of each sentence are heard, one list for every turn; an empty list leaves the turn out. */ take?: readonly (readonly number[])[] }
export const TALKS: readonly Talk[] = [
  { scene: 'map', at: 0.7, topic: 'land', of: 'touchdown' },
  { scene: 'cameras', at: 2.2, topic: 'land', of: 'max' },
  { scene: 'bird-strike', at: 3.9, topic: 'mayday', take: [[0, 1, 2]] },
  { scene: 'fire-trucks', at: 4, topic: 'mayday', of: 'bird-strike', take: [[], [0, 1]] },
  { scene: 'fire-crew', at: 2.4, topic: 'no-fire', take: [[0, 1]] },
  { scene: 'pushback', at: 0.4, topic: 'push', take: [[], [0, 1, 2]] },
  { scene: 'wind', at: 1.7, topic: 'wind', take: [[0, 2]] },
  { scene: 'apron', at: 0.6, topic: 'take-off', of: 'night-take-off', take: [[0, 1, 2, 3]] },
  { scene: 'night-take-off', at: 4.4, topic: 'departure' },
];

/** Where each scene begins in the film, in frames. A melting scene begins before the one ahead of it has ended. */
export function lay(list: readonly AnyScene[] = LONG) {
  let at = 0; const parts = list.map((s, i) => { const n = framesOf(s), over = i ? Math.round(s.melt / FRAME) : 0; at -= over; const p = { name: s.name, from: at, frames: n, over }; at += n; return p; });
  return { parts, frames: at };
}
export { findScene, framesOf, trafficOf, Traffic };

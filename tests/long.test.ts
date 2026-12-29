import { expect, test } from 'vitest';
import { FPS } from '../src/film/recorder';
import { LONG, TALKS, hasPanel, lay, sceneNamed, type AnyScene } from '../src/film/long';
import { SCENES, findScene, framesOf, trafficOf, type Look, type Scene } from '../src/film/scenes';
import type { Plane } from '../src/sim/plane';
import type { Traffic } from '../src/sim/traffic';
import { inBuilding } from '../src/view/spots';

const ADDED = LONG.filter((s) => !SCENES.includes(s as Scene));
/** Plays a scene without drawing and hands over every tenth of a second. */
function play(s: AnyScene, each: (t: number, p: Plane, sim: Traffic) => void) {
  const found = findScene(s); expect(found, `${s.name}: its moment comes`).toBeTruthy(); expect(found!.begins, s.name).toBeGreaterThan(6);
  const sim = trafficOf(s); while (sim.time < found!.begins - 1 / 120) sim.step(); const p = sim.planes.find((q) => q.id === found!.id)!; expect(p, s.name).toBeTruthy();
  for (let i = 0; i <= s.seconds * 10; i++) { each(i / 10, p, sim); sim.advance(0.1); }
}

for (const s of ADDED.filter((q): q is Scene => !hasPanel(q))) test(`added scene ${s.name}: the camera stands well and moves smoothly`, () => {
  let before: Look | null = null;
  play(s, (t, p, sim) => {
    const l = s.look({ t, u: t / s.seconds, w: p, p, sim }); for (const v of [...l.eye, ...l.at, l.fov]) expect(Number.isFinite(v)).toBe(true);
    expect(l.eye[1], `${s.name} ${t}: above the ground`).toBeGreaterThan(1.2); expect(inBuilding(...l.eye), `${s.name} ${t}: in a building`).toBe(false);
    for (const q of sim.planes) { const c = Math.cos(q.heading), z = Math.sin(q.heading), dx = l.eye[0] - q.x, dz = l.eye[2] - q.z, along = dx * c + dz * z, across = Math.abs(-dx * z + dz * c), front = q.spec.wheelbase + q.spec.overhang; expect(along < front + 4 && along > front - q.spec.length - 4 && across < q.spec.span / 2 + 2 && Math.abs(l.eye[1] - q.y - 7) < 15, `${s.name} ${t}: ${q.flight} touches the camera`).toBe(false); }
    if (before) { const turn = Math.atan2(l.at[2] - l.eye[2], l.at[0] - l.eye[0]) - Math.atan2(before.at[2] - before.eye[2], before.at[0] - before.eye[0]); expect(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))), `${s.name} ${t}: turns too fast`).toBeLessThan(0.2); }
    before = l;
  });
}, 120000);

test('the bird strike is told in the right order, with the same aircraft', () => {
  const all = ['bird-strike', 'fire-trucks', 'fire-crew'].map((n) => { const s = sceneNamed(n), f = findScene(s)!; return { ...f, s }; });
  expect(new Set(all.map((a) => a.id)).size).toBe(1); expect(all[0]!.begins).toBeLessThan(all[1]!.begins); expect(all[1]!.begins).toBeLessThan(all[2]!.begins);
  let failed = -1; play(all[0]!.s, (t, p) => { if (p.failed && failed < 0) failed = t; }); expect(failed).toBeGreaterThan(2); expect(failed).toBeLessThan(3.5);
  play(all[2]!.s, (_, p, sim) => { expect(p.phase).toBe('stopped'); expect(sim.rescue.state).toBe('there'); });
}, 120000);

test('the PAPI lights change while the keys are held, and are right again at the end', () => {
  const s = sceneNamed('papi'); if (!hasPanel(s)) throw new Error('no panel'); const seen: number[] = [], f = findScene(s)!, sim = trafficOf(s); while (sim.time < f.begins) sim.step(); const p = sim.planes.find((q) => q.id === f.id)!;
  for (let t = 0; t < s.seconds; t += 1 / 60) { const key = s.panel.acts.find((a) => a.key && t >= a.at && t < a.at + (a.hold ?? 0))?.key; p.nudge = key === 'ArrowUp' ? 1 : key === 'ArrowDown' ? -1 : 0; sim.step(); if (seen[seen.length - 1] !== p.whites) seen.push(p.whites!); }
  expect(seen).toEqual([2, 1, 0, 1, 2]);
}, 60000);

test('all scenes of the first film are in the new one, in the same order; only the cockpit was made anew with the panel', () => {
  const old = SCENES.map((s) => s.name).filter((n) => n !== 'pilot'); expect(LONG.map((s) => s.name).filter((n) => old.includes(n))).toEqual(old);
  expect(new Set(LONG.map((s) => s.name)).size).toBe(LONG.length); expect(LONG.filter(hasPanel).length).toBeGreaterThanOrEqual(5);
  const light = ['day', 'sunset', 'dusk', 'night'], order = LONG.map((s) => light.indexOf(s.time)); expect([...order].sort((a, b) => a - b)).toEqual(order);
});

test('the scenes lie one after the other, and everything that is pressed or said has its place', () => {
  const { parts, frames } = lay(); expect(frames / FPS).toBeGreaterThan(100); expect(frames / FPS).toBeLessThan(145); expect(parts[0]!.from).toBe(0);
  parts.forEach((p, i) => { const next = parts[i + 1]; if (next) expect(next.from).toBe(p.from + p.frames - next.over); else expect(p.from + p.frames).toBe(frames); expect(p.over).toBeLessThan(p.frames / 2); });
  for (const s of LONG) { expect(framesOf(s) / FPS).toBeCloseTo(s.seconds, 5); if (hasPanel(s)) { let t = 0; for (const a of s.panel.acts) { expect(a.at, s.name).toBeGreaterThan(t); t = a.at; } expect(t).toBeLessThan(s.seconds); } }
  for (const t of TALKS) { expect(t.at).toBeLessThan(sceneNamed(t.scene).seconds); if (t.of) sceneNamed(t.of); }
});

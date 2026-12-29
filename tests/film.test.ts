import { expect, test } from 'vitest';
import { FPS, fileName } from '../src/film/recorder';
import { MOON, MOON_EYE, SCENES, filmSeconds, findScene, framesOf, trafficOf, type Look, type Scene } from '../src/film/scenes';
import { roughly } from '../src/film/studio';
import type { Phase, Plane } from '../src/sim/plane';
import { inBuilding, toTaxiway } from '../src/view/spots';
import { TAXI_WIDTH } from '../src/sim/layout';

const DEG = Math.PI / 180, len = (a: readonly number[]) => Math.hypot(...a), sub = (a: readonly number[], b: readonly number[]) => a.map((v, i) => v - b[i]!), dot = (a: readonly number[], b: readonly number[]) => a.reduce((n, v, i) => n + v * b[i]!, 0);
/** Where a point lies in the picture: -1 to 1 across and up, or null behind the camera. */
function inPicture(l: Look, p: readonly number[]): [number, number] | null {
  const f = sub(l.at, l.eye).map((v, _, a) => v / len(a)), up0 = l.up ?? [0, 1, 0], cross = (a: readonly number[], b: readonly number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  const r0 = cross(f, up0), r = r0.map((v) => v / len(r0)), u = cross(r, f), d = sub(p, l.eye), z = dot(d, f), h = Math.tan((l.fov * DEG) / 2);
  return z > 0 ? [dot(d, r) / z / h / (16 / 9), dot(d, u) / z / h] : null;
}
/** Plays a scene without drawing and hands over every tenth of a second. */
function play(s: Scene, each: (t: number, l: Look, p: Plane, all: readonly Plane[]) => void) {
  const found = findScene(s); expect(found, `${s.name}: its moment comes`).toBeTruthy(); expect(found!.begins, `${s.name} begins`).toBeGreaterThan(6);
  const sim = trafficOf(s); while (sim.time < found!.begins - 1 / 120) sim.step();
  const p = sim.planes.find((q) => q.id === found!.id)!;
  for (let i = 0; i <= s.seconds * 10; i++) { const t = i / 10; each(t, s.look({ t, u: t / s.seconds, w: p, p, sim }), p, sim.planes); sim.advance(0.1); }
}
const seen = new Map<string, Set<Phase>>();

for (const s of SCENES) test(`film scene ${s.name}: the camera stands well and has the aircraft in the picture`, () => {
  let before: Look | null = null, there = 0, all = 0; const phases = new Set<Phase>(); seen.set(s.name, phases);
  play(s, (t, l, p, planes) => {
    phases.add(p.phase); all++;
    for (const v of [...l.eye, ...l.at, l.fov]) expect(Number.isFinite(v)).toBe(true);
    expect(l.fov).toBeGreaterThan(3); expect(l.fov).toBeLessThan(60); expect(l.eye[1], `${s.name} ${t}`).toBeGreaterThan(1.2);
    if (!l.inside) {
      expect(inBuilding(...l.eye), `${s.name} ${t}: in a building`).toBe(false);
      for (const q of planes) {
        // body and wings keep clear of the lens
        const c = Math.cos(q.heading), z = Math.sin(q.heading), dx = l.eye[0] - q.x, dz = l.eye[2] - q.z, along = dx * c + dz * z, across = Math.abs(-dx * z + dz * c), front = q.spec.wheelbase + q.spec.overhang;
        const hit = along < front + 6 && along > front - q.spec.length - 6 && across < q.spec.span / 2 + 3 && l.eye[1] > q.y - 2 && l.eye[1] < q.y + 22;
        if (hit) expect(across > 8 && l.eye[1] < q.y + 3.4, `${s.name} ${t}: ${q.flight} runs over the camera`).toBe(true);
      }
      const at = inPicture(l, [p.x, p.y + 5, p.z]); if (at && Math.abs(at[0]) < 1 && Math.abs(at[1]) < 1) there++;
      // no jumps: neither place nor direction
      if (before) { expect(len(sub(l.eye, before.eye)) / Math.max(20, l.eye[1]), `${s.name} ${t}: jumps`).toBeLessThan(0.3); const a = sub(l.at, l.eye), b = sub(before.at, before.eye), turn = Math.acos(Math.min(1, dot(a, b) / len(a) / len(b))); expect(turn / (l.fov * DEG), `${s.name} ${t}: turns too fast`).toBeLessThan(0.45); }
    }
    before = l;
  });
  // cameras on the ground stand on grass or concrete, not on a taxiway
  const l = before! as Look; if (!l.inside && l.eye[1] < 5 && l.eye[2] > -200) expect(toTaxiway(l.eye[0], l.eye[2])).toBeGreaterThan(TAXI_WIDTH / 2);
  if (!l.inside && !['map', 'moon', 'good-night'].includes(s.name)) expect(there / all, `${s.name}: share of the time in the picture`).toBeGreaterThan(s.name === 'dusk-landing' ? 0.8 : 0.99);
}, 300000);

test('the film tells the whole story, from day to night, in about a minute', () => {
  const light = ['day', 'sunset', 'dusk', 'night'], order = SCENES.map((s) => light.indexOf(s.time));
  expect([...order].sort((a, b) => a - b)).toEqual(order); expect(new Set(order).size).toBe(4);
  expect(filmSeconds()).toBeGreaterThan(55); expect(filmSeconds()).toBeLessThan(80);
  // a landing and a take-off in each direction
  for (const dir of [1, -1] as const) { const all = SCENES.filter((s) => s.traffic.dir === dir).flatMap((s) => [...(seen.get(s.name) ?? [])]); expect(all, `landing ${dir}`).toContain('rollout'); expect(all, `take-off ${dir}`).toContain('climb'); }
  for (const s of SCENES) { expect(framesOf(s) / FPS).toBeCloseTo(s.seconds, 5); expect(s.melt * FPS).toBeCloseTo(Math.round(s.melt * FPS), 5); }
});

test('the aircraft flies across the full moon', () => {
  let least = Infinity; play(SCENES.find((s) => s.name === 'moon')!, (_, l, p) => { expect(l.eye).toEqual(MOON_EYE); const d = sub([p.x, p.y + 6, p.z], l.eye); least = Math.min(least, Math.acos(dot(d, MOON) / len(d))); });
  expect(least).toBeLessThan(0.02); // the moon is 0.016 wide
});

test('texts of the photo and film panel', () => {
  expect(roughly(3)).toBe('about 10 seconds'); expect(roughly(41)).toBe('about 50 seconds'); expect(roughly(70)).toBe('about a minute'); expect(roughly(400)).toBe('about 7 minutes');
  expect(fileName('Airport photo', 'jpg', new Date(2026, 11, 4, 9, 5, 7))).toBe('Airport photo 2026-12-04 09.05.07.jpg');
});

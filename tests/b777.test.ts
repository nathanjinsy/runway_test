import * as THREE from 'three';
import { expect, test } from 'vitest';
import { buildShapes } from '../src/aircraft/build';
import { TYPES } from '../src/aircraft/types';
import { AREAS, RUNWAYS, RUNWAY_WIDTH, TAXIWAYS, TAXI_WIDTH, taxiPath } from '../src/sim/layout';
import { AIRLINES, GUESTS, SPECS, type LiveryId } from '../src/sim/specs';
import { FLEET, Traffic } from '../src/sim/traffic';
import { pointSeg } from './watch';

const K = 1.25, d = TYPES.b77w;

test('the 777-300ER has the size that Boeing gives', () => {
  // airport planning document D6-58329-2, revision G, sections 2.2.2, 2.3.2 and 2.7.1; metres
  const root = buildShapes('b77w', false).levels[0]!; root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root), near = (a: number, b: number, what: string, by = 0.16) => expect(Math.abs(a - b), `${what}: ${a.toFixed(2)} instead of ${b}`).toBeLessThan(by);
  near(box.max.x - box.min.x, 73.86, 'length', 0.4); near(box.max.z - box.min.z, 64.8, 'span', 0.25); near(box.max.y, 18.55, 'height', 0.35);
  near(d.body.length, 73.08, 'body'); near(d.main - d.nose, 31.22, 'wheelbase'); near(d.engine.s, 25.76, 'front of the engines'); near(d.gear.z * 2, 10.97, 'distance between the main legs');
  [6.74, 17.07, 32.92, 46.46, 59.67].forEach((s, i) => near(d.paint.doors[i]!.s, s, `door ${i + 1}`, 0.02));
  // the huge engines hang 0.73 to 0.99 m above the ground
  expect(d.yc + d.engine.y - 1.245 * d.engine.size).toBeGreaterThan(0.73); expect(d.yc + d.engine.y - 1.245 * d.engine.size).toBeLessThan(0.99);
  const s = SPECS.b77w; near(s.length / K, 73.86, 'length in the simulation', 0.01); near(s.wheelbase / K, 31.22, 'wheelbase in the simulation', 0.01); near(s.span / K, 64.8, 'span in the simulation', 0.01);
  // twelve main wheels on six axles, and all of them touch the ground
  const axles: string[] = []; root.traverse((o) => { if (/^roll (front|mid|back)/.test(o.name)) { axles.push(o.name); near(new THREE.Box3().setFromObject(o).min.y, 0, o.name, 0.02); } }); expect(axles.length).toBe(6);
}, 60000);

test('the exhaust in the tail is a notch in the left side only', () => {
  const root = buildShapes('b77w', false).levels[0]!, { s, y } = d.tail.notch!, x = d.main - (s + d.body.length) / 2; root.updateMatrixWorld(true);
  const look = (side: 1 | -1) => new THREE.Raycaster(new THREE.Vector3(x, d.yc + y, side * 3), new THREE.Vector3(0, 0, -side)).intersectObject(root, true)[0]!;
  const width = d.body.half((s + d.body.length) / 2), name = (h: THREE.Intersection) => ((h.object as THREE.Mesh).material as THREE.Material).name;
  // from the right one sees the skin; from the left one looks into the tail, onto the inside of the other half
  expect(name(look(1))).toBe('skin'); expect(name(look(-1))).toBe('hot'); expect(look(-1).point.z).toBeGreaterThan(width * 0.6); expect(look(1).point.z).toBeGreaterThan(width * 0.8);
  // it ends in an upright edge, about 10 cm thick and more than a metre high
  const end = d.body.length; expect(d.body.half(end) * 2).toBeLessThan(0.12); expect(d.body.top(end) - d.body.bottom(end)).toBeGreaterThan(1);
}, 60000);

test('Cathay Pacific, United and American fly it, and the viewer can call each widebody in turn', () => {
  expect((Object.keys(AIRLINES) as LiveryId[]).filter((l) => AIRLINES[l].flies.includes('b77w')).sort()).toEqual(['american', 'cathay', 'united']);
  for (const g of GUESTS) expect(AIRLINES[g.livery].flies, `${g.livery} ${g.id}`).toContain(g.id);
  for (const [seed, dir] of [[8, 1], [9, -1]] as const) {
    const t = new Traffic({ seed, dir, maxPlanes: 8, fleet: FLEET, first: ['b77w'] }), came: string[] = [];
    expect(t.planes.find((p) => p.spec.id === 'b77w')!.livery, 'the first one').toBe('cathay');
    t.onEvent = (e) => { if (e.kind === 'spawn') came.push(`${e.plane!.spec.id} ${e.plane!.livery}`); }; t.advance(120);
    for (let k = 0; k < GUESTS.length; k++) {
      t.requestWide(); const g = t.wantWide!; expect(g).not.toBeNull(); let s = 0; for (; s < 1200 && t.wantWide; s++) t.advance(1);
      expect(t.wantWide, `seed ${seed}: ${g.livery} ${g.id} came after ${s} s`).toBeNull(); expect(came[came.length - 1]).toBe(`${g.id} ${g.livery}`);
    }
  }
}, 120000);

test('no long tail touches the runway when the nose goes up', () => {
  for (const id of ['b77w', 'b788', 'a321', 'b39m'] as const) {
    const c = TYPES[id], t = new Traffic({ seed: 5, dir: 1, maxPlanes: 6, fleet: [id], arrivalEvery: 45, turnaround: 60 }); let least = 99, seen = 0;
    for (let n = 0; n < 1500 * 15; n++) {
      for (let k = 0; k < 4; k++) t.step();
      for (const p of t.planes) if (p.y < 15 && p.pitch > 0.05) { seen++; for (let s = c.main + 8; s <= c.body.length; s += 2) least = Math.min(least, p.y / K + (c.yc + c.body.bottom(s) + (0.6 - p.squat) * c.gear.travel) * Math.cos(p.pitch) - (s - c.main) * Math.sin(p.pitch)); }
    }
    expect(seen, id).toBeGreaterThan(200); expect(least, `${id}: metres between tail and runway`).toBeGreaterThan(id === 'b77w' ? 0.4 : 0.25);
  }
}, 120000);

const lines = TAXIWAYS.filter((t) => t.width !== 0).map((t) => ({ p: taxiPath(t), h: (t.width ?? TAXI_WIDTH) / 2 }));
/** Metres beside the pavement; negative on it. */
function beside(x: number, z: number): number {
  let best = 99;
  for (const r of RUNWAYS) if (x > r.x0 && x < r.x1) best = Math.min(best, Math.abs(z - r.z) - RUNWAY_WIDTH / 2);
  for (const { rect: [a, b, c, e], angle } of AREAS) if (!angle) best = Math.min(best, Math.max(a - x, x - c, b - z, z - e));
  for (const { p, h } of lines) for (let i = 1; i < p.length && best > -1; i++) { const a = p[i - 1]!, b = p[i]!; if (Math.abs(a[0] - x) > 60 && (a[0] - x) * (b[0] - x) > 0) continue; best = Math.min(best, pointSeg(x, z, [a[0], a[1], b[0], b[1]]) - h); }
  return best;
}
test.each([[1, 1], [2, -1]] as const)('its wheels stay on the pavement in every corner, seed %i, direction %i', (seed, dir) => {
  const off = new Set<string>(), ways = new Set<string>(), out = (d.gear.z + d.gear.spread + d.gear.width / 2) * K, t = new Traffic({ seed, dir, maxPlanes: 7, fleet: ['b77w', 'b763f'], arrivalEvery: 50, turnaround: 60 });
  for (let n = 0; n < 2.5 * 3600 * 2; n++) {
    t.advance(0.5);
    for (const p of t.planes) if (p.spec.wide && !p.airborne && p.v > 0.5 && Math.abs(p.x) < 1500) for (const side of [-1, 1]) {
      const x = p.x - Math.sin(p.heading) * out * side, z = p.z + Math.cos(p.heading) * out * side, by = beside(x, z);
      if (p.way) ways.add(p.way); if (by > 0) off.add(`${p.way}: ${by.toFixed(1)} m beside it at ${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
  }
  expect([...off]).toEqual([]);
  expect([...ways].sort()).toEqual(dir === 1 ? ['E1-off', 'E2', 'E2-off', 'E3', 'E3-off'] : ['W1-off', 'W2', 'W2-loop', 'W3', 'W3-off']);
}, 120000);

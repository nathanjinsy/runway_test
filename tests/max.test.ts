import * as THREE from 'three';
import { expect, test } from 'vitest';
import { buildShapes } from '../src/aircraft/build';
import { TYPES } from '../src/aircraft/types';
import { AIRLINES, MAX_FAMILY, SPECS, type LiveryId } from '../src/sim/specs';
import { FLEET, Traffic } from '../src/sim/traffic';

/** From Boeing's airport planning document D6-38A004, revision K, sections 2.2 and 2.7. Metres. */
const BOEING = {
  b37m: { length: 35.56, body: 35.20, wheelbase: 13.36, engine: 10.77, rearDoor: 27.97, rearCargo: 24.05 },
  b38m: { length: 39.47, body: 39.12, wheelbase: 15.60, engine: 13.00, rearDoor: 31.88, rearCargo: 27.97 },
  b39m: { length: 42.11, body: 41.76, wheelbase: 17.17, engine: 14.58, rearDoor: 34.52, rearCargo: 30.61 },
} as const;

test.each(MAX_FAMILY)('%s has the size that Boeing gives', (id) => {
  const d = TYPES[id], b = BOEING[id], K = 1.25, root = buildShapes(id, false).levels[0]!; root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root), near = (a: number, c: number, what: string, by = 0.16) => expect(Math.abs(a - c), `${what}: ${a.toFixed(2)} instead of ${c}`).toBeLessThan(by);
  near(box.max.x - box.min.x, b.length, 'length', 0.4); near(box.max.z - box.min.z, 35.92, 'span', 0.25); near(d.body.length, b.body, 'body'); near(d.main - d.nose, b.wheelbase, 'wheelbase'); near(d.engine.s, b.engine, 'front of the engines');
  near(d.paint.doors[1]!.s, b.rearDoor, 'rear door', 0.3); near(d.paint.hatches[1]!.s, b.rearCargo, 'rear cargo door', 0.3); near(box.max.y, 12.3, 'height', 0.4);
  // the engines hang low, but clear of the ground
  const e = d.engine; near(d.yc + e.y - 1.245 * (1 - e.flat) * e.size, 0.43, 'room below the engines');
  // the simulation uses the same measurements as the model
  near(SPECS[id].length / K, b.length, 'length in the simulation', 0.01); near(SPECS[id].wheelbase / K, b.wheelbase, 'wheelbase in the simulation', 0.05);
  // the skin is smooth where metres were added or taken out
  for (let s = 6.5; s < d.body.length - 0.3; s += 0.1) for (const f of [d.body.top, d.body.bottom, d.body.half]) expect(Math.abs(f(s + 0.1) - f(s)), `${s.toFixed(1)} m`).toBeLessThan(0.07);
});

test('each MAX flies for the airlines that have it', () => {
  const who = (id: string) => (Object.keys(AIRLINES) as LiveryId[]).filter((l) => (AIRLINES[l].flies as readonly string[]).includes(id)).sort();
  expect(who('b37m')).toEqual(['southwest']); expect(who('b38m')).toEqual(['american', 'southwest', 'united']); expect(who('b39m')).toEqual(['united']);
});

test('the whole family stands at the gates at the beginning, and each one can be called', () => {
  for (const [seed, dir] of [[1, 1], [2, -1], [3, 1], [4, -1]] as const) {
    const t = new Traffic({ seed, dir, maxPlanes: 8, fleet: FLEET, windEvery: 1500, first: MAX_FAMILY }), start = t.planes.filter((p) => p.phase === 'parked').map((p) => p.spec.id);
    expect(MAX_FAMILY.filter((id) => start.includes(id)).length, `seed ${seed}: ${start.join()}`).toBeGreaterThan(1);
    const came: string[] = []; t.onEvent = (e) => { if (e.kind === 'spawn') came.push(e.plane!.spec.id); };
    t.advance(900);
    for (let k = 0; k < 3; k++) {
      t.requestMax(); const id = t.wantMax!; expect(MAX_FAMILY).toContain(id); let s = 0; for (; s < 1200 && t.wantMax; s++) t.advance(1);
      expect(t.wantMax, `seed ${seed}: ${id} came after ${s} s`).toBe(null); expect(came[came.length - 1]).toBe(id);
    }
  }
}, 300000);

test('in a few hours all kinds are seen', () => {
  const seen = new Set<string>(); for (const [seed, dir] of [[5, 1], [6, -1]] as const) { const t = new Traffic({ seed, dir, maxPlanes: 8, fleet: FLEET }); t.onEvent = (e) => { if (e.kind === 'spawn') seen.add(`${e.plane!.spec.id} ${e.plane!.livery}`); }; t.advance(4 * 3600); }
  for (const k of ['b37m southwest', 'b38m southwest', 'b38m american', 'b38m united', 'b39m united']) expect([...seen], k).toContain(k);
}, 300000);

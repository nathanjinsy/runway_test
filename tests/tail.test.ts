import * as THREE from 'three';
import { expect, test } from 'vitest';
import { buildShapes } from '../src/aircraft/build';
import { TYPES, type TypeId } from '../src/aircraft/types';

/** All corners of the parts at the very end of the tail: near the middle, below the fin. Life-size metres behind the nose, height above the centre line, sideways. */
function rear(type: TypeId, level: number) {
  const d = TYPES[type], out: { s: number; y: number; z: number; material: string }[] = [], p = new THREE.Vector3(), root = buildShapes(type, false).levels[level]!;
  root.updateMatrixWorld(true);
  root.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; const a = (o.geometry as THREE.BufferGeometry).attributes.position!, used = new Set((o.geometry as THREE.BufferGeometry).index!.array); for (const i of used) { p.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); const s = d.main - p.x; if (s > d.body.length - 1.4 && Math.abs(p.z) < 0.5 && p.y < d.yc + 1.6) out.push({ s, y: p.y - d.yc, z: p.z, material: (o.material as THREE.Material).name }); } });
  return out;
}

test('the exhaust of the 737-800 lies flush in the slanted end of the tail', () => {
  const { body, tail } = TYPES.b738;
  for (const level of [0, 1]) {
    const all = rear('b738', level), hole = all.filter((q) => q.material === 'dark'); expect(hole.length).toBeGreaterThan(30);
    for (const q of all) {
      // only the glass of the tail lamp is behind the body
      expect(q.s, q.material).toBeLessThan(body.length + (q.material === 'glass' ? 0.08 : 0.006));
      if (q.material === 'skin' || q.material === 'glass') continue;
      // distance from the skin, measured straight up from it
      const out = (s0: number, y: number, z: number) => { const s = Math.min(s0, body.length), m = body.mid(s), h = y - m; return Math.hypot(h / (h > 0 ? body.top(s) - m : m - body.bottom(s)), z / body.half(s)) - 1; }, e = 1e-4, at = Math.min(q.s, body.length - 2 * e);
      const steep = Math.hypot(out(at + e, q.y, q.z) - out(at - e, q.y, q.z), out(at, q.y + e, q.z) - out(at, q.y - e, q.z), out(at, q.y, q.z + e) - out(at, q.y, q.z - e)) / (2 * e);
      // far away it lies a little higher, so that it does not flicker
      expect(out(at, q.y, q.z) / steep, `${q.material} ${q.s.toFixed(2)} ${q.y.toFixed(2)}: metres outside the skin`).toBeLessThan(level ? 0.016 : 0.008);
    }
  }
  // the skin is open where the exhaust is, so one looks inside
  const { y, l } = tail.face!.exhaust; expect(rear('b738', 0).some((q) => q.material === 'skin' && Math.abs(q.z) < 0.05 && Math.abs(q.y - y) < l * 0.25 && q.s > 37.5)).toBe(false);
}, 300000);

test('the other types end in an open pipe, not in a plug', () => {
  for (const type of ['a321', 'b763', 'b763f', 'b788', 'b37m', 'b38m', 'b39m'] as const) {
    const { body, tail, main, yc } = TYPES[type], { r, out } = tail.pipe!, middle = (body.top(body.length) + body.bottom(body.length)) / 2;
    const root = buildShapes(type, false).levels[0]!; root.updateMatrixWorld(true);
    // looking into the pipe from behind, the first thing there is lies deep inside
    const hit = new THREE.Raycaster(new THREE.Vector3(main - body.length - 3, yc + middle, 0), new THREE.Vector3(1, 0, 0)); root.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.Material).side = THREE.DoubleSide; });
    expect(hit.intersectObject(root, true)[0]!.distance, type).toBeGreaterThan(3 - out + 0.4); expect(r).toBeGreaterThan(0.1);
  }
}, 300000);

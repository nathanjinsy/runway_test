import { describe, expect, test } from 'vitest';
import { BODY, Crew, TRAILERS, type Unit } from '../src/sim/crew';
import { BUILDINGS, STANDS } from '../src/sim/layout';
import { SPECS, type Spec } from '../src/sim/specs';
import { TYPES } from '../src/aircraft/types';

const K = 1.25;
interface Box { name: string; x: number; z: number; h: number; long: number; half: number }
/** The rectangles a vehicle covers on the ground, trailers included. */
function boxes(u: Unit, name: string): Box[] {
  const [front, back, half] = BODY[u.kind], [x, z, h] = u.at(u.s), mid = ((front - back) / 2) * K;
  const out = [{ name, x: x + Math.cos(h) * mid, z: z + Math.sin(h) * mid, h, long: ((front + back) / 2) * K, half: half * K }], t = TRAILERS[u.kind];
  t?.at.forEach((d, i) => { const [tx, tz, th] = u.at(u.s - d * K); out.push({ name: `${name} trailer ${i + 1}`, x: tx, z: tz, h: th, long: t.long * K, half: t.half * K }); });
  return out;
}
/** Free space between two rectangles along their best separating direction; negative when they overlap. */
function gap(a: Box, b: Box): number {
  let best = -Infinity;
  for (const h of [a.h, a.h + Math.PI / 2, b.h, b.h + Math.PI / 2]) {
    const c = Math.cos(h), s = Math.sin(h), reach = (q: Box) => q.long * Math.abs(c * Math.cos(q.h) + s * Math.sin(q.h)) + q.half * Math.abs(-c * Math.sin(q.h) + s * Math.cos(q.h));
    best = Math.max(best, Math.abs((a.x - b.x) * c + (a.z - b.z) * s) - reach(a) - reach(b));
  }
  return best;
}
/** Parts of a parked aircraft that reach down to the height of a vehicle: body, engines and wheels. */
function aircraft(p: Spec, x: number, stopZ: number): Box[] {
  const tip = stopZ - p.overhang, n = -Math.PI / 2, w = p.service.half * K, e = TYPES[p.id].engine, engine = [e.s + 2.1 * e.size, e.z, 2.35 * e.size, 1.27 * e.size];
  const at = (name: string, dx: number, s: number, long: number, half: number): Box => ({ name, x: x + dx, z: tip + s * K, h: n, long: long * K, half: half * K });
  return [at('body', 0, p.length / K / 2 - 1, p.length / K / 2 - 9, w / K), ...[-1, 1].flatMap((s) => [at('engine', s * engine[1]! * K, engine[0]!, engine[2]!, engine[3]!), at('main wheels', s * (p.small ? 3.6 : 4.8) * K, (p.overhang + p.wheelbase) / K, 1.4, 0.9)])];
}

describe('ground crews', () => {
  for (const stand of [STANDS[1]!, STANDS[2]!]) for (const spec of Object.values(SPECS).filter((s) => s.stand === stand.kind)) {
    test(`${spec.name} on stand ${stand.id}: everybody comes, works and leaves without touching anything`, () => {
      const crew = new Crew(stand, spec), plane = aircraft(spec, stand.x, stand.stopZ), problems = new Map<string, string>();
      crew.serve(spec);
      const front = BUILDINGS.find((b) => b.id === (stand.kind === 'cargo' ? 'cargo' : 'terminal'))!;
      const look = (when: string) => {
        const all = crew.units.map((u) => boxes(u, `${crew.units.indexOf(u)} ${u.kind}`));
        all.forEach((a, i) => {
          for (const p of a) {
            for (const o of plane) { const g = gap(p, o); if (g < 0.05) problems.set(`${p.name} ${o.name}`, `${when}: ${p.name} is ${g.toFixed(2)} m from the ${o.name}`); }
            for (const b of all.slice(i + 1)) for (const q of b) { const g = gap(p, q); if (g < 0.1) problems.set(`${p.name} ${q.name}`, `${when}: ${p.name} and ${q.name}, ${g.toFixed(2)} m`); }
            if (p.z - p.long < front.z + front.d / 2) problems.set(`${p.name} wall`, `${p.name} in the building`);
            if (Math.abs(p.x - stand.x) > 84) problems.set(`${p.name} far`, `${p.name} reaches the next stand`);
          }
        });
      };
      let ready = 0;
      for (let t = 0; t < 75; t += 0.1) {
        crew.step(0.1);
        look(`${t.toFixed(0)} s`);
        if (!ready && crew.units.every((u) => !u.used || (Math.abs(u.s - u.stop) < 0.3 && (!u.height || Math.abs(u.lift - u.height) < 0.1)))) ready = t;
      }
      expect(ready, 'everybody at work').toBeGreaterThan(15);
      expect(ready).toBeLessThan(65);
      if (crew.bridge) expect(crew.docked).toBe(true);
      expect(crew.clear).toBe(false);
      crew.pack();
      let cleared = 0, home = 0;
      for (let t = 0; t < 120 && !home; t += 0.1) { crew.step(0.1); look(`leaving, ${t.toFixed(0)} s`); if (!cleared && crew.clear) cleared = t; if (crew.state === 'home') home = t; }
      if (problems.size) console.log([spec.id, ...problems.values()].join('\n  '));
      expect([...problems.values()].join('\n')).toBe('');
      expect(cleared).toBeGreaterThan(5);
      expect(cleared, 'time to clear the stand').toBeLessThan(45);
      expect(home).toBeLessThan(110);
      // when it is clear, nothing is left where the aircraft or its wings will pass
      for (const u of crew.units) expect(u.s, `${u.kind} back home`).toBe(0);
      for (const u of crew.units) for (const b of boxes(u, u.kind)) expect(Math.abs(b.x - stand.x) - b.long > 38 || b.z < stand.stopZ - 8, `${b.name} waits beside the stand`).toBe(true);
    });
  }
});

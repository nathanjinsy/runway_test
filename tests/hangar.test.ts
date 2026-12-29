import { expect, test } from 'vitest';
import { BUILDINGS, HANGAR_STANDS } from '../src/sim/layout';
import { Plane } from '../src/sim/plane';
import { ALL_STANDS, arrivalRoute, fits, moveRoute, pushbackPath } from '../src/sim/routes';
import { SPECS, type Spec } from '../src/sim/specs';
import { FLEET, Traffic } from '../src/sim/traffic';
import { outline } from './watch';

const hall = (id: string) => BUILDINGS.find((b) => b.id === (id === 'H1' ? 'hangar1' : 'hangar2'))!;
/** Position inside a hangar: across and along its axis, measured from the middle, with the door at +depth / 2. */
function inside(id: string, x: number, z: number): [number, number] {
  const b = hall(id), c = Math.cos(b.angle), s = Math.sin(b.angle), dx = x - b.x, dz = z - b.z;
  return [dx * c + dz * s, -dx * s + dz * c];
}

test('a parked aircraft stands completely inside its hangar, with room for the tug in front', () => {
  for (const h of HANGAR_STANDS) for (const spec of Object.values(SPECS)) {
    if (!fits(h, spec)) continue;
    const p = new Plane(1, spec, 'x'), b = hall(h.id);
    p.park(h);
    for (const [ax, az, bx, bz] of outline(p.x, p.z, p.heading, spec)) for (const [x, z] of [[ax, az], [bx, bz]] as const) {
      const [across, along] = inside(h.id, x, z);
      expect(Math.abs(across), `${spec.id} in ${h.id}, side`).toBeLessThan(b.w / 2 - 4);
      expect(along, `${spec.id} in ${h.id}, back wall`).toBeGreaterThan(-b.d / 2 + 9);
      expect(along, `${spec.id} in ${h.id}, door`).toBeLessThan(b.d / 2);
    }
  }
});

test('on the way in and out nothing touches the door frames', () => {
  for (const h of HANGAR_STANDS) for (const spec of Object.values(SPECS)) {
    if (!fits(h, spec)) continue;
    const b = hall(h.id), check = (x: number, z: number, heading: number, what: string) => {
      for (const [ax, az, bx, bz] of outline(x, z, heading, spec)) for (let k = 0; k <= 1; k += 0.1) {
        const [across, along] = inside(h.id, ax + (bx - ax) * k, az + (bz - az) * k);
        // anything at the front wall has to be within the opening; behind it, between the side walls
        if (Math.abs(along) < b.d / 2 + 1) expect(Math.abs(across), `${spec.id} ${what} ${h.id}`).toBeLessThan(b.w * 0.36 - 1);
      }
    };
    const r = arrivalRoute('W3', spec, h, null), p = new Plane(1, spec, 'x');
    let x = r.track.px(r.endS - 400), z = r.track.pz(r.endS - 400) + spec.wheelbase;
    for (let s = r.endS - 399; s <= r.endS; s += 0.5) {
      const nx = r.track.px(s), nz = r.track.pz(s), l = Math.hypot(nx - x, nz - z);
      x = nx - ((nx - x) / l) * spec.wheelbase; z = nz - ((nz - z) / l) * spec.wheelbase;
      if (s > r.endS - 220) check(x, z, Math.atan2(nz - z, nx - x), 'into');
    }
    p.park(h);
    for (const dir of [1, -1] as const) {
      const out = pushbackPath(h, dir, spec).points;
      for (let i = 1; i < out.length; i++) check(out[i]![0], out[i]![1], Math.atan2(out[i - 1]![1] - out[i]![1], out[i - 1]![0] - out[i]![0]), 'out of');
    }
  }
});

test('trips between gates and hangars exist in the direction taxiway A allows', () => {
  for (const spec of [SPECS.a321, SPECS.b763] as Spec[]) for (const h of HANGAR_STANDS) for (const g of ALL_STANDS.filter((s) => s.kind === spec.stand)) {
    if (!fits(h, spec)) continue;
    expect(moveRoute(g, h, 1, spec).stops.length).toBeGreaterThan(2);
    expect(moveRoute(h, g, -1, spec).stops.length).toBeGreaterThan(2);
  }
});

test.each([[1, 61], [-1, 62]] as const)('direction %i: aircraft are towed into the hangars and come out again', (dir, seed) => {
  const t = new Traffic({ seed, dir, maxPlanes: 8, fleet: FLEET }), log: string[] = [];
  let towed = 0, out = 0, asked = false;
  t.onEvent = (e) => { if (e.kind === 'hangar') log.push(`${e.plane!.spec.id} in ${e.plane!.stand!.id}`); };
  const before = new Map<number, string>();
  for (let s = 0; s < 3 * 3600; s++) {
    t.advance(1);
    if (s === 1200) { t.requestHangar(); asked = true; }
    for (const p of t.planes) {
      if (p.phase === 'tow-in' && p.v > 0.1) { towed++; expect(p.hooked).toBe(true); expect(p.v).toBeLessThan(2.6); }
      if (p.phase === 'pushback' && before.get(p.id) === 'parked' && p.stand?.kind === 'hangar') out++;
      before.set(p.id, p.phase);
    }
  }
  expect(asked).toBe(true);
  expect(t.wantHangar).toBe(false);
  expect(log.length, log.join(', ')).toBeGreaterThan(3);
  expect(new Set(log.map((l) => l.slice(-2))).size).toBe(2);
  expect(towed).toBeGreaterThan(100);
  expect(out).toBeGreaterThan(2);
}, 300000);

test('FedEx and UPS each park in front of their own half of the cargo hall', () => {
  const seen = new Set<string>();
  for (const dir of [1, -1] as const) {
    const t = new Traffic({ seed: 63, dir, maxPlanes: 8, fleet: FLEET, windEvery: 1500 });
    for (let s = 0; s < 2 * 3600; s++) { t.advance(1); for (const p of t.planes) if (p.phase === 'parked' && p.stand?.kind === 'cargo') seen.add(`${p.livery} ${p.stand.id}`); }
  }
  expect([...seen].sort()).toEqual(['fedex C1', 'ups C2']);
}, 300000);

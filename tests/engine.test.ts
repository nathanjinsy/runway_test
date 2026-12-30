import * as THREE from 'three';
import { expect, test } from 'vitest';
import { buildShapes } from '../src/aircraft/build';
import { wrapAngle } from '../src/sim/path';
import type { Plane } from '../src/sim/plane';
import type { Dir } from '../src/sim/routes';
import { FLEET, Traffic } from '../src/sim/traffic';

const DEG = 180 / Math.PI;
/** One moment of a flight with a dead engine. Everything is counted towards that engine: positive means to its side. */
interface Moment { t: number; nose: number; wing: number; aside: number; rudder: number; y: number; phase: Plane['phase'] }

/** Plays a bird strike and notes how the aircraft moves, seen from outside only: its heading and place against the runway. */
function strike(seed: number, dir: Dir) {
  const sim = new Traffic({ seed, dir, maxPlanes: 8, fleet: FLEET }), out: Moment[] = []; sim.advance(200); sim.play('bird-strike');
  let p: Plane | undefined, z0 = 0, since = 0, landed: { z: number; nose: number } | null = null;
  for (let n = 0; n < 60 * 2400 && !landed; n++) {
    sim.step(); const c = sim.scenario; if (!c) break;
    if (!p && c.struck < Infinity) { p = c.star!; z0 = p.z; since = sim.time; }
    if (!p) continue;
    const side = p.failed * dir; // right of the aircraft is down on the map when it flies to the right
    out.push({ t: sim.time - since, nose: wrapAngle(p.heading - (dir === 1 ? 0 : Math.PI)) * p.failed * DEG, wing: p.roll * p.failed * DEG, aside: (p.z - z0) * side, rudder: p.rudder * p.failed, y: p.y, phase: p.phase });
    if (p.phase === 'rollout') landed = { z: p.z, nose: wrapAngle(p.heading - (dir === 1 ? 0 : Math.PI)) * DEG };
  }
  return { failed: p!.failed, out, landed: landed! };
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

test('with one engine the nose swings towards the dead one, and the pilots hold against it', () => {
  const sides = new Set<string>();
  // six strikes, and more until both engines have failed in both directions
  for (let seed = 1; seed <= 6 || (seed <= 16 && sides.size < 4); seed++) {
    const dir = seed % 2 ? 1 : -1;
    const { failed, out, landed } = strike(seed, dir), during = (a: number, b: number) => out.filter((m) => m.t >= a && m.t < b); sides.add(`${failed} ${dir}`);
    const peak = during(0, 8).reduce((a, m) => (m.nose > a.nose ? m : a)), far = during(0, 25).reduce((a, m) => (m.aside > a.aside ? m : a)), later = during(18, 24);
    const all = `seed ${seed}, dir ${dir}, engine ${failed}: nose ${peak.nose.toFixed(1)} after ${peak.t.toFixed(1)} s, wing ${Math.max(...during(0, 4).map((m) => m.wing)).toFixed(1)}, aside ${far.aside.toFixed(1)} m after ${far.t.toFixed(1)} s, later nose ${mean(later.map((m) => m.nose)).toFixed(2)} wing ${mean(later.map((m) => m.wing)).toFixed(1)} rudder ${mean(later.map((m) => m.rudder)).toFixed(2)} aside ${later[later.length - 1]!.aside.toFixed(1)}, landed ${landed.z.toFixed(2)} ${landed.nose.toFixed(2)}`;
    // a clear swing within seconds, before the rudder stops it; the aircraft drifts after its nose
    expect(peak.nose, all).toBeGreaterThan(3); expect(peak.nose, all).toBeLessThan(9); expect(peak.t, all).toBeGreaterThan(1); expect(peak.t, all).toBeLessThan(5);
    expect(during(0, 0.9).every((m) => Math.abs(m.rudder) < 0.25), all).toBe(true);
    expect(far.aside, all).toBeGreaterThan(3); expect(far.aside, all).toBeLessThan(25);
    // then straight ahead: rudder and a little lean towards the good engine
    expect(Math.abs(mean(later.map((m) => m.nose))), all).toBeLessThan(1); expect(mean(later.map((m) => m.rudder)), all).toBeLessThan(-0.3); expect(mean(later.map((m) => m.wing)), all).toBeLessThan(-1); expect(mean(later.map((m) => m.wing)), all).toBeGreaterThan(-5);
    // and down on the middle of the runway, pointing along it
    expect(Math.abs(landed.z), all).toBeLessThan(0.6); expect(Math.abs(landed.nose), all).toBeLessThan(1.5);
  }
  expect(sides.size).toBe(4);
}, 120000);

test('the rudder turns away from the dead engine', () => {
  const { axis } = buildShapes('b738', false).hinges.rudder!;
  // its rear edge, for a dead right engine: the rudder value is negative and the edge goes to the left, which pushes the nose to the left
  const edge = new THREE.Vector3(-1, 0, 0).applyAxisAngle(axis, -0.6 * 0.4);
  expect(edge.z).toBeLessThan(-0.15);
});

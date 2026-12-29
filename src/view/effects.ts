import { BANGS } from '../sim/scenario';
import type { Traffic } from '../sim/traffic';
import type { Plane } from '../sim/plane';
import type { Smoke } from '../world/smoke';
import type { Vapour } from '../world/trails';
import { TYPES, type TypeId } from '../aircraft/types';
import type { Heat } from '../world/heat';

const K = 1.25;
/** Sends off smoke, spray and vapour as the aircraft land and take off. */
export class Effects {
  /** How wet the ground is and how damp the air, 0 to 1. */
  wet = 0;
  private readonly due = new Map<number, { main: number; nose: number; noseUp: number; spray: number; phase: string }>();
  constructor(private readonly sim: Traffic, private readonly smoke: Smoke, private readonly vapour: Vapour, private readonly heat: Heat, private readonly where: (p: Plane) => { x: number; y: number; z: number; heading: number; pitch: number; roll: number }) {}

  /** `dt` is in seconds of the simulation. */
  update(dt: number) {
    this.vapour.clear(); this.heat.clear();
    for (const p of this.sim.planes) {
      const t = this.due.get(p.id) ?? this.due.set(p.id, { main: 0, nose: 0, noseUp: p.noseUp, spray: 0, phase: p.phase }).get(p.id)!;
      if (p.phase === 'rollout' && t.phase === 'flare') t.main = 0.42; // the wheels spin up in less than half a second
      if (p.phase === 'rollout' && t.noseUp > 0 && p.noseUp === 0) t.nose = 0.22;
      t.noseUp = p.noseUp; t.phase = p.phase;
      const w = this.where(p), c = Math.cos(w.heading), s = Math.sin(w.heading), d = TYPES[p.spec.id as TypeId], v = p.v;
      const at = (ahead: number, right: number): [number, number] => [w.x + c * ahead - s * right, w.z + s * ahead + c * right];
      const some = (n: number) => { const k = Math.floor(n); return k + (Math.random() < n - k ? 1 : 0); }, r = (q: number) => (Math.random() - 0.5) * 2 * q;
      if (t.main > 0 && dt > 0) {
        const part = Math.min(dt, t.main); t.main -= dt;
        for (const side of [-1, 1]) for (let i = some(part * 120); i > 0; i--) {
          const back = Math.random() * part * v, [x, z] = at(-back - 0.4 + r(0.5), side * d.gear.z * K + r(0.5)), carry = v * (0.30 + Math.random() * 0.22);
          this.smoke.puff('smoke', x, 0.15, z, c * carry - s * (side * 1.6 + r(1.2)), 1.0 + Math.random() * 1.5, s * carry + c * (side * 1.6 + r(1.2)), 0.5 + Math.random() * 0.4, 4.2 + Math.random() * 3.6, 2.6 + Math.random() * 2.2, 0.62);
        }
      }
      if (t.nose > 0 && dt > 0) {
        const part = Math.min(dt, t.nose); t.nose -= dt;
        for (let i = some(part * 70); i > 0; i--) { const [x, z] = at(p.spec.wheelbase - Math.random() * part * v, r(0.4)); this.smoke.puff('smoke', x, 0.1, z, c * v * 0.35 + r(1), 0.7 + Math.random(), s * v * 0.35 + r(1), 0.3, 2.4 + Math.random() * 1.6, 1.6 + Math.random(), 0.34); }
      }
      // water thrown up behind the wheels on a damp runway
      const rolling = p.phase === 'rollout' || p.phase === 'take-off';
      if (this.wet > 0.4 && rolling && v > 16 && dt > 0) {
        const much = ((v - 16) / 55) * this.wet;
        for (const [ahead, right, k] of [[0, d.gear.z * K, 1], [0, -d.gear.z * K, 1], ...(p.noseUp < 0.5 ? [[p.spec.wheelbase, 0, 0.5]] : [])] as const) for (let i = some(dt * 62 * k); i > 0; i--) {
          const [x, z] = at(ahead! - 0.6 - Math.random() * dt * v, right! + r(0.6)), carry = v * (0.42 + Math.random() * 0.25);
          this.smoke.puff('spray', x, 0.1, z, c * carry - s * r(2.6), 1.4 + Math.random() * 2.4 * much, s * carry + c * r(2.6), 0.35, 1.6 + 2.6 * much, 0.55 + Math.random() * 0.5, 0.20 * much * k!);
        }
        // reversed thrust blows it forwards
        if (p.reverse > 0.5) for (const side of [-1, 1]) for (let i = some(dt * 30); i > 0; i--) { const [x, z] = at(p.spec.wheelbase * 0.3 + r(2), side * (p.spec.small ? 5.75 : 7.9) * K + r(1.5)); this.smoke.puff('spray', x, 0.2, z, c * (v + 7 + r(4)) - s * r(3), 1.2 + Math.random() * 1.6, s * (v + 7 + r(4)) + c * r(3), 0.8, 4.2, 0.9 + Math.random() * 0.5, 0.17 * much); }
      }
      // an engine that birds have flown into: bangs with flames behind it, then soot for a while
      if (p.failed && this.sim.scenario?.star === p && dt > 0) {
        const since = this.sim.time - this.sim.scenario.struck, E = d.engine, rear = (d.main - E.s - 4.0 * E.size) * K, h = (d.yc + E.y) * K, flat = Math.cos(w.pitch), up = Math.sin(w.pitch), [x, z] = at(rear * flat - h * up, p.failed * E.z * K), y = w.y + h * flat + rear * up - p.failed * Math.sin(w.roll) * E.z * K;
        if (since < 34 && p.airborne) {
          const lit = BANGS.some((b) => since >= b && since < b + 0.16);
          for (let i = lit ? some(dt * 260) : 0; i > 0; i--) { const back = Math.random(), carry = v * (0.93 - 0.35 * back); this.smoke.puff('flame', x - c * back * 5 + r(0.4), y + r(0.35), z - s * back * 5 + r(0.4), c * carry + r(3), p.climbRate + r(2), s * carry + r(3), 0.8, 1.9 - back, 0.14 + Math.random() * 0.16, 0.95); }
          const much = since < 3 ? 1 : Math.max(0, 1 - (since - 3) / 31) ** 1.5;
          for (let i = some(dt * 46 * much); i > 0; i--) { const back = Math.random() * dt * v; this.smoke.puff('soot', x - c * back, y + r(0.3), z - s * back, c * v * 0.10 + r(1.2), p.climbRate * 0.25 + r(0.8), s * v * 0.10 + r(1.2), 0.7, 3.4 + Math.random() * 2.6, 2.4 + Math.random() * 1.8, 0.34 * (0.35 + 0.65 * much)); }
        }
      }
      // hot air behind the engines; reversed thrust goes forwards and up instead, and is gone at once
      if (p.engine > 0.06 && p.reverse < 0.4) {
        const E = d.engine, up = Math.sin(w.pitch), flat = Math.cos(w.pitch), rear = (d.main - E.s - 4.3 * E.size) * K, h = (d.yc + E.y) * K;
        for (const side of [-1, 1]) if (side !== p.failed) { const [x, z] = at(rear * flat - h * up, side * E.z * K); this.heat.put(x, w.y + h * flat + rear * up - side * Math.sin(w.roll) * E.z * K, z, -c * flat, -up, -s * flat, p.engine * (1 - p.reverse), E.size); }
      }
      // vapour from the ends of the flaps
      if (this.wet > 0.2 && p.airborne && w.y < 420 && p.flaps > 0.3) {
        const k = this.wet * Math.min(1, w.y / 3) * (1 - w.y / 420) * (p.phase === 'climb' ? 0.8 : 0.55) * (0.75 + 0.25 * Math.sin(this.sim.time * 1.3 + p.id)), climb = p.climbRate / Math.max(v, 1), l = Math.hypot(1, climb);
        for (const side of [-1, 1]) { const [x, z] = at(-3.4 * K, side * p.spec.span * 0.335); this.vapour.put(x, w.y + (d.yc + 0.2) * K + Math.sin(w.pitch) * -3.4 * K + side * -Math.sin(w.roll) * p.spec.span * 0.335 * -1, z, -c / l, -climb / l, -s / l, 46, k); }
      }
    }
    if (this.due.size > 40) for (const id of this.due.keys()) if (!this.sim.planes.some((p) => p.id === id)) this.due.delete(id);
    this.vapour.show(); this.heat.show(); this.smoke.update(dt);
  }
}

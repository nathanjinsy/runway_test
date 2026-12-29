import { modelOf, type World } from '../world/world';
import { drawCrews } from '../world/crews';
import { drawRescue } from '../world/rescue';
import { drawYard } from '../world/yard';
import { VAN } from '../sim/yard';
import { TRUCK } from '../sim/rescue';
import { BODY } from '../sim/crew';
import { Effects } from './effects';
import type { LiveryId } from '../sim/specs';
import type { Plane, PlaneState } from '../sim/plane';
import { wrapAngle } from '../sim/path';
import { stopBars } from '../sim/stopbars';
import { DT, RUSH_PLANES, type Traffic } from '../sim/traffic';

/** Draws the simulated aircraft with the models in the world. Between two simulation steps it blends positions, so motion stays even. */
export class TrafficView {
  /** Simulation seconds per real second. */
  rate = 1;
  private left = 0;
  /** The moment shown, between the last two simulation steps. */
  private k = 1;
  private slots: (number | null)[];
  private before = new Map<number, PlaneState>();
  private tugsBefore: { x: number; z: number; heading: number }[] = [];

  readonly effects: Effects;

  constructor(private world: World, readonly sim: Traffic) {
    world.smoke.clear();
    this.effects = new Effects(sim, world.smoke, world.vapour, world.stage.heat, (p) => this.where(p));
    this.slots = world.planes.map(() => null);
    this.remember();
    this.show();
  }

  /** Moves time on by a number of real seconds and places every aircraft. */
  update(seconds: number) {
    this.left += seconds * this.rate;
    let steps = Math.floor(this.left / DT);
    this.left -= steps * DT;
    const passed = steps * DT;
    for (; steps > 0; steps--) { if (steps === 1) this.remember(); this.sim.step(); }
    this.k = this.left / DT; this.effects.wet = this.world.damp; this.effects.update(passed);
    this.show(this.k);
  }

  /** Jumps ahead without drawing, until `when` is true or `limit` seconds have passed. Used to set up pictures. */
  skip(limit: number, when?: () => boolean): boolean {
    let found = false; this.k = 1;
    for (let n = Math.round(limit / DT); n > 0 && !found; n--) { this.remember(); this.sim.step(); if (n % 3 === 0) { this.effects.wet = this.world.damp; this.effects.update(3 * DT); } found = when?.() ?? false; }
    this.show(1);
    return found || !when;
  }

  /** Exactly one simulation step, for film: `glide` then shows any moment between the last step and this one. */
  tick() { this.remember(); this.sim.step(); this.k = 1; this.effects.wet = this.world.damp; this.effects.update(DT); this.show(1); }
  /** Moves aircraft and tugs only, for the many renders within one frame of film. */
  glide(k: number) { this.k = k; for (const p of this.sim.planes) { const i = this.slots.indexOf(p.id); if (i >= 0) this.put(p, i, k); } this.tugs(k); }

  private remember() {
    this.tugsBefore = this.sim.tugs.map((t) => ({ x: t.x, z: t.z, heading: t.heading }));
    for (const p of this.sim.planes) {
      const m = this.before.get(p.id);
      if (m) copy(p, m); else this.before.set(p.id, copy(p, {} as PlaneState));
    }
    if (this.before.size > this.sim.planes.length) for (const id of this.before.keys()) if (!this.sim.planes.some((p) => p.id === id)) this.before.delete(id);
  }

  /** `k` runs from the previous simulation step (0) to the latest one (1); film exposures go a little beyond. */
  show(k = 1) {
    this.k = k;
    const { planes } = this.sim;
    this.slots.forEach((id, i) => { if (id !== null && !planes.some((p) => p.id === id)) { this.slots[i] = null; this.world.hide(i); } });
    for (const p of planes) {
      let i = this.slots.indexOf(p.id);
      if (i < 0) { i = this.slots.indexOf(null); if (i < 0) { if (this.slots.length >= RUSH_PLANES) continue; i = this.slots.push(null) - 1; this.world.room(this.slots.length); } this.slots[i] = p.id; }
      this.world.setModel(i, modelOf(p.spec.id, p.livery), p.livery);
      this.world.planes[i]!.speed = p.phase === 'pushback' ? -p.v : p.v;
      this.put(p, i, k);
    }
    this.slots.forEach((id, i) => { if (id === null) this.world.hide(i); });
    const { fleet } = this.world, brands = new Map<string, LiveryId>();
    for (const p of planes) if (p.stand && p.phase === 'parked') brands.set(p.stand.id, p.livery);
    fleet.clear();
    drawCrews(fleet, this.sim.crews, Math.min(1, k), this.sim.time, brands);
    drawYard(fleet, this.sim.yard, Math.min(1, k));
    drawRescue(fleet, this.sim.rescue, this.sim.flock, Math.min(1, k), this.sim.time + (Math.min(1, k) - 1) * DT);
    this.world.setWind(this.sim.turningTo ?? this.sim.dir);
    if (Math.abs(this.sim.time - this.looked) > 0.25) { this.looked = this.sim.time; this.world.setHolds(stopBars(planes)); }
    this.shine(); this.tugs(k);
  }
  private tugs(k: number) { this.sim.tugs.forEach((t, i) => { const m = this.tugsBefore[i]!; this.world.tugs.place(i, m.x + (t.x - m.x) * k, m.z + (t.z - m.z) * k, m.heading + wrapAngle(t.heading - m.heading) * k); }); }
  private put(p: Plane, i: number, k: number) {
    const s = this.at(p, k);
    this.world.place(i, s.x, s.z, s.heading, s.y, s.pitch, s.roll, { gear: p.gear, flaps: p.flaps, spoilers: p.spoilers, fan: p.engine, steer: -p.steer, lights: p.lights, landing: p.landing, elevator: p.elevator, aileron: p.aileron, rudder: p.rudder, reverse: p.reverse, squat: p.squat, noseUp: p.noseUp, lift: p.lift, strobe: p.strobe, failed: p.failed });
    if (this.unseen === p.id) this.world.planes[i]!.craft.root.visible = false;
  }

  private looked = -1;
  /** The aircraft the camera sits in. */
  private unseen: number | null = null;
  /** Vehicles that drive, and the tugs at work, have their lamps on. */
  private shine() {
    const { lit } = this.world; lit.length = 0;
    for (const c of this.sim.crews) for (const u of c.units) {
      if (u.kind === 'person' || (!u.v && c.state === 'home')) continue;
      const [x, z, heading] = u.at(u.s), [front, back] = BODY[u.kind];
      if (u.v || u.s > 1) lit.push({ x, z, heading, front: front * 1.25, back: back * 1.25, moving: u.v > 0.05, ...(u.kind === 'galley' || u.kind === 'fuel' || u.kind === 'loader' ? { beacon: [front * 0.8, u.kind === 'loader' ? 3 : 3.1] as const } : {}) });
    }
    for (const c of [...this.sim.yard.vans, ...this.sim.yard.others]) if (c.v > 0.05 || (c.kind === 'crew' && c.z < -712 && this.sim.yard.leaving === c)) lit.push({ x: c.x, z: c.z, heading: c.heading, front: VAN.half, back: VAN.half, moving: true, ...(c.kind === 'crew' ? { beacon: [0.25, 3.2] as const } : {}) });
    if (this.sim.rescue.lights) for (const t of this.sim.rescue.trucks) lit.push({ x: t.x, z: t.z, heading: t.heading, front: TRUCK.front, back: TRUCK.back, moving: true, red: [[10, 4.5, -1.5], [10, 4.5, 1.5], [-3.2, 4.5, 1.7], [-3.2, 4.5, -1.7]] });
    for (const t of this.sim.tugs) if (t.state !== 'home') lit.push({ x: t.x, z: t.z, heading: t.heading, front: 8.98, back: 0, moving: true, beacon: [6, 2.75, 0.69] });
  }

  /** Where an aircraft is drawn right now. */
  where(p: Plane) { return this.at(p, this.k); }
  /** Hides or shows one aircraft, for the view from its own cockpit. */
  setVisible(p: Plane, visible: boolean) { this.unseen = visible ? null : p.id; const i = this.slots.indexOf(p.id); if (i >= 0) this.world.planes[i]!.craft.root.visible = visible; }

  /** The model that shows an aircraft now. */
  craftOf(p: Plane) { const i = this.slots.indexOf(p.id); return i >= 0 ? this.world.planes[i]!.craft : null; }

  private at(p: Plane, k: number) {
    const m = this.before.get(p.id) ?? p, mix = (a: number, b: number) => a + (b - a) * k;
    return { x: mix(m.x, p.x), y: mix(m.y, p.y), z: mix(m.z, p.z), heading: m.heading + wrapAngle(p.heading - m.heading) * k, pitch: mix(m.pitch, p.pitch), roll: mix(m.roll, p.roll) };
  }
}

function copy(from: PlaneState, to: PlaneState): PlaneState {
  to.x = from.x; to.y = from.y; to.z = from.z; to.heading = from.heading; to.pitch = from.pitch; to.roll = from.roll;
  return to;
}

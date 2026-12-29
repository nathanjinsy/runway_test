/**
 * The airport's fire trucks. After an alarm they drive from their station to runway 1 and wait beside it for the landing, then
 * gather round the aircraft on the runway, and drive home once it has left. They cross taxiway A only when it is theirs.
 */
import { FIRE_BAYS } from './layout';
import { Track, roundedPath, wrapAngle, type Corner, type P2 } from './path';
import type { Plane } from './plane';
import type { Dir } from './routes';

/** As drawn: metres from the rear axle to the front and to the back, and half the width. */
export const TRUCK = { front: 11.6, back: 3.5, half: 1.95 } as const;
/** Part of taxiway A that the road crosses, and the runway. */
export const CROSSING = 'LL', RUNWAY = 'R1';
/** Asks for a part of the airport, says whether it is free, and gives it back. */
export interface Ground { take(block: string): boolean; mine(block: string): boolean; give(block: string): void }

const ROAD_X = -800, FIELD_X = -650, FIELD_Z = -104, BAY_Z = -508, YARD_Z = -467;
/** Before and behind taxiway A, seen from the station, so far away that the widest wings pass; and where the next one waits while somebody backs into the station. */
const NORTH = -304, SOUTH = -199, SOUTH_HOME = -189, YARD_GATE = -430, GAP = 21;
/** Seconds the crew needs to get on board, and the doors to open. */
const ON_BOARD = 7, DOOR = 5;
/** Seconds that two of them walk to the engine, and look at it. */
export const WALK = 17, LOOK = 24;

export class Truck {
  x: number; z: number; heading = Math.PI / 2;
  /** One step ago, for even motion in the picture. */
  x0: number; z0: number; heading0 = Math.PI / 2;
  v = 0; s = 0; track: Track | null = null; rear = false;
  constructor(readonly bay: number) { this.x = this.x0 = bay; this.z = this.z0 = BAY_Z; }
  follow(points: P2[], rear = false) { this.track = new Track(points, (_x, z) => (rear ? 2.4 : Math.abs(z) < 60 ? 28 : z > -440 ? 15 : 6), 1.6, 1.9); this.s = 0; this.v = 0; this.rear = rear; }
  /** The rest of the present way. */
  rest(): P2[] { const t = this.track!, out: P2[] = []; for (let s = this.s; s < t.length; s += 2) out.push([t.px(s), t.pz(s)]); return out; }
  get left() { return this.track ? this.track.length - this.s : 0; }
}

export type RescueState = 'home' | 'alarm' | 'out' | 'standby' | 'go' | 'there' | 'back';
export class Rescue {
  readonly trucks: readonly Truck[] = FIRE_BAYS.map((x) => new Truck(x));
  state: RescueState = 'home';
  /** Seconds in this state. */
  time = 0;
  /** 1 = the doors of the station are open. */
  door = 0; door0 = 0;
  private star: Plane | null = null;
  /** Side of the damaged engine: -1 = up on the map. */
  private side: 1 | -1 = 1;
  /** Who drives home first, second and third. */
  private order: Truck[] = [];
  /** Where the two on foot begin, and where they look at the engine. */
  private walk: [P2, P2] = [[0, 0], [0, 0]];
  constructor(private readonly ground: Ground) {}

  private enter(s: RescueState) { this.state = s; this.time = 0; }
  /** With siren: on the way to the emergency only. */
  get hurry() { return this.state === 'alarm' || this.state === 'out' || this.state === 'go'; }
  /** The red lamps on their roofs. */
  get lights() { return this.state !== 'home'; }
  /** All work is done at the aircraft. */
  get finished() { return this.state === 'there' && this.time > 2 * WALK + LOOK; }

  alarm(star: Plane) { if (this.state === 'home') { this.star = star; this.enter('alarm'); } }

  step(dt: number) {
    this.door0 = this.door;
    for (const t of this.trucks) { t.x0 = t.x; t.z0 = t.z; t.heading0 = t.heading; }
    if (this.state === 'home') { this.door = Math.max(0, this.door - dt / DOOR); return; }
    this.time += dt; this.door = Math.min(1, this.door + dt / DOOR);
    const star = this.star!;
    switch (this.state) {
      case 'alarm':
        if (this.time > ON_BOARD) {
          for (const t of this.trucks) t.follow(roundedPath([[t.bay, BAY_Z], [t.bay, YARD_Z, 13], [ROAD_X, YARD_Z, 13], [ROAD_X, -150, 30], [FIELD_X, -150, 30], [FIELD_X, FIELD_Z]], 1));
          this.enter('out');
        }
        break;
      case 'out': if (this.trucks.every((t) => t.v < 0.05 && t.left < GAP * 3) && this.time > 20) this.enter('standby'); break;
      case 'standby': {
        // moving right, the aircraft passes the trucks before it touches down; moving left, it comes towards them
        const safe = star.dir === 1 ? star.phase === 'rollout' : (star.phase === 'rollout' && star.v < 7) || star.phase === 'stopped';
        if (safe) this.gather(star);
        break;
      }
      case 'go': if (star.phase === 'stopped' && this.trucks.every((t) => t.left < 0.3)) this.enter('there'); break;
      case 'there': if (star.phase !== 'stopped' && this.finished && this.trucks.every((t) => Math.hypot(t.x - star.x, t.z - star.z) > 150 || Math.abs(star.z) > 75)) { this.goHome(); } break;
      default: break;
    }
    this.trucks.forEach((t, i) => this.drive(t, i, dt));
    this.keep();
    if (this.state === 'back' && this.trucks.every((t) => t.rear && t.left < 0.05)) { for (const t of this.trucks) { t.track = null; t.v = 0; } this.star = null; this.enter('home'); }
  }

  /** Asks for the pieces of the airport that are needed now, and gives them back as soon as they are free. */
  private keep() {
    const { ground, trucks } = this, moving = this.state === 'out' || this.state === 'back', over = (t: Truck) => t.z > NORTH + 0.5 && t.z < SOUTH - 0.5 && t.x < ROAD_X + 12;
    // somebody has it still before them
    const comes = moving && trucks.some((t) => !!t.track && !t.rear && (this.state === 'out' ? t.z < SOUTH - 0.5 : t.z > NORTH + 0.5)), near = moving && trucks.some((t) => t.x < ROAD_X + 30 && (this.state === 'out' ? t.z > NORTH - 70 && t.z < SOUTH : t.z < -120 && t.z > NORTH));
    if (near && !ground.mine(CROSSING)) ground.take(CROSSING);
    if (ground.mine(CROSSING) && !comes && !trucks.some(over)) ground.give(CROSSING);
    // the runway stays closed until the last truck has left it; on the way back they look for parts that may lie there
    const there = trucks.some((t) => t.z > -62);
    if (there && !ground.mine(RUNWAY)) ground.take(RUNWAY);
    if (!there && ground.mine(RUNWAY)) ground.give(RUNWAY);
  }

  private drive(t: Truck, i: number, dt: number) {
    if (!t.track) return;
    let stop = t.track.length - (this.state === 'out' || this.state === 'standby' ? GAP * i : 0), limit = Infinity;
    const gate = (z: number, open: boolean, way: 1 | -1) => { if (open || t.rear || (z - t.z) * way < -0.5) return; if (Math.abs(t.x - ROAD_X) < 14) stop = Math.min(stop, t.s + Math.max(0, (z - t.z) * way)); };
    if (this.state === 'out') {
      gate(NORTH, this.ground.mine(CROSSING), 1);
      if (i && t.s < 1 && this.trucks[i - 1]!.z < YARD_Z + 26) stop = t.s; // one after the other out of the yard
    }
    if (this.state === 'back') {
      gate(SOUTH_HOME, this.ground.mine(CROSSING), -1); // further back than on the way out, because now the long front points at the taxiway
      // the one before has to be ahead where their ways meet, and has to be in the station before the next one backs in
      const n = this.order.indexOf(t), before = this.order[n - 1], togo = (q: Truck) => q.left - (q.bay - FIRE_BAYS[0]!);
      if (before && !before.rear && !t.rear) stop = Math.min(stop, Math.max(t.s, t.s + togo(t) - togo(before) - GAP));
      gate(YARD_GATE, !before || (before.rear && before.left < 6), -1);
      if (!t.rear && t.left < 0.05 && t.v < 0.05) t.follow(roundedPath([[t.x, t.z], [t.bay, YARD_Z, 14], [t.bay, BAY_Z]], 0.5), true);
    }
    // not too close behind the one ahead
    for (const q of this.trucks) {
      if (q === t || !q.track || t.rear) continue;
      const dx = q.x - t.x, dz = q.z - t.z, ahead = dx * Math.cos(t.heading) + dz * Math.sin(t.heading), across = Math.abs(dz * Math.cos(t.heading) - dx * Math.sin(t.heading));
      if (ahead > 2 && ahead < 60 && across < 5) limit = Math.min(limit, Math.max(0, q.v + (ahead - GAP - 1) * 0.45));
    }
    const left = stop - t.s, want = left <= 0.03 ? 0 : Math.min(t.track.speed(t.s), t.track.speed(t.s + t.v), limit, Math.sqrt(2.4 * left) + 0.04);
    t.v = Math.max(0, t.v + Math.max(-2.6 * dt, Math.min((t.rear ? 0.6 : 1.25) * dt, want - t.v)));
    if (left > 0) t.s = Math.min(t.s + t.v * dt, stop); else t.v = 0;
    t.x = t.track.px(t.s); t.z = t.track.pz(t.s);
    t.heading += wrapAngle(t.track.heading(t.s) + (t.rear ? Math.PI : 0) - t.heading) * Math.min(1, dt * 9);
  }

  /** Round the aircraft: one beside the damaged engine, one on the other side, and one behind the tail or in front of the nose. */
  private gather(p: Plane) {
    const d: Dir = p.dir, halt = p.route!.track.px(p.route!.haltS!), main = halt - d * p.spec.wheelbase, nose = halt + d * p.spec.overhang, tail = nose - d * p.spec.length, off = p.spec.span / 2 + 12;
    this.side = ((p.failed || 1) * d) as 1 | -1; const { side } = this, engine = main + d * p.spec.wheelbase * 0.34;
    const places: readonly [x: number, z: number][] = d === 1 ? [[engine - 4, side * off], [main - 16, -side * off], [tail - 24, side * 7]] : [[engine - 9, side * off], [main - 4, -side * off], [nose - 34, 40]];
    this.trucks.forEach((t, i) => {
      const [x, z] = places[i]!, lane = [-9, 9, 0][i]!, turn = Math.max(-540, x - 200), way: Corner[] = [[turn, lane, 130], [turn + 95, z, 130]];
      const rest = t.rest(); // first to the end of the present way
      t.follow([...rest, ...roundedPath([[FIELD_X, FIELD_Z], [FIELD_X, lane, 30], ...way, [x, z]], 1).slice(1)]);
    });
    const body = side * (p.spec.small ? 6.1 : 8.2) * 1.25;
    this.walk = [[engine + 6, side * (off - 3)], [engine + 5.5, body + side * 4.6]];
    this.enter('go');
  }

  private goHome() {
    for (const t of this.trucks) {
      const lane = t.z > 0 ? t.z - 29 : t.z + 29;
      t.follow([...roundedPath([[t.x, t.z], [t.x + 26, t.z, 14], [t.x + 26, lane, 14], [FIELD_X, lane, 20], [FIELD_X, -150, 30], [ROAD_X, -150, 30], [ROAD_X, YARD_Z, 13], [t.bay + 21, YARD_Z]], 1)]);
    }
    this.order = [...this.trucks].sort((a, b) => a.left - a.bay - (b.left - b.bay));
    this.enter('back');
  }

  /** The two who look at the engine: where they are, which way they face, and whether they walk. */
  people(): { x: number; z: number; heading: number; walking: boolean; far: number }[] {
    if (this.state !== 'there') return [];
    const t = this.time, k = Math.min(1, Math.max(0, t < WALK + LOOK ? t / WALK : 1 - (t - WALK - LOOK) / WALK)), [a, b] = this.walk;
    if (k <= 0) return [];
    const back = t >= WALK + LOOK, h = Math.atan2(b[1] - a[1], b[0] - a[0]) + (back ? Math.PI : 0), far = Math.hypot(b[0] - a[0], b[1] - a[1]) * k;
    return [-1.1, 1.1].map((e) => ({ x: a[0] + (b[0] - a[0]) * k + e * 1.3, z: a[1] + (b[1] - a[1]) * k + (e > 0 ? 0.8 : 0), heading: h, walking: k < 1, far: far + e }));
  }
}

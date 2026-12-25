/**
 * Aircraft tugs. Each stand and hangar has its own. A tug holds the nose wheel in a cradle at its rear end and always
 * faces away from the aircraft: it backs up to the nose, then pushes the aircraft backwards or pulls it along.
 */
import { Z_LANE, Z_TWA, type Stand } from './layout';
import { Track, roundedPath, wrapAngle, type Corner } from './path';
import type { Plane } from './plane';
import { standHeading, standPoint } from './routes';

export class Tug {
  /** Position of the cradle, and direction of the front. */
  x: number; z: number; heading: number;
  state: 'home' | 'coming' | 'hooked' | 'leaving' = 'home';
  plane: Plane | null = null;
  private readonly home: { x: number; z: number; heading: number };
  private v = 0;
  private track: Track | null = null;
  private s = 0;

  constructor(readonly stand: Stand) {
    const heading = standHeading(stand), [x, z] = standPoint(stand), ahead = stand.way ? 8.5 : 22;
    this.home = { x: x + Math.cos(heading) * ahead, z: z + Math.sin(heading) * ahead, heading };
    this.x = this.home.x; this.z = this.home.z; this.heading = heading;
  }
  /** Asks the tug to come and hook on to an aircraft that stands on its line. */
  call(p: Plane) { if (this.plane !== p) { this.plane = p; if (this.state === 'home') this.state = 'coming'; } }
  /** Already hooked on, for aircraft that start out inside a hangar. */
  hold(p: Plane) { this.plane = p; this.state = 'hooked'; this.follow(p); }

  step(dt: number) {
    const p = this.plane;
    if (this.state === 'coming' && p) {
      // backwards in a straight line to the nose wheel
      const w = p.noseWheel, d = Math.hypot(w.x - this.x, w.z - this.z);
      this.v = Math.min(this.v + dt * 1.2, 4.5, Math.sqrt(1.4 * d) + 0.05);
      if (d < 0.06) { this.state = 'hooked'; this.v = 0; this.follow(p); } else { const k = Math.min(1, (this.v * dt) / d); this.x += (w.x - this.x) * k; this.z += (w.z - this.z) * k; this.heading += wrapAngle(p.heading - this.heading) * Math.min(1, dt); }
    } else if (this.state === 'hooked' && p) {
      this.follow(p);
      if (p.phase === 'start-up' && p.phaseTime > 2) this.leave();
    } else if (this.state === 'leaving' && this.track) {
      const left = this.track.length - this.s;
      this.v = Math.min(this.v + dt * 1.1, 8, this.track.speed(this.s), Math.sqrt(1.6 * left) + 0.05);
      this.s = Math.min(this.track.length, this.s + this.v * dt);
      this.x = this.track.px(this.s); this.z = this.track.pz(this.s);
      this.heading += wrapAngle(this.track.heading(this.s) - this.heading) * Math.min(1, dt * 4);
      if (left < 0.05) { this.track = null; this.v = 0; this.state = this.plane ? 'coming' : 'home'; }
    }
  }
  get hooked() { return this.state === 'hooked'; }

  private follow(p: Plane) { const w = p.noseWheel; this.x = w.x; this.z = w.z; this.heading = p.heading + p.steer; }
  /** Drives off to its place: along the taxi line, then up the stand line or the driveway. */
  private leave() {
    const z = this.stand.way ? Z_TWA : Z_LANE, dir = Math.sign(Math.cos(this.heading)) || 1;
    const way: Corner[] = this.stand.way ? this.stand.way.slice(0, -1).map((c, i) => (i ? c : [c[0], c[1], 20])) : [[this.stand.x, z, 16]];
    this.track = new Track(roundedPath([[this.x, this.z], [this.x + dir * 6, z], ...way, [this.home.x, this.home.z]], 1), () => 8, 1);
    if (this.plane) this.plane.hooked = false;
    this.s = 0; this.plane = null; this.state = 'leaving';
  }
}

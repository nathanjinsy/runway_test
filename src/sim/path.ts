/** Geometry helpers for routes: straight legs joined by smooth curves. Metres; X to the right, Z towards the viewer. */
export type P2 = readonly [x: number, z: number];
/** A corner point, optionally rounded with a turn radius. */
export type Corner = readonly [x: number, z: number, radius?: number];

const dist = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Distance from a corner to where its arc would touch the legs, before the legs' own length is considered. */
function wantedTangent(corners: readonly Corner[], i: number): number {
  const p = corners[i - 1], c = corners[i], n = corners[i + 1], r = c?.[2] ?? 0;
  if (!p || !c || !n || r <= 0) return 0;
  const ux = p[0] - c[0], uz = p[1] - c[1], vx = n[0] - c[0], vz = n[1] - c[1];
  const cos = (ux * vx + uz * vz) / (Math.hypot(ux, uz) * Math.hypot(vx, vz));
  return r / Math.tan(Math.acos(Math.min(1, Math.max(-1, cos))) / 2);
}

/** Turns corner points into a dense polyline. Each rounded corner becomes a circular arc tangent to both legs. */
export function roundedPath(corners: readonly Corner[], step = 3): P2[] {
  const out: P2[] = [];
  const push = (p: P2) => {
    const last = out[out.length - 1];
    if (!last || dist(last, p) > 0.05) out.push(p);
  };
  corners.forEach((c, i) => {
    const prev = corners[i - 1];
    const next = corners[i + 1];
    const r = c[2] ?? 0;
    if (!prev || !next || r <= 0) {
      push([c[0], c[1]]);
      return;
    }
    const inLen = dist(prev as unknown as P2, c as unknown as P2);
    const outLen = dist(c as unknown as P2, next as unknown as P2);
    const ux = (prev[0] - c[0]) / inLen;
    const uz = (prev[1] - c[1]) / inLen;
    const vx = (next[0] - c[0]) / outLen;
    const vz = (next[1] - c[1]) / outLen;
    const angle = Math.acos(Math.min(1, Math.max(-1, ux * vx + uz * vz)));
    if (angle > Math.PI - 1e-3) {
      push([c[0], c[1]]);
      return;
    }
    // two neighbouring curves that do not both fit share the leg between them in proportion
    const want = wantedTangent(corners, i);
    const share = (len: number, other: number) => (want + other <= len * 0.999 ? want : (len * 0.999 * want) / (want + other));
    const t = Math.min(share(inLen, wantedTangent(corners, i - 1)), share(outLen, wantedTangent(corners, i + 1)));
    const radius = t * Math.tan(angle / 2);
    const bx = ux + vx;
    const bz = uz + vz;
    const bl = Math.hypot(bx, bz);
    const cd = radius / Math.sin(angle / 2);
    const cx = c[0] + (bx / bl) * cd;
    const cz = c[1] + (bz / bl) * cd;
    const a0 = Math.atan2(c[1] + uz * t - cz, c[0] + ux * t - cx);
    const a1 = Math.atan2(c[1] + vz * t - cz, c[0] + vx * t - cx);
    let da = a1 - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const n = Math.max(4, Math.ceil((Math.abs(da) * radius) / step));
    for (let k = 0; k <= n; k++) {
      const a = a0 + (da * k) / n;
      push([cx + Math.cos(a) * radius, cz + Math.sin(a) * radius]);
    }
  });
  return out;
}

export function pathLength(p: readonly P2[]): number {
  let l = 0;
  for (let i = 1; i < p.length; i++) l += dist(p[i - 1]!, p[i]!);
  return l;
}

/** A route sampled every metre, so that position, direction and allowed speed can be looked up by distance travelled. */
export class Track {
  readonly x: Float64Array;
  readonly z: Float64Array;
  readonly length: number;
  /** Highest comfortable speed at each metre. */
  readonly limit: Float32Array;

  /** `cap(x, z, s)` is the speed limit of the place itself; curves and braking distance lower it further. */
  constructor(points: readonly P2[], cap: (x: number, z: number, s: number) => number, brake = 0.8, /** Sideways push allowed in curves. */ sideways = 0.75) {
    this.length = pathLength(points);
    const n = Math.floor(this.length) + 2;
    this.x = new Float64Array(n);
    this.z = new Float64Array(n);
    let i = 0, start = 0, leg = dist(points[0]!, points[1]!);
    for (let k = 0; k < n; k++) {
      while (k > start + leg && i < points.length - 2) { start += leg; i++; leg = dist(points[i]!, points[i + 1]!); }
      const t = (k - start) / leg, a = points[i]!, b = points[i + 1]!;
      this.x[k] = a[0] + (b[0] - a[0]) * t;
      this.z[k] = a[1] + (b[1] - a[1]) * t;
    }
    this.limit = new Float32Array(n);
    for (let k = n - 1; k >= 0; k--) {
      const curve = Math.abs(this.bend(k));
      const here = Math.min(cap(this.x[k]!, this.z[k]!, k), curve > 1e-4 ? Math.sqrt(sideways / curve) : 99);
      this.limit[k] = k === n - 1 ? here : Math.min(here, Math.sqrt(this.limit[k + 1]! ** 2 + 2 * brake));
    }
  }
  /** The first `n` metres of one track, and from there on another one, beginning at its metre `from`. Both have to meet there. */
  static join(a: Track, n: number, b: Track, from: number): Track {
    const put = <T extends Float64Array | Float32Array>(p: T, q: T): T => { const o = new (p.constructor as new (l: number) => T)(n + q.length - from); o.set(p.subarray(0, n)); o.set(q.subarray(from), n); return o; };
    return Object.assign(Object.create(Track.prototype) as Track, { x: put(a.x, b.x), z: put(a.z, b.z), limit: put(a.limit, b.limit), length: n + b.length - from });
  }
  private angle(k: number): number {
    const n = this.x.length, a = Math.max(0, Math.min(n - 2, k));
    return Math.atan2(this.z[a + 1]! - this.z[a]!, this.x[a + 1]! - this.x[a]!);
  }
  /** Curvature in 1/m around metre k; positive turns clockwise as seen from above. */
  bend(k: number): number {
    return wrapAngle(this.angle(k + 4) - this.angle(k - 4)) / 8;
  }
  px(s: number): number { return this.lerp(this.x, s); }
  pz(s: number): number { return this.lerp(this.z, s); }
  speed(s: number): number { return this.limit[Math.max(0, Math.min(this.limit.length - 1, Math.round(s)))]!; }
  /** Direction of travel, smoothed over a few metres. */
  heading(s: number): number { return Math.atan2(this.pz(s + 1.5) - this.pz(s - 1.5), this.px(s + 1.5) - this.px(s - 1.5)); }
  private lerp(a: Float64Array, s: number): number {
    const k = Math.max(0, Math.min(a.length - 2, Math.floor(s)));
    return a[k]! + (a[k + 1]! - a[k]!) * (s - k);
  }
}

export function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

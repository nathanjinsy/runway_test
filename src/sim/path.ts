/** Geometry helpers for routes: straight legs joined by smooth curves. Metres; X to the right, Z towards the viewer. */
export type P2 = readonly [x: number, z: number];
/** A corner point, optionally rounded with a turn radius. */
export type Corner = readonly [x: number, z: number, radius?: number];

const dist = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1]);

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
    // Distance from the corner to where the arc touches each leg, limited by the legs themselves.
    const limitIn = inLen * (corners[i - 2] && (prev[2] ?? 0) > 0 ? 0.5 : 0.999);
    const limitOut = outLen * (corners[i + 2] && (next[2] ?? 0) > 0 ? 0.5 : 0.999);
    const t = Math.min(r / Math.tan(angle / 2), limitIn, limitOut);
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

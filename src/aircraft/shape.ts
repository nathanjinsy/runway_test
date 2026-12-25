import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type V3 = [number, number, number];

/** Smooth curve through table points that never overshoots them. Works in sqrt(s), which rounds the nose correctly. */
export function profile(points: readonly (readonly [number, number])[]): (s: number) => number {
  const x = points.map((p) => Math.sqrt(p[0])), y = points.map((p) => p[1]);
  const n = x.length;
  const d = x.slice(1).map((v, i) => (y[i + 1]! - y[i]!) / (v - x[i]!));
  const m = x.map((_, i) => {
    if (i === 0) return d[0]!;
    if (i === n - 1) return d[n - 2]!;
    const a = d[i - 1]!, b = d[i]!;
    if (a * b <= 0) return 0;
    const h0 = x[i]! - x[i - 1]!, h1 = x[i + 1]! - x[i]!, w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
    return (w1 + w2) / (w1 / a + w2 / b);
  });
  return (s) => {
    const t = Math.sqrt(Math.max(0, s));
    if (t <= x[0]!) return y[0]!;
    if (t >= x[n - 1]!) return y[n - 1]!;
    let i = 0;
    while (t > x[i + 1]!) i++;
    const h = x[i + 1]! - x[i]!, u = (t - x[i]!) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * y[i]! + (u3 - 2 * u2 + u) * h * m[i]! + (-2 * u3 + 3 * u2) * y[i + 1]! + (u3 - u2) * h * m[i + 1]!;
  };
}

/** A surface from a function of (i, j) grid parameters. Normals come from the function itself, so they are smooth everywhere. */
export function surface(us: readonly number[], vs: readonly number[], f: (u: number, v: number) => V3, uv: (u: number, v: number) => [number, number], flip = false): THREE.BufferGeometry {
  const nu = us.length, nv = vs.length;
  const pos = new Float32Array(nu * nv * 3), nor = new Float32Array(nu * nv * 3), tex = new Float32Array(nu * nv * 2);
  const du = (us[nu - 1]! - us[0]!) * 1e-4, dv = (vs[nv - 1]! - vs[0]!) * 1e-4;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  const lo = Math.min(us[0]!, us[nu - 1]!), hi = Math.max(us[0]!, us[nu - 1]!);
  const cl = (x: number) => Math.min(hi, Math.max(lo, x));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const k = i * nv + j, u = us[i]!, v = vs[j]!;
    pos.set(f(u, v), k * 3);
    const un = Math.abs(u - lo) < 1e-9 ? u + Math.abs(du) * 0.02 : u;
    const p1 = f(cl(un + du), v), p0 = f(cl(un - du), v), q1 = f(un, v + dv), q0 = f(un, v - dv);
    a.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    b.set(q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]);
    a.cross(b).normalize();
    if (flip) a.negate();
    nor.set([a.x, a.y, a.z], k * 3);
    tex.set(uv(u, v), k * 2);
  }
  const idx: number[] = [];
  for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
    const k = i * nv + j;
    if (flip) idx.push(k, k + 1, k + nv, k + 1, k + nv + 1, k + nv);
    else idx.push(k, k + nv, k + 1, k + 1, k + nv, k + nv + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(tex, 2));
  g.setIndex(idx);
  return g;
}

export const range = (a: number, b: number, n: number): number[] => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
/** More points near both ends. */
export const cosine = (a: number, b: number, n: number): number[] => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * 0.5 * (1 - Math.cos((Math.PI * i) / n)));

/** Turned shape around the X axis. Points are [x, radius]; x points forward. */
export function lathe(points: readonly (readonly [number, number])[], seg: number, opts: { inside?: boolean; squash?: number; smooth?: number } = {}): THREE.BufferGeometry {
  let pts = points.map((p) => new THREE.Vector2(p[0], p[1]));
  if (opts.smooth) pts = new THREE.SplineCurve(pts).getPoints(opts.smooth);
  const n = pts.length - 1;
  const at = (t: number) => {
    const i = Math.min(n - 1, Math.max(0, Math.floor(t))), k = Math.min(1, Math.max(0, t - i));
    return [pts[i]!.x + (pts[i + 1]!.x - pts[i]!.x) * k, pts[i]!.y + (pts[i + 1]!.y - pts[i]!.y) * k] as const;
  };
  const q = opts.squash ?? 0;
  const f = (u: number, v: number): V3 => {
    const [x, r] = at(u);
    const c = Math.cos(v), s = Math.sin(v);
    return [x, c * r * (c < 0 ? 1 - q * c * c : 1), s * r];
  };
  const g = surface(range(0, n, n), range(-Math.PI, Math.PI, seg), f, (u, v) => [u / n, v / (2 * Math.PI) + 0.5], !!opts.inside);
  // normals follow the smoothed profile; profiles run from front to back
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const m = seg + 1, side = opts.inside ? -1 : 1;
  for (let i = 0; i <= n; i++) {
    const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(n, i + 1)]!;
    const dx = b.x - a.x, dr = b.y - a.y, l = (Math.hypot(dx, dr) || 1) * side;
    for (let j = 0; j < m; j++) {
      const v = -Math.PI + (2 * Math.PI * j) / seg;
      nor.setXYZ(i * m + j, dr / l, (-dx / l) * Math.cos(v), (-dx / l) * Math.sin(v));
    }
  }
  return g;
}

/** One station of a wing-like surface. `cant` 0 lies flat, 90° stands upright. */
export interface Section { le: V3; chord: number; thick: number; twist?: number; cant?: number }

/** Airfoil half thickness and mean line at a fraction of the chord. */
const halfThick = (x: number, t: number) => 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
const meanLine = (x: number, m: number) => m * (Math.sin(Math.PI * x ** 1.25) + 0.35 * Math.sin(2 * Math.PI * x) * -1);

/** A wing, tail or fin described by stations; builds the parts cut from it. Stations are for the +Z side (or upright). */
export class Foil {
  readonly n: number;
  constructor(readonly sections: Section[], readonly camber = 0, readonly uvOf: (x: number, span: number, upper: boolean) => [number, number] = (x, s) => [x, s]) { this.n = sections.length - 1; }

  at(t: number): Required<Section> {
    const i = Math.min(this.n - 1, Math.max(0, Math.floor(t))), k = t - i;
    const a = this.sections[i]!, b = this.sections[i + 1]!;
    const l = (p: number, q: number) => p + (q - p) * k;
    return {
      le: [l(a.le[0], b.le[0]), l(a.le[1], b.le[1]), l(a.le[2], b.le[2])],
      chord: l(a.chord, b.chord), thick: l(a.thick, b.thick), twist: l(a.twist ?? 0, b.twist ?? 0), cant: l(a.cant ?? 0, b.cant ?? 0),
    };
  }
  /** Station parameter where the leading edge reaches spanwise position z (or height y for a fin). */
  tAt(span: number, axis: 1 | 2 = 2): number {
    for (let i = 0; i < this.n; i++) {
      const a = this.sections[i]!.le[axis], b = this.sections[i + 1]!.le[axis];
      if (span >= Math.min(a, b) - 1e-6 && span <= Math.max(a, b) + 1e-6) return i + (span - a) / (b - a);
    }
    return span < this.sections[0]!.le[axis] ? 0 : this.n;
  }
  /** Point on the surface. side 1 = upper, -1 = lower; `off` pushes outwards. */
  point(t: number, x: number, side: number, off = 0): V3 {
    const s = this.at(t);
    const h = (meanLine(x, this.camber) + side * halfThick(x, s.thick)) * s.chord + off * side;
    const ct = Math.cos(s.twist), st = Math.sin(s.twist);
    const back = x * s.chord * ct + h * st, up = -x * s.chord * st + h * ct;
    return [s.le[0] - back, s.le[1] + up * Math.cos(s.cant), s.le[2] - up * Math.sin(s.cant)];
  }
  private skin(t0: number, t1: number, nt: number, xs: number[], side: number): THREE.BufferGeometry {
    // include every station so that kinks stay sharp
    const ts = [...new Set([...range(t0, t1, nt), ...this.sections.map((_, i) => i).filter((i) => i > t0 && i < t1)])].sort((a, b) => a - b);
    return surface(ts, xs, (t, x) => this.point(t, Math.min(1, Math.max(0, x)), side), (t, x) => { const p = this.point(t, Math.min(1, Math.max(0, x)), side); return this.uvOf(p[0], this.spanOf(t), side > 0); }, side > 0);
  }
  spanOf(t: number): number { const s = this.at(t); return s.cant > 1.3 ? s.le[1] : s.le[2]; }

  /** Closing face at a constant chord fraction, or at a constant station. */
  private face(pts: V3[], normal: V3, uv: [number, number]): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pts.flatMap(() => normal), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(pts.flatMap(() => uv), 2));
    const idx: number[] = [];
    const n = pts.length / 2;
    for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2, i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    g.setIndex(idx);
    return g;
  }
  cap(t: number, x0: number, x1: number, dir: V3): THREE.BufferGeometry {
    const pts: V3[] = [];
    for (const x of cosine(x0, x1, 14)) pts.push(this.point(t, x, 1), this.point(t, x, -1));
    const p = this.point(t, 0.5, 1);
    return this.face(pts, dir, this.uvOf(p[0], this.spanOf(t), true));
  }
  /** Fixed part from the leading edge back to xEnd. */
  fixed(t0: number, t1: number, xEnd: number, nt = 8, nx = 22, capStart = false, capEnd = false): THREE.BufferGeometry {
    // the same points along the chord whatever xEnd is, so that neighbouring pieces meet without gaps
    const xs = [...range(0, 1, nx).map((k) => k * k * (3 - 2 * k) * 0.35 + k * k * 0.65).filter((x) => x < xEnd - 0.012), xEnd];
    const parts = [this.skin(t0, t1, nt, xs, 1), this.skin(t0, t1, nt, xs, -1)];
    if (xEnd < 1) {
      const pts: V3[] = [];
      for (const t of range(t0, t1, nt)) pts.push(this.point(t, xEnd, 1), this.point(t, xEnd, -1));
      const p = this.point(t0, xEnd, 1);
      parts.push(this.face(pts, [-1, 0, 0], this.uvOf(p[0], this.spanOf(t0), false)));
    }
    const s = this.at(t0), e = this.at(t1);
    if (capStart) parts.push(this.cap(t0, 0, xEnd, [0, -Math.sin(s.cant), -Math.cos(s.cant)]));
    if (capEnd) parts.push(this.cap(t1, 0, xEnd, [0, Math.sin(e.cant), Math.cos(e.cant)]));
    return mergeGeometries(parts)!;
  }
  /** Moving part from x0 to the trailing edge, with a rounded nose. Geometry is relative to its hinge line. */
  control(t0: number, t1: number, x0: number, nt = 6): { geometry: THREE.BufferGeometry; origin: THREE.Vector3; axis: THREE.Vector3 } {
    const gap = 0.004;
    const a = t0 + (t1 - t0) * 0.004, b = t1 - (t1 - t0) * 0.004;
    const xs = [...range(x0 + gap, 1, 10)];
    const parts = [this.skin(a, b, nt, xs, 1), this.skin(a, b, nt, xs, -1)];
    const nose = (t: number, v: number): V3 => {
      const u = this.point(t, x0 + gap, 1), l = this.point(t, x0 + gap, -1);
      const c: V3 = [(u[0] + l[0]) / 2, (u[1] + l[1]) / 2, (u[2] + l[2]) / 2];
      const r = Math.hypot(u[1] - l[1], u[2] - l[2]) / 2;
      const k = Math.sin(v), e = Math.cos(v);
      return [c[0] + e * r * 0.8 + ((u[0] - l[0]) / 2) * k, c[1] + ((u[1] - l[1]) / 2) * k, c[2] + ((u[2] - l[2]) / 2) * k];
    };
    parts.push(surface(range(a, b, nt), range(-Math.PI / 2, Math.PI / 2, 8), nose, (t) => this.uvOf(this.point(t, x0, 1)[0], this.spanOf(t), true), true));
    const s = this.at(a), e = this.at(b);
    parts.push(this.cap(a, x0 + gap, 1, [0, -Math.sin(s.cant), -Math.cos(s.cant)]), this.cap(b, x0 + gap, 1, [0, Math.sin(e.cant), Math.cos(e.cant)]));
    const h0 = new THREE.Vector3(...this.point(a, x0 + 0.03, -1)), h1 = new THREE.Vector3(...this.point(b, x0 + 0.03, -1));
    const g = mergeGeometries(parts)!;
    g.translate(-h0.x, -h0.y, -h0.z);
    return { geometry: g, origin: h0, axis: h1.sub(h0).normalize() };
  }

  /** A thin plate lying on the upper surface between two chord fractions; it hinges at its front edge. */
  plate(t0: number, t1: number, x0: number, x1: number, nt = 3, thick = 0.022): THREE.BufferGeometry {
    const ts = range(t0, t1, nt), xs = range(x0, x1, 3), uv = (t: number, x: number) => this.uvOf(this.point(t, x, 1)[0], this.spanOf(t), true);
    const parts = [surface(ts, xs, (t, x) => this.point(t, x, 1, 0.005), uv, true), surface(ts, xs, (t, x) => this.point(t, x, 1, 0.005 - thick), uv)];
    const edge = (at: (k: number) => [number, number], n: number, normal: V3) => {
      const pts: V3[] = [];
      for (let i = 0; i <= n; i++) { const [t, x] = at(i / n); pts.push(this.point(t, x, 1, 0.005), this.point(t, x, 1, 0.005 - thick)); }
      parts.push(this.face(pts, normal, uv(t0, x1)));
    };
    edge((k) => [t0 + (t1 - t0) * k, x1], nt, [-1, 0, 0]); edge((k) => [t0, x0 + (x1 - x0) * k], 2, [0, 0, -1]); edge((k) => [t1, x0 + (x1 - x0) * k], 2, [0, 0, 1]);
    return mergeGeometries(parts)!;
  }
  /** A shell over the leading edge, reaching back to `up` on the upper side and `down` on the lower side. */
  slat(t0: number, t1: number, up: number, down: number, nt = 4, nx = 12): THREE.BufferGeometry {
    const at = (t: number, u: number, off: number) => this.point(t, u > 0 ? up * u * u : down * u * u, u > 0 ? 1 : -1, off);
    const uv = (t: number, u: number) => this.uvOf(at(t, u, 0)[0], this.spanOf(t), u > 0);
    const ts = range(t0, t1, nt), us = range(-1, 1, nx), outer = surface(ts, us, (t, u) => at(t, u, 0.008), uv, true), pts: V3[] = [];
    for (const t of ts) pts.push(at(t, 1, 0.008), at(t, -1, 0.008));
    return mergeGeometries([outer, this.face(pts, [-1, 0, 0], uv(t0, 0))])!;
  }
  /** Hinge line through two points of the surface. */
  line(t0: number, t1: number, x: number, side: number): { origin: THREE.Vector3; axis: THREE.Vector3 } {
    const a = new THREE.Vector3(...this.point(t0, x, side)), b = new THREE.Vector3(...this.point(t1, x, side));
    return { origin: a, axis: b.sub(a).normalize() };
  }
}

/** Mirrors a geometry to the other side of the aircraft. */
export function mirrorZ(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const m = g.clone();
  const p = m.attributes.position as THREE.BufferAttribute, n = m.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { p.setZ(i, -p.getZ(i)); n.setZ(i, -n.getZ(i)); }
  const idx = m.index!;
  for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i); idx.setX(i, idx.getX(i + 1)); idx.setX(i + 1, a); }
  return m;
}

/** Round bar between two points. */
export function rod(a: V3, b: V3, r0: number, r1 = r0, seg = 12): THREE.BufferGeometry {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  const g = new THREE.CylinderGeometry(r1, r0, d.length(), seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g;
}
export const block = (x: number, y: number, z: number, sx: number, sy: number, sz: number): THREE.BufferGeometry => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);

/** Joins every piece of a fixed object that shares a material, to keep the number of draw calls low. */
export function mergeStatic(group: THREE.Object3D): THREE.Group {
  group.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; cast: boolean }>();
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.Material, e = byMat.get(m) ?? byMat.set(m, { geos: [], cast: false }).get(m)!;
    e.geos.push((o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld));
    e.cast ||= o.castShadow;
  });
  const out = new THREE.Group();
  for (const [m, { geos, cast }] of byMat) {
    const mesh = new THREE.Mesh(merge(geos), m);
    mesh.castShadow = cast; mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}

export function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(list.map((g) => {
    const c = g.index ? g : g.clone();
    for (const k of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(k)) c.deleteAttribute(k);
    if (!c.index) c.setIndex([...Array(c.attributes.position!.count).keys()]);
    return c;
  }))!;
}

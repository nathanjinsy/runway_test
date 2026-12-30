import * as THREE from 'three';
import { Foil, block, lathe, merge, mirrorZ, range, rod, surface, type Section, type V3 } from './shape';
import { paintFlat, type FlatMaps, type Livery } from './livery';
import { TYPES, bodyPointOf, bulgeOf, smooth, type AirlinerDef, type Opening, type TypeId } from './types';

/**
 * The shapes of the aircraft and the painting of wings and tails: pure calculation, which helpers do beside the page (build.worker.ts).
 * Materials are only names here; airliner.ts puts the real ones in.
 */
const rad = THREE.MathUtils.degToRad;

/** Full detail, seen from some hundred metres, and a small shape in the distance. */
export type Detail = 0 | 1 | 2;
export const COMMON = ['chrome', 'hot', 'cowl', 'liner', 'fairing', 'dark', 'blade', 'rubber', 'gearPaint', 'hub', 'glass'] as const, COAT = ['skin', 'fin', 'nacelle', 'tip', 'blade2', 'ridge'] as const, GREY = ['wing', 'tail'] as const;
export type MaterialName = (typeof COMMON)[number] | (typeof COAT)[number] | (typeof GREY)[number];
const NAMED = Object.fromEntries([...COMMON, ...COAT, ...GREY].map((n) => { const m = new THREE.Material(); m.name = n; m.transparent = n === 'glass'; return [n, m]; })) as Record<MaterialName, THREE.Material>;

/** All shapes of one type: one tree of parts for each level of detail. */
export interface Shapes { levels: THREE.Group[]; lamps: THREE.BufferGeometry; hinges: Record<string, { axis: THREE.Vector3; home: THREE.Vector3 }>; triangles: number[] }
export function buildShapes(type: TypeId, split: boolean): Shapes {
  const d = TYPES[type], hinges: Shapes['hinges'] = {}, levels = ([0, 1, 2] as const).map((q) => buildLevel(d, split, q, q === 0 ? hinges : {}));
  const count = (o: THREE.Object3D) => { let t = 0; o.traverse((c) => { if (c instanceof THREE.Mesh) t += (c.geometry as THREE.BufferGeometry).index!.count / 3; }); return t; };
  return { levels, lamps: lampPoints(d), hinges, triangles: levels.map(count) };
}

// ---------------------------------------------------------------- the way from the helper to the page

interface PackedShape { attributes: [name: string, data: Float32Array<ArrayBuffer>, size: number][]; index: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer> | null; sphere: [number, number, number, number] | null }
interface PackedPart { name: string; at: number[]; turn: number[]; scale: number[]; parts: PackedPart[]; mesh?: { shape: number; material: MaterialName; shadow: boolean; receive: boolean; order: number } }
export interface PackedShapes { levels: PackedPart[]; shapes: PackedShape[]; lamps: number; hinges: Record<string, { axis: number[]; home: number[] }>; triangles: number[] }

/** Turns the shapes into plain lists, which can be handed over without copying them. */
export function pack(s: Shapes): { packed: PackedShapes; give: ArrayBuffer[] } {
  const shapes: PackedShape[] = [], known = new Map<THREE.BufferGeometry, number>(), give = new Set<ArrayBuffer>();
  const shape = (g: THREE.BufferGeometry) => {
    const before = known.get(g); if (before !== undefined) return before;
    g.computeBoundingSphere();
    // helpers may hand over a buffer only once and only as a whole
    const own = <T extends Float32Array | Uint16Array | Uint32Array>(a: T): T => { const b = (a.byteLength === a.buffer.byteLength && !give.has(a.buffer as ArrayBuffer) ? a : a.slice()) as T; give.add(b.buffer as ArrayBuffer); return b; };
    const { center: c, radius } = g.boundingSphere!, n = shapes.length;
    shapes.push({ attributes: Object.entries(g.attributes).map(([name, a]) => [name, own(a.array as Float32Array<ArrayBuffer>), a.itemSize]), index: g.index && own(g.index.array as Uint16Array<ArrayBuffer>), sphere: [c.x, c.y, c.z, radius] });
    known.set(g, n); return n;
  };
  const part = (o: THREE.Object3D): PackedPart => ({
    name: o.name, at: o.position.toArray(), turn: o.quaternion.toArray(), scale: o.scale.toArray(), parts: o.children.map(part),
    ...(o instanceof THREE.Mesh ? { mesh: { shape: shape(o.geometry), material: (o.material as THREE.Material).name as MaterialName, shadow: o.castShadow, receive: o.receiveShadow, order: o.renderOrder } } : {}),
  });
  const packed: PackedShapes = { levels: s.levels.map(part), shapes, lamps: shape(s.lamps), hinges: Object.fromEntries(Object.entries(s.hinges).map(([k, h]) => [k, { axis: h.axis.toArray(), home: h.home.toArray() }])), triangles: s.triangles };
  return { packed, give: [...give] };
}
/** Puts them together again on the page, now with real materials. */
export function unpack(p: PackedShapes, material: (name: MaterialName) => THREE.Material): Shapes {
  const shapes = p.shapes.map((s) => {
    const g = new THREE.BufferGeometry();
    for (const [name, data, size] of s.attributes) g.setAttribute(name, new THREE.BufferAttribute(data, size));
    if (s.index) g.setIndex(new THREE.BufferAttribute(s.index, 1));
    if (s.sphere) g.boundingSphere = new THREE.Sphere(new THREE.Vector3(s.sphere[0], s.sphere[1], s.sphere[2]), s.sphere[3]);
    return g;
  });
  const part = (q: PackedPart): THREE.Object3D => {
    const o = q.mesh ? new THREE.Mesh(shapes[q.mesh.shape], material(q.mesh.material)) : new THREE.Group();
    if (q.mesh) { o.castShadow = q.mesh.shadow; o.receiveShadow = q.mesh.receive; o.renderOrder = q.mesh.order; }
    o.name = q.name; o.position.fromArray(q.at); o.quaternion.fromArray(q.turn); o.scale.fromArray(q.scale);
    if (q.parts.length) o.add(...q.parts.map(part));
    return o;
  };
  return { levels: p.levels.map((l) => part(l) as THREE.Group), lamps: shapes[p.lamps]!, hinges: Object.fromEntries(Object.entries(p.hinges).map(([k, h]) => [k, { axis: new THREE.Vector3().fromArray(h.axis), home: new THREE.Vector3().fromArray(h.home) }])), triangles: p.triangles };
}

// ---------------------------------------------------------------- wings, from measurements

const foils = new Map<TypeId, { wing: Foil; tailplane: Foil; fin: Foil }>();
export function foilsOf(d: AirlinerDef) {
  const known = foils.get(d.id);
  if (known) return known;
  const w = d.wing, [wx, ww, wh] = d.maps.wing, [tx, tw, th] = d.maps.tail;
  const [from, bend, tilt] = w.curve, tilted = (z: number) => rad(w.dihedral + tilt * Math.max(0, z - from));
  const sections: Section[] = w.stations.map(([z, chord, thick, twist], i) => ({
    le: [d.main - (w.lead + (z - w.root) * Math.tan(rad(w.sweep))), w.y + (z - w.root) * Math.tan(rad(w.dihedral)) + bend * Math.max(0, z - from) ** 2, z],
    chord, thick, twist: rad(twist), cant: i ? tilted(z) : rad(w.dihedral),
  }));
  // the tips bend smoothly upwards
  const last = sections[sections.length - 1]!;
  let [x, y, z] = last.le;
  for (let i = 1; i <= w.tip.steps; i++) {
    const k = i / w.tip.steps, cant = last.cant! + (rad(w.tip.cant) - last.cant!) * smooth(0, w.tip.bend ?? 0.55, k), l = w.tip.step;
    y += Math.sin(cant) * l; z += Math.cos(cant) * l; x -= l * (w.tip.sweep[0] + w.tip.sweep[1] * k) * 1.28;
    sections.push({ le: [x, y, z], chord: last.chord * (1 - w.tip.taper * k ** 1.15), thick: last.thick - 0.008 - 0.02 * k, twist: last.twist! * (1 - k), cant });
  }
  const made = {
    wing: new Foil(sections, 0.016, (px, span, upper) => [(px - wx) / ww, (upper ? 0.5 : 0) + (Math.min(span, wh - 0.1) / wh) * 0.5]),
    tailplane: new Foil(d.tailplane.map(([s, h, tz, chord, thick]) => ({ le: [d.main - s, d.yc + h, tz], chord, thick, cant: 0.105 })), -0.006, (px, span) => [(px - tx) / tw, span / th]),
    fin: new Foil(d.fin.map(([s, h, chord, thick]) => ({ le: [d.main - s, d.yc + h, 0], chord, thick, cant: Math.PI / 2 })), 0,
      // each side of the fin has its own half of the texture, so that lettering reads correctly from both
      (px, py, left) => [(px - tx) / tw, (left ? 0.5 : 0) + 0.5 * Math.min(0.995, Math.max(0.005, (py - d.yc - d.maps.finBase) / th))]),
  };
  foils.set(d.id, made);
  return made;
}

// ---------------------------------------------------------------- paint

/** Wing and tailplane look the same in every livery. */
export function paintGrey(d: AirlinerDef): { wing: FlatMaps; tail: FlatMaps } {
  const { wing, tailplane } = foilsOf(d), w = d.wing, [wx, ww, wh] = d.maps.wing, [tx, tw, th] = d.maps.tail;
  const tipZ = w.stations[w.stations.length - 1]![0], root = w.root;
  const wingMaps = paintFlat(2048, ww, wh * 2, (g, o) => {
    const each = (fn: (c: OffscreenCanvasRenderingContext2D, ink: boolean) => void) => { fn(g, true); fn(o, false); };
    g.fillStyle = '#c4c8cc'; g.fillRect(0, 0, 99, 99); o.fillStyle = 'rgb(0,96,0)'; o.fillRect(0, 0, 99, 99);
    for (const upper of [true, false]) {
      const base = upper ? 0 : wh; // canvas top is texture v = 1, which holds the upper surface
      const P = (z: number, x: number): [number, number] => { const p = wing.point(wing.tAt(Math.min(z, tipZ)), x, upper ? 1 : -1); return [p[0] - wx, base + wh - z]; };
      const poly = (c: OffscreenCanvasRenderingContext2D, pts: [number, number][], close = true) => { c.beginPath(); pts.forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q))); if (close) c.closePath(); };
      if (!upper) { g.fillStyle = '#b4b8bd'; g.fillRect(0, base, 99, wh); }
      // bare metal leading edge
      const zs = range(root, tipZ, 30);
      each((c, ink) => { poly(c, [...zs.map((z) => P(z, 0)), ...zs.slice().reverse().map((z) => P(z, upper ? 0.115 : 0.05))]); c.fillStyle = ink ? '#d3d5d7' : 'rgb(0,74,215)'; c.fill(); });
      g.lineWidth = 0.022; g.strokeStyle = 'rgba(55,60,66,0.55)';
      for (const x of upper ? [0.15, 0.62] : [0.15, 0.58]) { poly(g, zs.map((z) => P(z, x)), false); g.stroke(); }
      for (let z = root + 1.1; z < tipZ; z += 1.65) { poly(g, [P(z, 0), P(z, 0.99)], false); g.lineWidth = 0.014; g.stroke(); }
      if (upper) {
        g.lineWidth = 0.03; g.strokeStyle = 'rgba(45,50,56,0.75)';
        for (const [a, b] of w.spoilers) { poly(g, [P(a, 0.60), P(b, 0.60), P(b, 0.735), P(a, 0.735)]); g.stroke(); }
        g.strokeStyle = 'rgba(30,32,36,0.6)'; g.lineWidth = 0.05; poly(g, zs.filter((z) => z < tipZ * 0.82).map((z) => P(z, 0.55)), false); g.stroke();
      } else {
        g.fillStyle = 'rgba(70,74,80,0.45)';
        for (let z = tipZ * 0.45; z < tipZ * 0.9; z += 1) { const q = P(z, 0.36); g.beginPath(); g.ellipse(q[0], q[1], 0.23, 0.13, 0, 0, 7); g.fill(); }
      }
      // streaks blown back by the airflow
      let s = 991; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      for (let i = 0; i < 240; i++) { const z = root + rnd() * (tipZ - root), q = P(z, 0.15 + rnd() * 0.75); g.fillStyle = `rgba(66,60,52,${0.02 + rnd() * 0.05})`; g.fillRect(q[0] - rnd() * 1.6, q[1], rnd() * 1.8, 0.02 + rnd() * 0.06); }
    }
  });
  const end = d.tailplane[2]![2];
  const tailMaps = paintFlat(1024, tw, th, (g, o) => {
    g.fillStyle = '#eceef0'; g.fillRect(0, 0, 99, 99); o.fillStyle = 'rgb(0,84,0)'; o.fillRect(0, 0, 99, 99);
    const P = (z: number, x: number): [number, number] => { const p = tailplane.point(tailplane.tAt(z), x, 1); return [p[0] - tx, th - z]; };
    for (const [c, f] of [[g, '#cfd1d4'], [o, 'rgb(0,76,210)']] as const) { c.beginPath(); c.moveTo(...P(0.8, 0)); c.lineTo(...P(end, 0)); c.lineTo(...P(end, 0.08)); c.lineTo(...P(0.8, 0.05)); c.fillStyle = f; c.fill(); }
    g.strokeStyle = 'rgba(55,60,66,0.5)'; g.lineWidth = 0.02;
    for (const z of [0.32, 0.55, 0.78]) { g.beginPath(); g.moveTo(...P(z * end, 0)); g.lineTo(...P(z * end, 0.7)); g.stroke(); }
  });
  return { wing: wingMaps, tail: tailMaps };
}

export function paintFin(d: AirlinerDef, livery: Livery): FlatMaps {
  const { fin } = foilsOf(d), [tx, tw, th] = d.maps.tail, base = d.maps.finBase;
  const root = d.fin[1]![1], tip = d.fin[d.fin.length - 1]![1] + 0.05;
  /** A place on the fin in texture metres: from front edge to rear edge, and from root to tip. */
  const P = (u: number, v: number): [number, number] => { const y = root + (tip - root) * v, s = fin.at(fin.tAt(Math.min(d.yc + y, d.yc + d.fin[d.fin.length - 1]![1]), 1)); return [s.le[0] - u * s.chord - tx, th - (y - base)]; };
  return paintFlat(1536, tw, th * 2, (g, o) => {
    for (const left of [true, false]) {
      g.save(); g.translate(0, left ? 0 : th); g.beginPath(); g.rect(0, 0, tw, th); g.clip();
      const trace = (pts: readonly (readonly [number, number])[]) => { g.beginPath(); pts.forEach((p, i) => { const n = pts[(i + 1) % pts.length]!; for (let q = 0; q < 6; q++) { const c = P(p[0] + ((n[0] - p[0]) * q) / 6, p[1] + ((n[1] - p[1]) * q) / 6); if (i || q) g.lineTo(...c); else g.moveTo(...c); } }); g.closePath(); };
      livery.fin({
        g,
        fill(c) { g.fillStyle = c; g.fillRect(0, 0, tw, th); },
        area(c, corners) { trace(corners); g.fillStyle = c; g.fill(); },
        shape(c, pts) { g.beginPath(); pts.forEach(([s, y], i) => { const x = d.main - s - tx, q = th - (y - base); if (i) g.lineTo(x, q); else g.moveTo(x, q); }); g.closePath(); g.fillStyle = c; g.fill(); },
        along: (s) => d.main - s - tx,
        local(u, v, draw) { const c = P(u, v); g.save(); trace([[-0.02, -0.3], [1.02, -0.3], [1.02, 1.05], [-0.02, 1.05]]); g.clip(); g.translate(...c); if (left) g.scale(-1, 1); draw(g); g.restore(); },
      });
      // bare metal front edge and panel lines
      trace([[-0.03, 0.12], [0.045, 0.12], [0.06, 0.98], [-0.03, 0.98]]); g.fillStyle = '#d2d4d6'; g.fill();
      g.strokeStyle = 'rgba(30,30,34,0.35)'; g.lineWidth = 0.018;
      for (const v of [0.2, 0.42, 0.64, 0.86]) { g.beginPath(); g.moveTo(...P(0.05, v)); g.lineTo(...P(0.69, v)); g.stroke(); }
      g.restore();
    }
    o.fillStyle = 'rgb(0,72,0)'; o.fillRect(0, 0, 99, 99);
  });
}

// ---------------------------------------------------------------- the end of the tail

/** Stations from `from` to the end, evenly spaced along the skin, because the 737 closes in a steep curve there. */
function roundEnd(d: AirlinerDef, from: number, count: number): number[] {
  const { top, bottom, length } = d.body, fine = range(from, length, 400), way = [0];
  for (let i = 1; i < fine.length; i++) { const a = fine[i - 1]!, b = fine[i]!; way.push(way[i - 1]! + Math.hypot(b - a, Math.max(Math.abs(top(b) - top(a)), Math.abs(bottom(b) - bottom(a))))); }
  let i = 0;
  return range(0, way[400]!, count).map((w, k) => { if (k === count) return length; while (way[i + 1]! < w) i++; return fine[i]! + (fine[i + 1]! - fine[i]!) * (w - way[i]!) / (way[i + 1]! - way[i]!); });
}
/** Leaves out all triangles that reach into an opening. */
function without(g: THREE.BufferGeometry, inside: (x: number, y: number, z: number) => boolean): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute, open = Array.from({ length: p.count }, (_, i) => inside(p.getX(i), p.getY(i), p.getZ(i))), old = g.index!, keep: number[] = [];
  for (let i = 0; i < old.count; i += 3) { const t = [old.getX(i), old.getX(i + 1), old.getX(i + 2)]; if (!t.some((q) => open[q])) keep.push(...t); }
  g.setIndex(keep); return g;
}
/** Exhaust of the small engine in the tail. On the 737 it is an opening in the skin, flush with it; the 777 has a notch in the left side of its upright tail end; the others end in an open pipe. */
function tailEnd(d: AirlinerDef, full: boolean): { metal: THREE.BufferGeometry; dark: THREE.BufferGeometry; lamp?: THREE.BufferGeometry; cut?: (x: number, y: number, z: number) => boolean } {
  const { top, bottom, mid, half, length: LEN } = d.body, seg = full ? 40 : 16, turn = range(-Math.PI, Math.PI, seg), flat = (u: number, v: number): [number, number] => [u, v];
  if (d.tail.pipe) {
    const { r, out } = d.tail.pipe, x = d.main - LEN, y = d.yc + (top(LEN) + bottom(LEN)) / 2, up = (top(LEN) - bottom(LEN)) / 2, wide = half(LEN);
    // from the edge of the skin over a rounded lip into the pipe
    const lip = [[0, 1], [out * 0.5, 0.75], [out, 0.55], [out + 0.012, 0.28], [out, 0]] as const, at = (i: number) => lip[Math.round(i)]!;
    const metal = surface(range(0, 4, 4), turn, (u, v) => { const i = Math.min(3, Math.floor(u)), a = at(i), b = at(i + 1), q = u - i, back = a[0] + (b[0] - a[0]) * q, k = a[1] + (b[1] - a[1]) * q; return [x - back, y + Math.cos(v) * (r + (up - r) * k), Math.sin(v) * (r + (wide - r) * k)]; }, flat);
    const wall = surface([0, 1], turn, (u, v) => [x - out + u * 0.7, y + Math.cos(v) * r * (1 - 0.08 * u), Math.sin(v) * r * (1 - 0.08 * u)], flat, true), back = new THREE.CircleGeometry(r, seg).rotateY(-Math.PI / 2).translate(x - out + 0.68, y, 0);
    return { metal, dark: merge([wall, back]) };
  }
  if (d.tail.notch) return tailNotch(d, d.tail.notch, full);
  const f = d.tail.face!;
  /** Whether a point lies inside the body. */
  const within = (x: number, y: number, z: number) => { const s = d.main - x; if (s > LEN) return false; const m = mid(s), h = y - d.yc - m, ry = h > 0 ? top(s) - m : m - bottom(s); return (h / ry) ** 2 + (z / half(s)) ** 2 < 1; };
  /** An opening as a flat outline that is laid onto the curved skin. */
  const lay = (o: Opening) => {
    let a = LEN - 1.5, b = LEN; for (let i = 0; i < 40; i++) { const c = (a + b) / 2; if (bottom(c) < o.y) a = c; else b = c; }
    const dy = bottom(a + 0.03) - bottom(a - 0.03), l = Math.hypot(0.06, dy), T: V3 = [-0.06 / l, dy / l, 0], N: V3 = [-dy / l, -0.06 / l, 0], c: V3 = [d.main - a, d.yc + o.y, 0];
    /** `grow` widens the outline by so many metres; `off` lifts it off the skin, and negative values go in. */
    const point = (k: number, v: number, grow: number, off: number): V3 => {
      const along = Math.cos(v) * (o.l / 2 + grow) * k, side = Math.sin(v) * (o.w / 2 * (1 - o.taper * Math.cos(v)) + grow) * k, px = c[0] + T[0] * along, py = c[1] + T[1] * along;
      let out = 0.35, into = -0.6; for (let i = 0; i < 34; i++) { const q = (out + into) / 2; if (within(px + N[0] * q, py + N[1] * q, side)) into = q; else out = q; }
      return [px + N[0] * (into + off), py + N[1] * (into + off), side];
    };
    const covers = (x: number, y: number, z: number) => { const u = ((x - c[0]) * T[0] + (y - c[1]) * T[1]) / (o.l / 2), w = z / (o.w / 2 * (1 - o.taper * Math.max(-1, Math.min(1, u)))); return (x - c[0]) * N[0] + (y - c[1]) * N[1] > -0.25 && u * u + w * w < 1; };
    return { point, covers };
  };
  const exhaust = lay(f.exhaust), plate = lay(f.plate), inlet = lay(f.inlet), LIFT = 0.004;
  /** A band on the skin between two outlines. */
  const band = (inner: (v: number) => V3, outer: (v: number) => V3, steps: number, onto?: (u: number, v: number) => V3) => surface(range(0, 1, steps), turn, onto ?? ((u, v) => { const p = inner(v), q = outer(v); return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u]; }), flat, true);
  const steel = [
    // the plate follows the skin from the edge of the exhaust to its own edge; both outlines are measured in the frame of the plate
    band((v) => exhaust.point(1, v, 0, LIFT), (v) => plate.point(1, v, 0, LIFT), 6, (u, v) => { const p = exhaust.point(1, v, 0, LIFT), q = plate.point(1, v, 0, LIFT), m: V3 = [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u]; return onSkin(m); }),
    band((v) => inlet.point(1, v, 0, LIFT), (v) => inlet.point(1, v, f.inlet.rim, LIFT), 2),
  ];
  /** Moves a point between two outlines onto the skin, along the ring of the body it belongs to. */
  function onSkin(p: V3): V3 {
    const s = Math.min(LEN, d.main - p[0]), m = mid(s), h = p[1] - d.yc - m, ry = h > 0 ? top(s) - m : m - bottom(s), r = Math.hypot(h / ry, p[2] / half(s)) || 1, off = 1 + LIFT / Math.max(0.05, Math.hypot(h, p[2]));
    return [p[0], d.yc + m + (h / r) * off, (p[2] / r) * off];
  }
  // the inside: straight in, a little narrower, and black at the end
  const hole = (o: ReturnType<typeof lay>, deep: number) => {
    const inner = (v: number): V3 => { const p = o.point(0.9, v, 0, 0); return [p[0] + deep, p[1] + deep * 0.12, p[2]]; };
    return full ? merge([surface([0, 1], turn, (u, v) => { const p = o.point(1, v, 0, LIFT), q = inner(v); return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u]; }, flat, true),
      surface([0.02, 1], turn, (u, v) => { const q = inner(v), m = inner(0), w = inner(Math.PI), c: V3 = [(m[0] + w[0]) / 2, (m[1] + w[1]) / 2, 0]; return [c[0] + (q[0] - c[0]) * u, c[1] + (q[1] - c[1]) * u, q[2] * u]; }, flat, true)])
      : surface([0.02, 0.5, 1], turn, (u, v) => o.point(u, v, 0, LIFT * 3), flat, true);
  };
  const lamp = lathe([[0.05, 0.075], [-0.02, 0.07], [-0.06, 0.045], [-0.075, 0.001]], full ? 20 : 8, { smooth: 8 }).translate(d.main - LEN, d.yc + mid(LEN), 0);
  return { metal: merge(steel), dark: merge([hole(exhaust, 0.45), hole(inlet, 0.25)]), lamp, ...(full ? { cut: (x: number, y: number, z: number) => exhaust.covers(x, y, z) || inlet.covers(x, y, z) } : {}) };
}

/** The tail end of the 777: an upright edge, and a rounded notch in its left side. The exhaust blows backwards through it, along the inside of the right skin. */
function tailNotch(d: AirlinerDef, { s: s0, y: yn, h }: { s: number; y: number; h: number }, full: boolean): ReturnType<typeof tailEnd> {
  const { top, bottom, mid, half, length: LEN } = d.body, flat = (u: number, v: number): [number, number] => [u, v], long = LEN - s0;
  /** Sideways distance of the skin from the middle, `y` above the centre line. */
  const skin = (s: number, y: number) => { const m = mid(s), r = (y - m) / (y > m ? top(s) - m : m - bottom(s)); return half(s) * Math.sqrt(Math.max(0, 1 - r * r)); };
  /** Half the height of the notch, `grow` metres outside its edge. */
  const high = (s: number, grow = 0) => { const q = Math.min(1, Math.max(0, (LEN - s) / (long + grow))); return (h + grow) * Math.sqrt(1 - q * q); };
  /** The edge of the notch: 0 at the upper end, 1 round the front, 2 at the lower end. */
  const edge = (t: number, grow = 0): [number, number] => { const a = (t - 1) * Math.PI / 2; return [LEN - Math.cos(a) * (long + grow), yn - Math.sin(a) * (h + grow)]; };
  const at = (s: number, y: number, z: number): V3 => [d.main - s, d.yc + y, z], left = (s: number, y: number, off: number) => at(s, y, -skin(s, y) - off);
  const cap = surface([-1, 0, 1], range(0, Math.PI, full ? 24 : 8), (u, a) => { const c = Math.cos(a), m = mid(LEN); return at(LEN + 0.002, m + c * (c > 0 ? top(LEN) - m : m - bottom(LEN)), u * half(LEN) * Math.sin(a)); }, flat);
  // from further away a dark patch on the skin is enough
  if (!full) return { metal: cap, dark: surface(range(0, 1, 6), [-1, -0.5, 0, 0.5, 1], (u, v) => { const s = s0 + long * u; return left(s, yn + v * high(s), 0.012); }, flat, true) };
  const inside = 0.025, ts = range(0, 2, 44);
  const rim = surface([0, 0.5, 1], ts, (u, t) => { const [s, y] = edge(t, 0.065 * u); return left(Math.min(LEN, s), y, 0.005); }, flat);
  const wall = surface([0, 0.5, 1], ts, (u, t) => { const [s, y] = edge(t), z0 = -skin(s, y) - 0.005, z1 = skin(s, y) - inside; return at(s, y, z0 + (z1 - z0) * u); }, flat, true);
  const floor = surface(range(0, 1, 16), range(-1, 1, 12), (u, v) => { const s = s0 + long * u, y = yn + v * high(s); return at(s, y, skin(s, y) - inside); }, flat);
  // the end of the exhaust pipe, deep in the front of the notch
  const r = 0.2, pipe = surface([0, 1], range(-Math.PI, Math.PI, 28), (u, a) => at(s0 + 0.1 - 0.02 * u, yn + Math.cos(a) * r, Math.sin(a) * r * 0.95), flat, true), hole = new THREE.CircleGeometry(r, 28).rotateY(-Math.PI / 2).scale(1, 1, 0.95).translate(d.main - s0 - 0.1, d.yc + yn, 0);
  return { metal: merge([cap, rim, wall, floor]), dark: merge([pipe, hole]), cut: (x, y, z) => { const s = d.main - x; return z < 0 && s > s0 && Math.abs(y - d.yc - yn) < high(s); } };
}

// ---------------------------------------------------------------- shapes

/** Length of an engine cover, in radii of its fan. */
export const COWL = 3.7;
/** Named groups that move; everything else is joined to the group it sits in. */
const MOVING = /^(wing|flap|slat|spoiler|aileron|elevator|rudder|fan|reverser|gear|steer|strut|bogie|roll|door|bay|well|flush)/;

function buildLevel(d: AirlinerDef, split: boolean, detail: Detail, hinges: Shapes['hinges']): THREE.Group {
  const C = NAMED, full = detail === 0, far = detail === 2, k = d.paint.k;
  const { wing, tailplane, fin } = foilsOf(d), { wing: wingMat, tail: tailMat, skin, fin: finMat, nacelle, tip: tipMat, blade2: bladeMat, ridge } = NAMED;
  const cowl = C.cowl, flat = d.engine.flat;
  const bodyPoint = bodyPointOf(d), bulge = bulgeOf(d), LEN = d.body.length, MAIN = d.main, YC = d.yc, W = d.wing;
  /** Fewer segments at lower detail. */
  const n = (count: number, least = 2) => Math.max(least, Math.round(count * [1, 0.4, 0.15][detail]!));

  const body = new THREE.Group();
  const add = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = body) => { const mesh = new THREE.Mesh(g, m); parent.add(mesh); return mesh; };
  const group = (name: string, parent: THREE.Object3D, x = 0, y = 0, z = 0) => { const o = new THREE.Group(); o.name = name; o.position.set(x, y, z); parent.add(o); return o; };
  /** Puts a part on a hinge. A positive angle lowers the trailing edge on both sides. */
  const hang = (name: string, parent: THREE.Object3D, part: { geometry: THREE.BufferGeometry; origin: THREE.Vector3; axis: THREE.Vector3 }, mat: THREE.Material, side: 1 | -1) => {
    const o = part.origin.clone(), a = part.axis.clone();
    let g = part.geometry;
    if (side < 0) { g = mirrorZ(g); o.z *= -1; a.z *= -1; a.negate(); }
    if (a.z < 0) a.negate();
    const pivot = group(name, parent, o.x, o.y, o.z);
    add(g, mat, pivot);
    hinges[name] = { axis: a, home: o.clone() };
    return pivot;
  };
  /** Moves a shape so that its hinge point becomes the origin. */
  const about = (g: THREE.BufferGeometry, line: { origin: THREE.Vector3; axis: THREE.Vector3 }) => ({ geometry: g.translate(-line.origin.x, -line.origin.y, -line.origin.z), ...line });

  // --- body
  const nose = 6 * k, waist = LEN - 13.6 * k, last = d.tail.notch ? LEN - d.tail.notch.s + 0.1 : 0.9; // the end of the tail is drawn finely
  const ss = [...range(0, 1, n(26, 5)).map((q) => nose * q * q), ...range(nose, waist, n(44, 3)).slice(1), ...range(waist, LEN - last, n(32, 4)).slice(1), ...roundEnd(d, LEN - last, n(30, 3)).slice(1)];
  const end = far ? null : tailEnd(d, full);
  add(end?.cut ? without(surface(ss, range(-Math.PI, Math.PI, n(96, 12)), (s, a) => bodyPoint(s, a), (s, a) => [s / LEN, 0.5 - a / (2 * Math.PI)]), end.cut) : surface(ss, range(-Math.PI, Math.PI, n(96, 12)), (s, a) => bodyPoint(s, a), (s, a) => [s / LEN, 0.5 - a / (2 * Math.PI)]), skin);
  if (end) { add(end.metal, d.tail.face ? C.liner : C.hot); add(end.dark, C.dark); if (end.lamp) add(end.lamp, C.glass); }
  if (d.dorsal && !far) {
    // a thin ridge that runs from the top of the body into the fin
    const [s0, s1, high] = d.dorsal;
    add(surface(range(0, 1, n(16, 6)), range(-1, 1, 6), (u, v) => {
      const s = s0 + (s1 - s0) * u, low = d.body.top(s) - 0.04, up = low + (high - d.body.top(s1)) * u ** 1.35, h = 1 - Math.abs(v);
      return [MAIN - s, YC + low + (up - low) * h, 0.16 * u ** 0.7 * Math.sign(v) * Math.sqrt(Math.max(0, 1 - h * h))];
    }, (u, v) => [u, v]), ridge);
  }

  // --- wings; each turns a little about the side of the body, because lift bends it up
  const P = W.parts, at = (z: number) => wing.tAt(z), tStart = at(P.start), tEnd = wing.n, tTip = W.stations.length - 1, [cutIn, cutOut] = W.cut;
  const nx = n(26, 5);
  const [i0, i1] = [at(P.flapIn[0]), at(P.flapIn[1])], [o0, o1] = [at(P.flapOut[0]), at(P.flapOut[1])], tA = at(P.aileron);
  const fixedWing = far ? wing.fixed(tStart, tTip, 1, 4, nx) : merge([
    wing.fixed(tStart, i0, 1, 2, nx), wing.fixed(i0, i1, cutIn, n(8), nx), wing.fixed(i1, o0, 1, 1, nx, true, true), wing.fixed(o0, o1, cutOut, n(8), nx),
    wing.fixed(o1, o1 + 0.02, 1, 1, nx, true, true), full ? wing.fixed(o1 + 0.02, tA, cutOut + 0.01, 5, nx) : wing.fixed(o1 + 0.02, tA, 1, 2, nx), wing.fixed(tA, tTip, 1, 2, nx, true),
  ]);
  const wingTip = wing.fixed(tTip, tEnd, 1, n(14, 4), nx, false, true);
  // the lower blade of a split wing tip
  const lower = W.tip.blade ?? (split ? { from: 0.55, length: 1.15, back: 1.15, down: 35.5, chord: [1.0, 0.62, 0.16] as const } : null);
  const blade = lower && !far ? (() => {
    const e = wing.at(tTip + (W.tip.blade ? 0 : 1)), turn = -rad(lower.down), at2 = (k: number): Section => ({ le: [e.le[0] - lower.from - lower.back * k, e.le[1] + Math.sin(turn) * lower.length * k, e.le[2] + Math.cos(turn) * lower.length * k], chord: lower.chord[k * 2]!, thick: 0.09, cant: turn });
    return new Foil([at2(0), at2(0.5), at2(1)]).fixed(0, 2, 1, 4, 8, true, true);
  })() : null;
  // canoe-shaped covers for the flap tracks
  const canoes = far ? null : merge(W.tracks.map(([z, l, r]) => {
    const p = wing.point(at(z), 0.6, -1);
    return lathe([[l * 0.36, 0.001], [l * 0.33, r * 0.42], [l * 0.22, r * 0.86], [0, r], [-l * 0.3, r * 0.82], [-l * 0.52, r * 0.4], [-l * 0.64, 0.001]], n(36, 8), { smooth: n(36, 8) }).scale(1, 1.25, 0.8).rotateZ(-0.05).translate(p[0] - 0.45 * k, p[1] - r * 0.55, p[2]);
  }));

  // --- engine shapes, for a fan of 1 m radius
  const E = d.engine, EX = MAIN - E.s, EY = YC + E.y, around = n(72, 10);
  const cowlLine = new THREE.SplineCurve([[0.02, 1.02], [-0.06, 1.075], [-0.22, 1.135], [-0.6, 1.205], [-1.2, 1.245], [-1.9, 1.235], [-2.6, 1.165], [-3.2, 1.045], [-3.55, 0.955]].map(([x, r]) => new THREE.Vector2(x!, r!))).getPoints(n(40, 9)).map((p) => [p.x, p.y] as const);
  const JOINT = -1.98, joint = cowlLine.findIndex((p) => p[0] < JOINT);
  const nacFront = paintable(lathe(cowlLine.slice(0, joint), around, { squash: flat })), nacRear = teeth(lathe(cowlLine.slice(joint - 1), around, { squash: flat }));
  /** The place on the paint of an engine: from front (0) to rear (1), and round it. */
  function paintable(g: THREE.BufferGeometry, plain = false) { const p = g.attributes.position!, t = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) t.setX(i, plain ? 0 : (0.05 - p.getX(i)) / COWL); return g; }
  /** The saw-tooth edge that makes the engines of the 787 and the 737 MAX quieter. */
  function teeth(g: THREE.BufferGeometry) {
    paintable(g); if (!E.teeth || far) return g;
    const p = g.attributes.position as THREE.BufferAttribute, end = cowlLine[cowlLine.length - 1]![0], turns = 2 * Math.PI / 16;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), k = Math.max(0, 1 - (x - end) / 0.42);
      if (k > 0) { const a = Math.atan2(p.getZ(i), p.getY(i)) / turns; p.setX(i, x + 0.24 * k * (Math.abs((a - Math.floor(a)) * 2 - 1) - 0.75)); }
    }
    return g;
  }
  const lip = lathe([[-0.16, 0.945], [-0.05, 0.955], [0.015, 0.982], [0.035, 1.012], [0.02, 1.045], [-0.05, 1.088], [-0.16, 1.128]], around, { smooth: n(24, 5), squash: flat * 0.7 });
  const inletIn = lathe([[-0.12, 0.945], [-0.4, 0.945], [-0.8, 0.985], [-1.05, 1.0]], n(64, 10), { inside: true, smooth: n(10, 3) });
  const ductIn = lathe([[-1.35, 1.0], [-2.6, 0.99], [-3.55, 0.945]], n(64, 10), { inside: true, smooth: n(8, 2) });
  const core = lathe([[-1.35, 0.62], [-2.4, 0.70], [-3.2, 0.68], [-3.9, 0.56], [-4.55, 0.43]], n(48, 8), { smooth: n(20, 4) });
  const plug = lathe([[-4.2, 0.34], [-4.6, 0.30], [-5.0, 0.15], [-5.3, 0.012]], n(32, 7), { smooth: n(14, 3) });
  const ring = (x: number, r0: number, r1: number) => new THREE.RingGeometry(r0, r1, n(48, 10)).rotateY(Math.PI / 2).translate(x, 0, 0);
  const BLADES = far ? 0 : E.blades ?? 18;
  const bladeAt = (r: number, c: number): V3 => {
    const q = (r - 0.27) / 0.72, ang = 0.42 + 0.78 * q, chord = 0.30 + 0.16 * Math.sin(Math.PI * Math.min(1, q * 0.8 + 0.12));
    const bow = 0.035 * Math.sin(Math.PI * c) * (1 - 0.4 * q), lean = 0.10 * Math.sin(Math.PI * q) - 0.09 * q * q;
    const x = (0.5 - c) * chord * Math.cos(ang) + bow * Math.sin(ang), a = ((c - 0.5) * chord * Math.sin(ang) + bow * Math.cos(ang) + lean) / r;
    return [x, r * Math.cos(a), r * Math.sin(a)];
  };
  const ringOf = (g: THREE.BufferGeometry) => merge(Array.from({ length: BLADES }, (_, i) => g.clone().rotateX((i / BLADES) * Math.PI * 2)));
  const blades = BLADES ? ringOf(surface(range(0.27, 0.985, n(12, 4)), range(0, 1, n(7, 2)), bladeAt, (u, v) => [u, v])).translate(-0.98, 0, 0) : null;
  const edges = full ? ringOf(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(range(0.3, 0.985, 12).map((r) => { const p = bladeAt(r, 0); return new THREE.Vector3(p[0] + 0.004, p[1], p[2]); })), 14, 0.008, 5)).translate(-0.98, 0, 0) : null;
  const spinner = lathe([[-0.42, 0.001], [-0.5, 0.075], [-0.7, 0.185], [-0.95, 0.275], [-1.06, 0.30]], n(32, 8), { smooth: n(16, 4) });
  const spiral = full ? new THREE.TubeGeometry(new THREE.CatmullRomCurve3(range(0, 1, 26).map((q) => { const r = 0.055 + 0.215 * q ** 0.8, a = q * 5.2; return new THREE.Vector3(-0.458 - 0.4 * q, r * Math.cos(a), r * Math.sin(a)); })), 60, 0.016, 5) : null;

  for (const side of [1, -1] as const) {
    const m = (g: THREE.BufferGeometry) => (side > 0 ? g : mirrorZ(g));
    // parts keep aircraft coordinates inside the wing group; only the group itself turns
    const pivot: V3 = [0, W.y, (W.root - 0.4) * side], hold = group(`wing ${side}`, body, ...pivot), w = group('', hold, -pivot[0], -pivot[1], -pivot[2]);
    add(m(fixedWing), wingMat, w); add(m(wingTip), tipMat, w);
    if (blade) add(m(blade), bladeMat, w);
    if (canoes) add(m(canoes), C.fairing, w);
    if (!far) {
      hang(`flap in ${side}`, w, wing.control(i0 + 0.01, i1 - 0.005, cutIn, n(6)), wingMat, side);
      hang(`flap out ${side}`, w, wing.control(o0 + 0.005, o1 - 0.005, cutOut, n(6)), wingMat, side);
      // spoilers: plates on top of the wing that stand up after landing, with dark bays below them
      const sets = [W.spoilers.slice(0, 1), W.spoilers.slice(1)];
      sets.forEach((set, i) => {
        const first = at(set[0]![0]), final = at(set[set.length - 1]![1]), line = wing.line(first, final, 0.60, 1);
        hang(`spoiler ${i} ${side}`, w, about(merge(set.map(([a, b]) => wing.plate(at(a) + 0.004, at(b) - 0.004, 0.602, 0.732, n(3)))), line), wingMat, side);
        add(m(merge(set.map(([a, b]) => surface(range(at(a) + 0.01, at(b) - 0.01, 2), range(0.61, 0.725, 2), (t, x) => wing.point(t, x, 1, 0.002), (u, v) => [u, v], true)))), C.dark, group(`bay ${i} ${side}`, w));
      });
    }
    if (full) {
      hang(`aileron ${side}`, w, wing.control(o1 + 0.03, tA - 0.005, cutOut + 0.02, 4), wingMat, side);
      const line = wing.line(at(W.slats[0]![0]), at(W.slats[W.slats.length - 1]![1]), 0.05, -1);
      hang(`slat ${side}`, w, about(merge(W.slats.map(([a, b]) => wing.slat(at(a), at(b), 0.135, 0.05))), line), wingMat, side);
    }

    // engine
    const e = group('', w, EX, EY, E.z * side); e.rotation.z = 0.03; e.scale.setScalar(E.size);
    add(nacFront, nacelle, e); add(lip, C.chrome, e);
    const sleeve = far ? e : group(`reverser ${side}`, e);
    add(nacRear, nacelle, sleeve);
    add(merge([core, plug]), C.hot, e);
    if (far) { add(ring(-0.7, 0.01, 0.98), C.dark, e); add(ring(-3.1, 0.5, 0.99), C.dark, e); } else {
      add(merge([inletIn, ductIn]), C.liner, e);
      add(merge([ring(-1.36, 0.25, 1.01), ring(-2.9, 0.6, 0.99)]), C.dark, e);
      // the opening that shows when the rear of the cowling slides back: a dark ring with slanted vanes
      const inside = group(`bay reverser ${side}`, e);
      add(lathe([[-1.92, 1.11], [-2.4, 1.09], [-2.85, 1.03]], n(48, 12), { squash: flat }), C.dark, inside);
      if (full) add(merge(Array.from({ length: 44 }, (_, i) => block(-2.3, 1.10, 0, 0.66, 0.05, 0.02).rotateX((i / 44) * Math.PI * 2))), C.hub, inside);
      const fan = group(`fan ${side}`, e);
      if (blades) add(blades, C.blade, fan);
      if (edges) add(edges, C.liner, fan);
      add(spinner, C.dark, fan);
      if (spiral) add(spiral, C.gearPaint, fan);
      if (full) add(paintable(block(-1.4, 0.82, -0.98 * side, 1.1, 0.26, 0.025), true), nacelle, e); // strake on the inner side
    }
    // pylon: a slim body from the engine to the wing
    const tE = at(E.z), chord = wing.at(tE), len = 5.2 * E.size, front = E.s + 0.85 * E.size;
    add(surface(range(0, 1, n(12, 4)), range(0, 1, n(18, 6)), (u, v) => {
      const a = v * Math.PI * 2, s = front + u * len, yLow = EY + 0.95 * E.size + 0.05 * u;
      const yTop = wing.point(tE, Math.max(0.01, Math.min(0.62, (s - (MAIN - chord.le[0])) / chord.chord)), -1)[1] + 0.12;
      const h = 0.5 - 0.5 * Math.cos(a), wide = (0.21 * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.95)) ** 0.6 + 0.01) * E.size, rise = Math.min(1, u * 5);
      return [MAIN - s + (1 - h) * 0.6, yLow + (yTop * rise + (yLow + 0.45) * (1 - rise) - yLow) * h, E.z * side + Math.sin(a) * wide];
    }, (u, v) => [u, v]), cowl, w);

    // tailplane
    const eEnd = tailplane.tAt(d.elevatorEnd), tx = n(18, 5);
    if (full) {
      add(m(merge([tailplane.fixed(0, 0.25, 1, 2, tx), tailplane.fixed(0.25, eEnd, 0.70, 6, tx), tailplane.fixed(eEnd, 3, 1, 3, tx, true, true)])), tailMat);
      hang(`elevator ${side}`, body, tailplane.control(0.26, eEnd - 0.01, 0.70), tailMat, side);
    } else add(m(tailplane.fixed(0, 3, 1, 3, tx, false, true)), tailMat);
  }
  if (full) {
    const r0 = fin.tAt(YC + d.rudder[0], 1), r1 = fin.tAt(YC + d.rudder[1], 1);
    add(merge([fin.fixed(0, r0, 1, 3, 20), fin.fixed(r0, r1, 0.70, 8, 20), fin.fixed(r1, fin.n, 1, 3, 20, true, true)]), finMat);
    const rc = fin.control(r0 + 0.01, r1 - 0.01, 0.70), rudder = group('rudder', body, rc.origin.x, rc.origin.y, rc.origin.z);
    add(rc.geometry, finMat, rudder);
    hinges.rudder = { axis: rc.axis, home: rc.origin.clone() };
  } else add(fin.fixed(0, fin.n, 1, n(8, 4), n(20, 5), false, true), finMat);

  landingGear();
  if (!far) smallParts();

  // ---------------- landing gear
  function landingGear() {
    const G = d.gear;
    const wheel = (r: number, w: number) => {
      if (!full) return { tyre: new THREE.CylinderGeometry(r, r, w, far ? 8 : 16).rotateX(Math.PI / 2), metal: new THREE.CylinderGeometry(r * 0.56, r * 0.56, w * 1.02, far ? 6 : 12).rotateX(Math.PI / 2), holes: null };
      const tyre = lathe([[w / 2, r * 0.60], [w / 2 + 0.005, r * 0.78], [w * 0.44, r * 0.93], [w * 0.28, r * 0.99], [w * 0.2, r], [w * 0.185, r * 0.985], [w * 0.165, r * 0.985], [w * 0.15, r], [w * 0.03, r], [w * 0.015, r * 0.985], [-w * 0.015, r * 0.985], [-w * 0.03, r], [-w * 0.15, r], [-w * 0.165, r * 0.985], [-w * 0.185, r * 0.985], [-w * 0.2, r], [-w * 0.28, r * 0.99], [-w * 0.44, r * 0.93], [-w / 2 - 0.005, r * 0.78], [-w / 2, r * 0.60]], 48).rotateY(-Math.PI / 2);
      const rim = lathe([[w / 2 - 0.01, 0.001], [w / 2 - 0.01, r * 0.14], [w * 0.26, r * 0.2], [w * 0.22, r * 0.44], [w / 2 - 0.01, r * 0.56], [w / 2, r * 0.61]], 32).rotateY(-Math.PI / 2);
      const back = lathe([[-w / 2, r * 0.61], [-w / 2 + 0.02, r * 0.5], [-w * 0.2, r * 0.44], [-w * 0.2, 0.001]], 32).rotateY(-Math.PI / 2);
      const holes = merge(Array.from({ length: 9 }, (_, i) => new THREE.CylinderGeometry(r * 0.05, r * 0.05, 0.012, 10).rotateX(Math.PI / 2).translate(Math.cos((i / 9) * 6.283) * r * 0.33, Math.sin((i / 9) * 6.283) * r * 0.33, w * 0.235)));
      return { tyre, metal: merge([rim, back]), holes };
    };
    /** Two wheels on one axle, turning together. */
    const pair = (parent: THREE.Object3D, name: string, shape: ReturnType<typeof wheel>, spread: number, x: number, y: number) => {
      const g = group(full ? `roll ${name}` : '', parent, x, y, 0);
      for (const o of [1, -1] as const) {
        const put = (geo: THREE.BufferGeometry | null, mat: THREE.Material) => { if (geo) add((o > 0 ? geo.clone() : mirrorZ(geo)).translate(0, 0, o * spread), mat, g); };
        put(shape.tyre, C.rubber); put(shape.metal, C.hub); put(shape.holes, C.dark);
      }
    };
    const mainWheel = wheel(G.radius, G.width), noseWheel = wheel(G.noseRadius, G.noseWidth), seg = n(12, 5);
    const H = G.top - G.radius, f = H / 1.935, t = 1 + (f - 1) * 0.7; // drawn for the single-aisle type and stretched for longer legs
    for (const side of [1, -1] as const) {
      const leg = group(`gear ${side}`, body, 0, G.top, G.z * side), strut = group(`strut ${side}`, leg);
      const R = (a: V3, b: V3, r: number) => rod([a[0] * f, a[1] * f, a[2] * f * side], [b[0] * f, b[1] * f, b[2] * f * side], r * t, r * t, seg);
      const upper = [R([0, 0.1, 0], [0, -0.95, 0], 0.15), R([0, -0.8, 0], [0, -1.02, 0], 0.175)];
      if (!far) upper.push(R([0.02, -0.78, 0], [0.05, -0.02, -1.35], 0.062), R([0.02, -0.42, 0], [0.05, -0.4, -0.68], 0.04), R([0.17, 0.05, 0], [0.17, -0.85, 0], 0.028), R([-0.14, 0.05, 0.12], [-0.14, -0.95, 0.12], 0.016));
      add(merge(upper), C.gearPaint, leg);
      add(rod([0, -0.55 * f, 0], [0, -H, 0], 0.105 * t, 0.105 * t, seg), C.chrome, strut);
      if (!far) add(merge([R([-0.18, -1.0, 0], [-0.40, -1.42, 0], 0.045), R([-0.40, -1.42, 0], [-0.12, -1.86, 0], 0.045)]), C.gearPaint, strut);
      // door carried on the leg
      add(new THREE.BoxGeometry(0.86 * t, 1.25 * f, 0.035).translate(0.02, -0.55 * f, 0.34 * side * t), C.fairing, leg);
      const reach = G.spread + G.width * 0.3;
      if (G.bogie) {
        const bogie = group(full ? `bogie ${side}` : '', strut, 0, -H, 0), b = G.bogie / 2;
        const axles: [string, number][] = [['front', b], ...(G.three ? [['mid', 0] as [string, number]] : []), ['back', -b]];
        add(merge([rod([b + 0.1, 0, 0], [-b - 0.1, 0, 0], 0.13, 0.13, seg), ...axles.map(([, x]) => rod([x, 0, -reach], [x, 0, reach], 0.085, 0.085, seg))]), C.gearPaint, bogie);
        for (const [name, x] of axles) pair(bogie, `${name} ${side}`, mainWheel, G.spread, x, 0);
      } else {
        add(rod([0, -H, -reach], [0, -H, reach], 0.085, 0.085, seg), C.gearPaint, strut);
        pair(strut, `main ${side}`, mainWheel, G.spread, 0, -H);
      }
      if (full && !G.doors) {
        // no doors on the 737: the outer wheels stay visible, flush with the belly
        const r = G.radius, z0 = (G.z - H - G.spread) * side, y0 = bodyPoint(MAIN, Math.PI - Math.asin(Math.min(1, Math.abs(z0) / d.body.half(MAIN))))[1];
        const disc = (a: number, b: number, off: number) => new THREE.RingGeometry(a, b, 28).rotateX(Math.PI / 2).translate(0, y0 - off, z0);
        const flush = group(`flush ${side}`, body);
        add(disc(0, r * 1.18, 0.02), C.dark, flush); add(disc(r * 0.55, r, 0.035), C.rubber, flush); add(disc(0, r * 0.55, 0.045), C.hub, flush);
      } else if (full) {
        // belly doors open only while the legs travel; the dark wells behind them appear with them
        const s0 = MAIN - 0.95 * t, s1 = MAIN + (G.three ? 2.0 : G.bogie ? 1.5 : 1.05) * t, a0 = Math.PI - 0.03, a1 = Math.PI - 0.72;
        const panel = (off: number, outside = true) => { const g = surface(range(s0, s1, 6), range(a0, a1, 8), (s, a) => bodyPoint(s, a, off), (s, a) => [s / LEN, 0.5 - (a * side) / (2 * Math.PI)], outside); return side > 0 ? g : mirrorZ(g); };
        const keel = bodyPoint(MAIN, a0), door = group(`door ${side}`, body, 0, keel[1], keel[2] * side);
        add(panel(0.014).translate(0, -keel[1], -keel[2] * side), skin, door); add(panel(0.01, false).translate(0, -keel[1], -keel[2] * side), C.fairing, door);
        add(panel(0.006), C.dark, group(`well ${side}`, body));
      }
    }
    const nx0 = MAIN - d.nose, NH = G.noseTop - G.noseRadius, nf = NH / 1.77, nt = 1 + (nf - 1) * 0.7;
    const leg = group('gear 0', body, nx0, G.noseTop, 0), steer = group(far ? '' : 'steer', leg), strut = group('strut 0', steer);
    const R = (a: V3, b: V3, r: number) => rod([a[0] * nf, a[1] * nf, a[2] * nf], [b[0] * nf, b[1] * nf, b[2] * nf], r * nt, r * nt, seg);
    add(merge([R([0, 0.1, 0], [0, -0.95, 0], 0.10), R([0.02, -0.25, 0], [0.95, 0.25, 0], 0.05), block(0, -0.55 * nf, 0, 0.24 * nt, 0.22, 0.42 * nt)]), C.gearPaint, leg);
    add(rod([0, -0.6 * nf, 0], [0, -NH, 0], 0.062 * nt, 0.062 * nt, seg), C.chrome, strut);
    const reach = G.noseSpread;
    add(merge([rod([0, -NH, -reach], [0, -NH, reach], 0.05 * nt, 0.05 * nt, seg), R([-0.12, -0.95, 0], [-0.3, -1.32, 0], 0.03), R([-0.3, -1.32, 0], [-0.07, -1.7, 0], 0.03)]), C.gearPaint, strut);
    pair(strut, 'nose', noseWheel, G.noseSpread, 0, -NH);
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(1.55 * nt, 0.62 * nt, 0.03).rotateX(s * -0.12).translate(0.45 * nt, -0.32 * nf, s * 0.36 * nt), cowl, leg);
      if (full) add(new THREE.CylinderGeometry(0.11, 0.09, 0.1, 20).rotateZ(-Math.PI / 2).translate(0.15, -0.62 * nf, s * 0.15), C.glass, leg);
    }
    if (!far) add(surface(range(d.nose - 1.45 * k, d.nose + 0.62 * k, 8), range(Math.PI - 0.165, Math.PI + 0.165, 6), (s, a) => bodyPoint(s, a, 0.012), (u, v) => [u, v]), C.dark, group('well 0', body));
  }

  // ---------------- small things that catch the eye
  function smallParts() {
    const { top, bottom, mid } = d.body, small: THREE.BufferGeometry[] = [], N = LEN / 37.57;
    const antenna = (s: number, up: boolean, h: number, c: number) => {
      const y = YC + (up ? top(s) : bottom(s) - 0.33 * k * bulge(s)), q = up ? 1 : -1;
      small.push(surface([0, 1], range(0, 2 * Math.PI, n(12, 5)), (u, v) => [MAIN - s - c * 0.35 * u + Math.cos(v) * c * 0.5 * (1 - 0.35 * u), y + q * (u * h - 0.02), Math.sin(v) * 0.022], (u, v) => [u, v], up));
    };
    antenna(8.6 * N, true, 0.36, 0.34); antenna(23.2 * N, true, 0.36, 0.34); antenna(10.4 * N, false, 0.32, 0.32); antenna(25.0 * N, false, 0.3, 0.3);
    if (d.paint.windows) small.push(lathe([[1.1, 0.001], [0.8, 0.2], [0, 0.34], [-0.9, 0.26], [-1.7, 0.001]], n(20, 8), { smooth: n(18, 5) }).scale(1, 0.55, 1.5).translate(MAIN - 19.4 * N, YC + top(19.4 * N) - 0.01, 0)); // satellite dome
    if (full) {
      for (const s of [-1, 1]) for (const [st, y] of [[2.75 * k, -0.62 * k], [2.95 * k, -0.86 * k]] as const) {
        const mm = mid(st), p = bodyPoint(st, Math.acos((y - mm) / (mm - bottom(st))) * s);
        small.push(rod([p[0], p[1], p[2]], [p[0] + 0.02, p[1] - 0.01, p[2] + 0.12 * s], 0.014), rod([p[0] - 0.02, p[1] - 0.01, p[2] + 0.12 * s], [p[0] + 0.24, p[1] - 0.01, p[2] + 0.13 * s], 0.016, 0.009));
      }
      // windscreen wipers, along the lower edge of the front panes
      const front = d.paint.panes[0]!, low = front[front.length - 1]!, high = front[1]!;
      add(merge([-1, 1].map((s) => { const a = bodyPoint(low[0] - 0.06, (low[1] + 0.04) * s), b = bodyPoint((low[0] + high[0]) / 2 + 0.12, 0.13 * s); return rod([a[0] + 0.015, a[1] + 0.02, a[2]], [b[0] + 0.015, b[1] + 0.025, b[2]], 0.011); })), C.dark);
      if (!d.paint.windows) for (const q of d.paint.hatches) if (q.side < 0) {
        // hinges along the top of the cargo door
        small.push(...range(q.s - q.w * 0.42, q.s + q.w * 0.42, 6).map((s) => { const p = bodyPoint(s, -Math.acos((q.y1 + 0.05) / top(s)), 0.01); return rod([p[0] + 0.12, p[1], p[2]], [p[0] - 0.12, p[1], p[2]], 0.03, 0.03, 8); }));
      }
    }
    add(merge(small), cowl);
  }

  // in the distance only the legs still move
  mergeParts(body, far ? /^gear/ : MOVING);
  body.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const name = o.parent!.name;
    o.receiveShadow = true;
    if (!(o.material as THREE.Material).transparent) o.renderOrder = -4; // before everything they may hide
    o.castShadow = o.material !== C.glass && !/^(bay|well|flush)/.test(name) && !(o.material === C.dark && name.startsWith('fan'));
  });
  return body;
}

/** Joins all pieces that share a paint and move together, which cuts the number of draw calls. */
function mergeParts(body: THREE.Object3D, moving: RegExp) {
  body.updateMatrixWorld(true);
  const groups = new Map<THREE.Object3D, Map<THREE.Material, { geos: THREE.BufferGeometry[]; meshes: THREE.Mesh[] }>>();
  const inverse = new THREE.Matrix4();
  body.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    let owner: THREE.Object3D = o;
    while (owner !== body && !moving.test(owner.name)) owner = owner.parent!;
    const byMat = groups.get(owner) ?? groups.set(owner, new Map()).get(owner)!;
    const m = o.material as THREE.Material, e = byMat.get(m) ?? byMat.set(m, { geos: [], meshes: [] }).get(m)!;
    inverse.copy(owner.matrixWorld).invert().multiply(o.matrixWorld);
    e.geos.push((o.geometry as THREE.BufferGeometry).clone().applyMatrix4(inverse));
    e.meshes.push(o);
  });
  for (const [owner, byMat] of groups) for (const [m, { geos, meshes }] of byMat) {
    for (const x of meshes) x.removeFromParent();
    owner.add(new THREE.Mesh(merge(geos), m));
  }
  const empty: THREE.Object3D[] = [];
  body.traverse((o) => { if (o !== body && o.type === 'Group' && !o.children.length) empty.push(o); });
  for (const o of empty) o.removeFromParent();
}

/** Lamp kinds: always on, landing lights, white flashes, red beacon. */
const STEADY = 0, LANDING = 2, STROBE = 3, BEACON = 4;
function lampPoints(d: AirlinerDef): THREE.BufferGeometry {
  const { wing } = foilsOf(d), pos: number[] = [], col: number[] = [], pow: number[] = [], kind: number[] = [];
  const put = (p: V3, c: V3, w: number, what = STEADY) => { pos.push(...p); col.push(...c); pow.push(w); kind.push(what); };
  const tip = wing.point(wing.tAt(d.wing.parts.aileron) + 0.5, 0.02, 1), WHITE: V3 = [1, 0.95, 0.86];
  put([tip[0], tip[1], tip[2] + 0.05], [0.05, 1, 0.35], 2.2); put([tip[0], tip[1], -tip[2] - 0.05], [1, 0.05, 0.03], 2.2);
  // the white lamp at the tail: on the very tip of the 737, below the exhaust of the others
  put([d.main - d.body.length - 0.1, d.yc + (d.tail.face ? d.body.mid(d.body.length) : d.body.bottom(d.body.length) - 0.13), 0], [1, 0.95, 0.85], 1.4);
  const root = wing.point(wing.tAt(d.wing.root + 0.55), 0.004, 1);
  for (const s of [1, -1]) { put([root[0] + 0.05, root[1], root[2] * s], WHITE, 16, LANDING); put([tip[0] - 0.4, tip[1] + 0.03, (tip[2] + 0.04) * s], [0.9, 0.95, 1], 5, STROBE); }
  put([d.main - d.nose + 0.22, d.gear.noseTop * 0.71, 0], WHITE, 12, LANDING);
  const s = d.main - 0.6;
  put([0.6, d.yc + d.body.top(s) + 0.12, 0], [1, 0.03, 0.02], 7, BEACON); put([0.6, d.yc + d.body.bottom(s) - 0.36 * d.paint.k - 0.1, 0], [1, 0.03, 0.02], 7, BEACON);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aPow', new THREE.Float32BufferAttribute(pow, 1)); g.setAttribute('aDir', new THREE.Float32BufferAttribute(kind, 1));
  return g;
}

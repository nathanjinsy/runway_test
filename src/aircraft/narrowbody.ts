import * as THREE from 'three';
import { atmospheric } from '../world/atmosphere';
import { lampMaterial } from '../world/lights';
import { Foil, block, lathe, merge, mirrorZ, profile, range, rod, surface, type Section, type V3 } from './shape';
import { LIVERIES, paintBody, paintFlat, type BodyShape, type Livery } from './livery';

/**
 * A single-aisle airliner built from published outside dimensions of its class (about 37.6 m long, 35.8 m span).
 * Local axes: +X forward, +Y up, +Z right wing. The origin is on the ground between the main wheels.
 */
const LEN = 37.57;
const MAIN = 17.71; // main gear station, metres from the nose
const NOSE_GEAR = 5.07;
const YC = 3.72; // height of the body centreline

const top = profile([[0, -0.55], [0.06, -0.27], [0.25, 0.0], [0.6, 0.27], [1.1, 0.53], [1.65, 0.80], [2.1, 1.14], [2.6, 1.50], [3.2, 1.76], [4.0, 1.94], [5.0, 2.04], [6.2, 2.07], [27, 2.07], [30, 2.05], [33, 1.95], [35, 1.78], [36.6, 1.57], [37.57, 1.40]]);
const bottom = profile([[0, -0.55], [0.06, -0.82], [0.25, -1.06], [0.6, -1.28], [1.1, -1.48], [1.8, -1.68], [2.8, -1.86], [4.2, -2.01], [6.0, -2.07], [22.6, -2.07], [24, -1.99], [26, -1.70], [28, -1.28], [30, -0.79], [32, -0.27], [34, 0.24], [36, 0.70], [37.57, 1.04]]);
const half = profile([[0, 0], [0.06, 0.30], [0.25, 0.60], [0.6, 0.91], [1.1, 1.20], [1.8, 1.48], [2.6, 1.70], [3.6, 1.87], [4.8, 1.955], [6.0, 1.975], [23.5, 1.975], [26, 1.92], [28, 1.79], [30, 1.57], [32, 1.27], [34, 0.90], [36, 0.50], [37.57, 0.19]]);
const mid = profile([[0, -0.55], [0.6, -0.50], [1.8, -0.36], [3.5, -0.16], [6, 0], [23, 0], [27, 0.22], [31, 0.66], [35, 1.10], [37.57, 1.22]]);
export const BODY: BodyShape = { length: LEN, top, bottom, half, mid };

/** The bulge where wing and body meet. */
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bulge = (s: number) => smooth(9.6, 12.6, s) * (1 - smooth(18.4, 23.2, s));

function bodyPoint(s: number, a: number): V3 {
  const c = Math.cos(a), n = Math.sin(a), m = mid(s);
  // slightly squarer than an ellipse round the flight deck
  const y = c > 0 ? c * (top(s) - m) : c * (m - bottom(s));
  let z = n * half(s), dy = 0;
  const b = bulge(s);
  if (b > 0) {
    const w = smooth(1.45, 2.2, Math.abs(a));
    z *= 1 + 0.13 * b * w * smooth(0, 0.55, Math.abs(n));
    dy = -0.36 * b * smooth(1.9, 2.75, Math.abs(a));
  }
  return [MAIN - s, YC + m + y + dy, z];
}

/** Wing stations for the right side: root inside the body, side of body, engine, kink, outer wing, tip, raised tip. */
const WY = YC - 1.12;
const ledge = (z: number) => 12.6 + (z - 1.97) * Math.tan(THREE.MathUtils.degToRad(27.6));
const rise = (z: number) => WY + (z - 1.97) * Math.tan(THREE.MathUtils.degToRad(5.1)) + 0.0022 * Math.max(0, z - 6) ** 2;
const wingSection = (z: number, chord: number, thick: number, twist: number): Section => ({ le: [MAIN - ledge(z), rise(z), z], chord, thick, twist: THREE.MathUtils.degToRad(twist), cant: THREE.MathUtils.degToRad(5.1 + 0.25 * Math.max(0, z - 6)) });
const WING: Section[] = [
  { ...wingSection(0.9, 7.05, 0.155, 3.6), cant: 0.089 },
  wingSection(1.97, 6.35, 0.152, 3.2),
  wingSection(4.2, 5.08, 0.133, 2.4),
  wingSection(6.4, 3.88, 0.120, 1.6),
  wingSection(9.5, 3.18, 0.114, 0.7),
  wingSection(13.0, 2.40, 0.109, -0.4),
  wingSection(16.4, 1.66, 0.106, -1.2),
];
// raised wing tips, bending smoothly upwards
{
  const last = WING[WING.length - 1]!;
  let [x, y, z] = last.le, chord = last.chord;
  const steps = 9;
  for (let i = 1; i <= steps; i++) {
    const k = i / steps, cant = last.cant! + (THREE.MathUtils.degToRad(80) - last.cant!) * smooth(0, 0.55, k);
    const l = 0.33;
    y += Math.sin(cant) * l; z += Math.cos(cant) * l;
    const sweep = 0.52 + 0.30 * k;
    x -= l * sweep * 1.28;
    chord = last.chord * (1 - 0.70 * k ** 1.15);
    WING.push({ le: [x, y, z], chord, thick: 0.098 - 0.02 * k, twist: last.twist! * (1 - k), cant });
  }
}

const TEX = { wing: { x0: -7, w: 14, h: 20 }, tail: { x0: -21, w: 9, h: 8 } };
const wingUV = (x: number, z: number, upper: boolean): [number, number] => [(x - TEX.wing.x0) / TEX.wing.w, (upper ? 0.5 : 0) + (Math.min(z, 19.9) / TEX.wing.h) * 0.5];
const tailUV = (x: number, z: number): [number, number] => [(x - TEX.tail.x0) / TEX.tail.w, z / TEX.tail.h];

const wing = new Foil(WING, 0.016, wingUV);
const tailplane = new Foil([
  { le: [MAIN - 31.35, YC + 0.86, 0.5], chord: 4.1, thick: 0.10, cant: 0.105 },
  { le: [MAIN - 33.0, YC + 1.14, 3.2], chord: 2.72, thick: 0.10, cant: 0.105 },
  { le: [MAIN - 34.72, YC + 1.44, 6.0], chord: 1.42, thick: 0.095, cant: 0.105 },
  { le: [MAIN - 35.0, YC + 1.466, 6.22], chord: 1.02, thick: 0.08, cant: 0.105 },
], -0.006, tailUV);
const UP = Math.PI / 2;
const fin = new Foil([
  { le: [MAIN - 28.55, YC + 1.7, 0], chord: 7.0, thick: 0.095, cant: UP },
  { le: [MAIN - 29.55, YC + 2.25, 0], chord: 6.05, thick: 0.10, cant: UP },
  { le: [MAIN - 30.35, YC + 3.1, 0], chord: 5.45, thick: 0.10, cant: UP },
  { le: [MAIN - 33.95, YC + 7.55, 0], chord: 2.30, thick: 0.10, cant: UP },
  { le: [MAIN - 34.35, YC + 7.84, 0], chord: 1.72, thick: 0.085, cant: UP },
], 0, (x, y) => [(x - TEX.tail.x0) / TEX.tail.w, (y - YC - 1.4) / TEX.tail.h]);

export interface AircraftPose { gear: number; flaps: number; spoilers: number; fan: number; steer: number; lights: number; landing: number; elevator: number; rudder: number; aileron: number; flex: number }
export const PARKED: AircraftPose = { gear: 1, flaps: 0, spoilers: 0, fan: 0, steer: 0, lights: 1, landing: 0, elevator: 0, rudder: 0, aileron: 0, flex: 0 };

export interface Aircraft {
  root: THREE.Group;
  /** Rolls and pitches about the main wheels. */
  body: THREE.Group;
  pose: AircraftPose;
  setPose(p: Partial<AircraftPose>): void;
  update(dt: number): void;
  lamps: Record<string, THREE.IUniform>;
  /** Triangles at full detail. */
  triangles: number;
}

const hinge = (parts: { geometry: THREE.BufferGeometry; origin: THREE.Vector3; axis: THREE.Vector3 }, mat: THREE.Material, side: 1 | -1) => {
  const pivot = new THREE.Group();
  const o = parts.origin.clone(), a = parts.axis.clone();
  let g = parts.geometry;
  if (side < 0) { g = mirrorZ(g); o.z *= -1; a.z *= -1; a.negate(); }
  pivot.position.copy(o);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  pivot.add(m);
  // axis always points towards +Z, so a positive angle lowers the trailing edge on both sides
  if (a.z < 0) a.negate();
  return { pivot, axis: a, home: o.clone() };
};

/** Everything that is the same for all aircraft of one livery: shapes, paint and the pivots of moving parts. */
interface Kit {
  body: THREE.Group;
  /** Hinge line and rest position of each named moving part. */
  hinges: Record<string, { axis: THREE.Vector3; home: THREE.Vector3 }>;
  triangles: number;
}
const kits = new Map<Livery, Kit>();

function buildKit(livery: Livery): Kit {
  const hinges: Kit['hinges'] = {};
  const maps = paintBody(BODY, livery);
  const paint = (m: { color: THREE.Texture; orm: THREE.Texture }, extra: THREE.MeshPhysicalMaterialParameters = {}, key = 'paint') => atmospheric(new THREE.MeshPhysicalMaterial({
    map: m.color, roughnessMap: m.orm, metalnessMap: m.orm, roughness: 1, metalness: 1, clearcoat: 0.55, clearcoatRoughness: 0.06, ...extra,
  }), undefined, key);
  const cabin = { value: 0 };
  const skin = atmospheric(new THREE.MeshPhysicalMaterial({
    map: maps.color, roughnessMap: maps.orm, metalnessMap: maps.orm, roughness: 1, metalness: 1, bumpMap: maps.bump, bumpScale: 1.1, clearcoat: 1, clearcoatRoughness: 0.04,
  }), (s) => {
    s.uniforms.uCabin = cabin;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uCabin;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1.0, 0.80, 0.52) * texture2D(roughnessMap, vRoughnessMapUv).r * uCabin;');
  }, 'skin');

  // --- wing, tail and fin skins, drawn in metres
  const GREY = '#c4c8cc';
  const wingMaps = paintFlat(2048, TEX.wing.w, TEX.wing.h * 2, (g, o) => {
    const each = (fn: (c: CanvasRenderingContext2D, ink: boolean) => void) => { fn(g, true); fn(o, false); };
    g.fillStyle = GREY; g.fillRect(0, 0, 99, 99); o.fillStyle = 'rgb(0,96,0)'; o.fillRect(0, 0, 99, 99);
    for (const upper of [true, false]) {
      const base = upper ? 0 : TEX.wing.h; // canvas top is texture v = 1, which holds the upper surface
      const P = (z: number, x: number): [number, number] => { const p = wing.point(wing.tAt(Math.min(z, 16.4)), x, upper ? 1 : -1); return [p[0] - TEX.wing.x0, base + TEX.wing.h - z]; };
      const poly = (c: CanvasRenderingContext2D, pts: [number, number][], close = true) => { c.beginPath(); pts.forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q))); if (close) c.closePath(); };
      if (!upper) { g.fillStyle = '#b4b8bd'; g.fillRect(0, base, 99, TEX.wing.h); }
      // bare metal leading edge
      const zs = range(1.9, 16.4, 30);
      each((c, ink) => { poly(c, [...zs.map((z) => P(z, 0)), ...zs.slice().reverse().map((z) => P(z, upper ? 0.115 : 0.05))]); c.fillStyle = ink ? '#d3d5d7' : 'rgb(0,74,215)'; c.fill(); });
      g.lineWidth = 0.022; g.strokeStyle = 'rgba(55,60,66,0.55)';
      for (const x of upper ? [0.15, 0.62] : [0.15, 0.58]) { poly(g, zs.map((z) => P(z, x)), false); g.stroke(); }
      for (const z of [3.1, 4.6, 6.4, 8.1, 9.8, 11.5, 13.1, 14.7, 16.1]) { poly(g, [P(z, 0), P(z, 0.99)], false); g.lineWidth = 0.014; g.stroke(); }
      if (upper) {
        // spoiler panels ahead of the flaps
        g.lineWidth = 0.03; g.strokeStyle = 'rgba(45,50,56,0.75)';
        for (const [a, b] of [[2.6, 4.3], [6.7, 8.2], [8.25, 9.75], [9.8, 11.3], [11.35, 12.7]] as const) { poly(g, [P(a, 0.60), P(b, 0.60), P(b, 0.735), P(a, 0.735)]); g.stroke(); }
        g.strokeStyle = 'rgba(30,32,36,0.6)'; g.lineWidth = 0.05; poly(g, zs.filter((z) => z < 13.4).map((z) => P(z, 0.55)), false); g.stroke();
      } else {
        g.fillStyle = 'rgba(70,74,80,0.45)';
        for (const z of [7.4, 8.4, 9.4, 10.4, 11.4, 12.4, 13.4, 14.4]) { const q = P(z, 0.36); g.beginPath(); g.ellipse(q[0], q[1], 0.23, 0.13, 0, 0, 7); g.fill(); }
      }
      // streaks blown back by the airflow
      let s = 991; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      for (let i = 0; i < 240; i++) { const z = 2 + rnd() * 14, q = P(z, 0.15 + rnd() * 0.75); g.fillStyle = `rgba(66,60,52,${0.02 + rnd() * 0.05})`; g.fillRect(q[0] - rnd() * 1.6, q[1], rnd() * 1.8, 0.02 + rnd() * 0.06); }
    }
  });
  const tailMaps = paintFlat(1024, TEX.tail.w, TEX.tail.h, (g, o) => {
    g.fillStyle = '#eceef0'; g.fillRect(0, 0, 99, 99); o.fillStyle = 'rgb(0,84,0)'; o.fillRect(0, 0, 99, 99);
    const P = (z: number, x: number): [number, number] => { const p = tailplane.point(tailplane.tAt(z), x, 1); return [p[0] - TEX.tail.x0, TEX.tail.h - z]; };
    for (const [c, f] of [[g, '#cfd1d4'], [o, 'rgb(0,76,210)']] as const) { c.beginPath(); c.moveTo(...P(0.6, 0)); c.lineTo(...P(6.1, 0)); c.lineTo(...P(6.1, 0.08)); c.lineTo(...P(0.6, 0.05)); c.fillStyle = f; c.fill(); }
    g.strokeStyle = 'rgba(55,60,66,0.5)'; g.lineWidth = 0.02;
    for (const z of [1.9, 3.3, 4.7]) { g.beginPath(); g.moveTo(...P(z, 0)); g.lineTo(...P(z, 0.7)); g.stroke(); }
  });
  const finMaps = paintFlat(2048, TEX.tail.w, TEX.tail.h, (g, o) => {
    const X = (s: number) => MAIN - s - TEX.tail.x0, Y = (y: number) => TEX.tail.h - (y - 1.4);
    g.fillStyle = livery.tail[0]!; g.fillRect(0, 0, 99, 99); o.fillStyle = 'rgb(0,72,0)'; o.fillRect(0, 0, 99, 99);
    const band = (c: string, y0: number, y1: number) => {
      g.fillStyle = c; g.beginPath(); g.moveTo(X(38), Y(y0)); g.bezierCurveTo(X(35.5), Y(y0 - 0.1), X(32.5), Y(y0 - 1.6), X(27), Y(y0 - 3.6)); g.lineTo(X(27), Y(y1 - 4.4)); g.bezierCurveTo(X(33), Y(y1 - 2.1), X(35.5), Y(y1 - 0.5), X(38), Y(y1)); g.fill();
    };
    band(livery.tail[1]!, 5.3, 3.9); band(livery.tail[2]!, 3.9, 2.4);
    g.fillStyle = '#ffffff';
    // a simple pencil mark as the airline's symbol
    g.save(); g.translate(X(34.35), Y(6.15)); g.rotate(-0.62); g.scale(0.92, 0.92);
    g.beginPath(); g.moveTo(-1.25, 0); g.lineTo(-0.75, -0.24); g.lineTo(0.72, -0.24); g.lineTo(0.72, 0.24); g.lineTo(-0.75, 0.24); g.closePath(); g.fill();
    g.fillStyle = livery.tail[0]!; g.fillRect(-0.74, -0.24, 0.05, 0.48); g.fillRect(0.38, -0.24, 0.06, 0.48); g.fillRect(-0.66, -0.045, 1.02, 0.035); g.fillRect(-0.66, 0.085, 1.02, 0.035);
    g.beginPath(); g.moveTo(-1.25, 0); g.lineTo(-1.08, -0.085); g.lineTo(-1.08, 0.085); g.fill(); g.restore();
    const P = (y: number, x: number): [number, number] => { const p = fin.point(fin.tAt(y, 1), x, 1); return [p[0] - TEX.tail.x0, TEX.tail.h - (y - YC - 1.4)]; };
    for (const [c, f] of [[g, '#d2d4d6'], [o, 'rgb(0,74,210)']] as const) { c.beginPath(); c.moveTo(...P(YC + 3.2, 0)); c.lineTo(...P(YC + 7.6, 0)); c.lineTo(...P(YC + 7.6, 0.06)); c.lineTo(...P(YC + 3.2, 0.03)); c.fillStyle = f; c.fill(); }
    g.strokeStyle = 'rgba(30,30,34,0.35)'; g.lineWidth = 0.018;
    for (const y of [3.4, 4.7, 6.0, 7.1]) { g.beginPath(); g.moveTo(...P(YC + y, 0.03)); g.lineTo(...P(YC + y, 0.69)); g.stroke(); }
  });
  const wingMat = paint(wingMaps, { clearcoat: 0.25, clearcoatRoughness: 0.18 }, 'paint2');
  const tailMat = paint(tailMaps, { clearcoat: 0.35 }, 'paint2');
  const finMat = paint(finMaps, {}, 'paint2');
  const plain = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) => atmospheric(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }), undefined, 'plain');
  const chrome = plain('#d9dbdd', 0.16, 1);
  const hot = plain('#6e665e', 0.42, 0.95);
  const cowl = atmospheric(new THREE.MeshPhysicalMaterial({ color: '#f1f2f3', roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.05 }), undefined, 'paint3');
  const accent = atmospheric(new THREE.MeshPhysicalMaterial({ color: livery.engine, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.05 }), undefined, 'paint3');
  const liner = plain('#9a9da1', 0.5, 0.3);
  const fairing = plain('#b4b8bd', 0.38, 0.05);
  const dark = plain('#0b0c0e', 0.75);
  const blade = plain('#2b2d31', 0.32, 0.55, { side: THREE.DoubleSide });
  const rubber = plain('#17171a', 0.88);
  const gearPaint = plain('#d5d7d9', 0.4, 0.15);
  const hub = plain('#b9bcc0', 0.38, 0.6);
  const glass = plain('#dfe6ee', 0.05, 0, { transparent: true, opacity: 0.35 });

  const body = new THREE.Group();
  const add = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = body) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // --- body
  const ss = [...range(0, 1, 26).map((k) => 6 * k * k), ...range(6.4, 24, 44), ...range(24.4, LEN, 34)];
  add(surface(ss, range(-Math.PI, Math.PI, 96), bodyPoint, (s, a) => [s / LEN, 0.5 - a / (2 * Math.PI)]), skin);
  // tail end: dark exhaust pipe
  const tail = bodyPoint(LEN, 0), tail2 = bodyPoint(LEN, Math.PI);
  add(lathe([[0.001, 0.19], [0.25, 0.15], [0.26, 0.001]], 24, { inside: false }).translate(MAIN - LEN - 0.12, (tail[1] + tail2[1]) / 2, 0), dark);

  // --- wings
  const attach = (name: string, h: ReturnType<typeof hinge>) => { h.pivot.name = name; hinges[name] = { axis: h.axis, home: h.home }; body.add(h.pivot); };
  const CUT = 0.735, CUT_IN = 0.80; // the inner flap is shorter, to leave room for the main gear
  const tBody = wing.tAt(1.4), tF0 = wing.tAt(2.35), tKink = wing.tAt(6.35), tK2 = wing.tAt(6.45), tF1 = wing.tAt(12.75), tA1 = wing.tAt(15.7), tEnd = WING.length - 1;
  const fixedWing = merge([
    wing.fixed(tBody, tF0, 1, 2, 26), wing.fixed(tF0, tKink, CUT_IN, 8, 26), wing.fixed(tKink, tK2, 1, 1, 26, true, true), wing.fixed(tK2, tF1, CUT, 8, 26),
    wing.fixed(tF1, tF1 + 0.02, 1, 1, 26, true, true), wing.fixed(tF1 + 0.02, tA1, CUT + 0.01, 5, 26), wing.fixed(tA1, tEnd, 1, 16, 26, true, true),
  ]);
  // canoe-shaped covers for the flap tracks
  const canoe = (z: number, l: number, r: number) => {
    const p = wing.point(wing.tAt(z), 0.6, -1);
    return lathe([[l * 0.36, 0.001], [l * 0.33, r * 0.42], [l * 0.22, r * 0.86], [0, r], [-l * 0.3, r * 0.82], [-l * 0.52, r * 0.4], [-l * 0.64, 0.001]], 36, { smooth: 36 }).scale(1, 1.25, 0.8).rotateZ(-0.05).translate(p[0] - 0.45, p[1] - r * 0.55, p[2]);
  };
  const canoes = merge([canoe(5.3, 2.9, 0.2), canoe(8.6, 2.6, 0.17), canoe(11.7, 2.2, 0.145)]);
  for (const side of [1, -1] as const) {
    const m = (g: THREE.BufferGeometry) => (side > 0 ? g : mirrorZ(g));
    add(m(fixedWing), wingMat);
    add(m(canoes), fairing);
    for (const [a, b, c] of [[tF0 + 0.01, tKink - 0.005, CUT_IN], [tK2 + 0.005, tF1 - 0.005, CUT]] as const) attach(`flap ${a} ${side}`, hinge(wing.control(a, b, c), wingMat, side));
    attach(`aileron ${side}`, hinge(wing.control(tF1 + 0.03, tA1 - 0.005, CUT + 0.02, 4), wingMat, side));
    const tE = tailplane.tAt(5.7);
    add(m(merge([tailplane.fixed(0, 0.25, 1, 2, 18), tailplane.fixed(0.25, tE, 0.70, 6, 18), tailplane.fixed(tE, 3, 1, 3, 18, true, true)])), tailMat);
    attach(`elevator ${side}`, hinge(tailplane.control(0.26, tE - 0.01, 0.70), tailMat, side));
  }
  const tR0 = fin.tAt(YC + 2.35, 1), tR1 = fin.tAt(YC + 7.5, 1);
  const finFixed = merge([fin.fixed(0, tR0, 1, 3, 20), fin.fixed(tR0, tR1, 0.70, 8, 20, false, false), fin.fixed(tR1, 4, 1, 3, 20, true, true)]);
  add(finFixed, finMat);
  const rc = fin.control(tR0 + 0.01, tR1 - 0.01, 0.70);
  const rudder = new THREE.Group(); rudder.position.copy(rc.origin); add(rc.geometry, finMat, rudder); body.add(rudder);
  rudder.name = 'rudder'; hinges.rudder = { axis: rc.axis, home: rc.origin.clone() };

  // --- engines
  const EY = YC - 1.93, EX = MAIN - 11.7, EZ = 5.75;
  const nac = lathe([[0.02, 1.02], [-0.06, 1.075], [-0.22, 1.135], [-0.6, 1.205], [-1.2, 1.245], [-1.9, 1.235], [-2.6, 1.165], [-3.2, 1.045], [-3.55, 0.955]], 72, { smooth: 40, squash: 0.045 });
  const lip = lathe([[-0.16, 0.945], [-0.05, 0.955], [0.015, 0.982], [0.035, 1.012], [0.02, 1.045], [-0.05, 1.088], [-0.16, 1.128]], 72, { smooth: 24, squash: 0.03 });
  // the lip profile runs from inside to outside, so its facing is fixed here
  const inletIn = lathe([[-0.12, 0.945], [-0.4, 0.945], [-0.8, 0.985], [-1.05, 1.0]], 64, { inside: true, smooth: 10 });
  const ductIn = lathe([[-1.35, 1.0], [-2.6, 0.99], [-3.55, 0.945]], 64, { inside: true, smooth: 8 });
  const core = lathe([[-1.35, 0.62], [-2.4, 0.70], [-3.2, 0.68], [-3.9, 0.56], [-4.55, 0.43]], 48, { smooth: 20 });
  const plug = lathe([[-4.2, 0.34], [-4.6, 0.30], [-5.0, 0.15], [-5.3, 0.012]], 32, { smooth: 14 });
  const ring = (x: number, r0: number, r1: number) => new THREE.RingGeometry(r0, r1, 48).rotateY(Math.PI / 2).translate(x, 0, 0);
  const spinner = lathe([[-0.42, 0.001], [-0.5, 0.075], [-0.7, 0.185], [-0.95, 0.275], [-1.06, 0.30]], 32, { smooth: 16 });
  const bladeGeo = (() => {
    const f = (r: number, c: number): V3 => {
      const k = (r - 0.27) / 0.72, ang = 0.42 + 0.78 * k, chord = 0.30 + 0.16 * Math.sin(Math.PI * Math.min(1, k * 0.8 + 0.12));
      const bow = 0.035 * Math.sin(Math.PI * c) * (1 - 0.4 * k), lean = 0.10 * Math.sin(Math.PI * k) - 0.09 * k * k;
      const x = (0.5 - c) * chord * Math.cos(ang) + bow * Math.sin(ang), t = (c - 0.5) * chord * Math.sin(ang) + bow * Math.cos(ang) + lean;
      const a = t / r;
      return [x, r * Math.cos(a), r * Math.sin(a)];
    };
    const g = surface(range(0.27, 0.985, 12), range(0, 1, 7), f, (u, v) => [u, v]);
    return merge(Array.from({ length: 18 }, (_, i) => g.clone().rotateX((i / 18) * Math.PI * 2)));
  })();
  const bladeEdge = (() => {
    const pts = range(0.3, 0.985, 12).map((r) => { const k = (r - 0.27) / 0.72, ang = 0.42 + 0.78 * k, chord = 0.30 + 0.16 * Math.sin(Math.PI * Math.min(1, k * 0.8 + 0.12)), lean = 0.10 * Math.sin(Math.PI * k) - 0.09 * k * k; const a = (-0.5 * chord * Math.sin(ang) + lean) / r; return new THREE.Vector3(0.5 * chord * Math.cos(ang) + 0.004, r * Math.cos(a), r * Math.sin(a)); });
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.008, 5);
    return merge(Array.from({ length: 18 }, (_, i) => g.clone().rotateX((i / 18) * Math.PI * 2)));
  })();
  const spiral = (() => { const pts = range(0, 1, 26).map((k) => { const x = -0.47 - 0.4 * k, r = 0.055 + 0.215 * k ** 0.8, a = k * 5.2; return new THREE.Vector3(x + 0.012, r * Math.cos(a), r * Math.sin(a)); }); return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.016, 5); })();
  for (const side of [1, -1] as const) {
    const e = new THREE.Group();
    e.position.set(EX, EY, EZ * side);
    e.rotation.z = 0.03;
    body.add(e);
    add(nac, cowl, e); const lm = add(lip, chrome, e); (lm.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    add(merge([inletIn, ductIn]), liner, e); add(merge([core, plug]), hot, e);
    add(merge([ring(-1.36, 0.25, 1.01), ring(-2.9, 0.6, 0.99)]), dark, e);
    // coloured band round the cowling
    add(lathe([[-1.55, 1.2475], [-1.72, 1.2465], [-1.9, 1.241]], 72, { squash: 0.045 }), accent, e);
    const fan = new THREE.Group(); fan.name = `fan ${side}`; e.add(fan);
    add(bladeGeo.clone().translate(-0.98, 0, 0), blade, fan); add(bladeEdge.clone().translate(-0.98, 0, 0), liner, fan);
    add(spinner, dark, fan); add(spiral, gearPaint, fan).castShadow = false;
    // strake on the inner side
    add(block(-1.4, 0.82, -0.98 * side, 1.1, 0.26, 0.025).applyMatrix4(new THREE.Matrix4()), cowl, e);
    // pylon: a slim body from the engine to the wing
    const py = surface(range(0, 1, 12), range(0, 1, 18), (u, v) => {
      const a = v * Math.PI * 2, xTop = MAIN - 14.3 + 0.2, len = 5.2;
      const yLow = EY + 0.95 + 0.05 * u, yTop = wing.point(wing.tAt(EZ), Math.max(0.01, Math.min(0.62, (u * len - 0.4) / 4.3)), -1)[1] + 0.12;
      const h = 0.5 - 0.5 * Math.cos(a), w = 0.21 * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.95)) ** 0.6 + 0.01;
      const front = Math.min(1, u * 5);
      return [xTop + 1.55 - u * len - (1 - h) * -0.6, yLow + (yTop * front + (yLow + 0.45) * (1 - front) - yLow) * h, EZ * side + Math.sin(a) * w];
    }, (u, v) => [u, v]);
    add(py, cowl);
  }

  // --- landing gear
  const wheel = (r: number, w: number) => {
    const tyre = lathe([[w / 2, r * 0.60], [w / 2 + 0.005, r * 0.78], [w * 0.44, r * 0.93], [w * 0.28, r * 0.99], [w * 0.2, r], [w * 0.185, r * 0.985], [w * 0.165, r * 0.985], [w * 0.15, r], [w * 0.03, r], [w * 0.015, r * 0.985], [-w * 0.015, r * 0.985], [-w * 0.03, r], [-w * 0.15, r], [-w * 0.165, r * 0.985], [-w * 0.185, r * 0.985], [-w * 0.2, r], [-w * 0.28, r * 0.99], [-w * 0.44, r * 0.93], [-w / 2 - 0.005, r * 0.78], [-w / 2, r * 0.60]], 48).rotateY(-Math.PI / 2);
    const rim = lathe([[w / 2 - 0.01, 0.001], [w / 2 - 0.01, r * 0.14], [w * 0.26, r * 0.2], [w * 0.22, r * 0.44], [w / 2 - 0.01, r * 0.56], [w / 2, r * 0.61]], 32).rotateY(-Math.PI / 2);
    const back = lathe([[-w / 2, r * 0.61], [-w / 2 + 0.02, r * 0.5], [-w * 0.2, r * 0.44], [-w * 0.2, 0.001]], 32).rotateY(-Math.PI / 2);
    const holes = merge(Array.from({ length: 9 }, (_, i) => new THREE.CylinderGeometry(r * 0.05, r * 0.05, 0.012, 10).rotateX(Math.PI / 2).translate(Math.cos((i / 9) * 6.283) * r * 0.33, Math.sin((i / 9) * 6.283) * r * 0.33, w * 0.235)));
    return { tyre, metal: merge([rim, back]), holes };
  };
  const mountWheel = (parent: THREE.Object3D, shape: ReturnType<typeof wheel>, z: number, y: number, out: 1 | -1) => {
    const g = new THREE.Group(); g.position.set(0, y, z); if (out < 0) g.scale.z = -1;
    if (out < 0) { const s = { tyre: mirrorZ(shape.tyre), metal: mirrorZ(shape.metal), holes: mirrorZ(shape.holes) }; g.scale.z = 1; add(s.tyre, rubber, g); add(s.metal, hub, g); add(s.holes, dark, g); } else { add(shape.tyre, rubber, g); add(shape.metal, hub, g); add(shape.holes, dark, g); }
    parent.add(g);
  };
  const mainWheel = wheel(0.585, 0.43), noseWheel = wheel(0.38, 0.225);
  for (const side of [1, -1] as const) {
    const leg = new THREE.Group();
    leg.position.set(0, 2.52, 3.795 * side); body.add(leg);
    const z = (v: number) => v * side;
    add(merge([
      rod([0, 0.1, 0], [0, -0.95, 0], 0.15), rod([0, -0.8, 0], [0, -1.02, 0], 0.175), rod([0, -1.935, -0.34], [0, -1.935, 0.34], 0.085),
      rod([0.02, -0.78, 0], [0.05, -0.02, z(-1.35)], 0.062), rod([0.02, -0.42, 0], [0.05, -0.4, z(-0.68)], 0.04),
      rod([-0.18, -1.0, 0], [-0.40, -1.42, 0], 0.045), rod([-0.40, -1.42, 0], [-0.12, -1.86, 0], 0.045),
      rod([0.17, 0.05, 0], [0.17, -0.85, 0], 0.028), rod([-0.14, 0.05, z(0.12)], [-0.14, -1.75, z(0.12)], 0.016),
    ]), gearPaint, leg);
    add(rod([0, -1.0, 0], [0, -1.94, 0], 0.105), chrome, leg);
    // door carried on the leg
    add(new THREE.BoxGeometry(0.86, 1.25, 0.035).translate(0.02, -0.55, z(0.34)), fairing, leg);
    mountWheel(leg, mainWheel, 0.465, -1.935, 1); mountWheel(leg, mainWheel, -0.465, -1.935, -1);
    leg.name = `gear ${side}`;
  }
  const noseLeg = new THREE.Group(), steer = new THREE.Group();
  noseLeg.position.set(MAIN - NOSE_GEAR, 2.15, 0); body.add(noseLeg);
  add(merge([rod([0, 0.1, 0], [0, -0.95, 0], 0.10), rod([0.02, -0.25, 0], [0.95, 0.25, 0], 0.05), block(0, -0.55, 0, 0.24, 0.22, 0.42), rod([0, -0.4, -0.2], [0, -0.4, 0.2], 0.05)]), gearPaint, noseLeg);
  noseLeg.add(steer);
  add(rod([0, -0.9, 0], [0, -1.76, 0], 0.062), chrome, steer);
  add(merge([rod([0, -1.77, -0.24], [0, -1.77, 0.24], 0.05), rod([-0.12, -0.95, 0], [-0.3, -1.32, 0], 0.03), rod([-0.3, -1.32, 0], [-0.07, -1.7, 0], 0.03)]), gearPaint, steer);
  mountWheel(steer, noseWheel, 0.25, -1.77, 1); mountWheel(steer, noseWheel, -0.25, -1.77, -1);
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(1.55, 0.62, 0.03).rotateX(s * -0.12).translate(0.45, -0.32, s * 0.36), cowl, noseLeg);
    add(new THREE.CylinderGeometry(0.11, 0.09, 0.1, 20).rotateZ(-Math.PI / 2).translate(0.15, -0.62, s * 0.15), glass, noseLeg);
  }
  noseLeg.name = 'gear 0'; steer.name = 'steer';
  // wheel wells
  add(new THREE.BoxGeometry(2.1, 0.03, 0.66).translate(MAIN - NOSE_GEAR + 0.35, YC + bottom(NOSE_GEAR) + 0.02, 0), dark);

  // --- small things that catch the eye
  const small: THREE.BufferGeometry[] = [];
  const blade2 = (s: number, up: boolean, h: number, c: number) => { const y = YC + (up ? top(s) : bottom(s) - 0.33 * bulge(s)); const q = up ? 1 : -1; const g = surface([0, 1], range(0, 2 * Math.PI, 12), (u, v) => [MAIN - s - c * 0.35 * u + Math.cos(v) * c * 0.5 * (1 - 0.35 * u), y + q * (u * h - 0.02), Math.sin(v) * 0.022], (u, v) => [u, v], up); small.push(g); };
  blade2(8.6, true, 0.36, 0.34); blade2(23.2, true, 0.36, 0.34); blade2(10.4, false, 0.32, 0.32); blade2(25.0, false, 0.3, 0.3);
  small.push(lathe([[1.1, 0.001], [0.8, 0.2], [0, 0.34], [-0.9, 0.26], [-1.7, 0.001]], 20, { smooth: 18 }).scale(1, 0.55, 1.5).translate(MAIN - 19.4, YC + 2.06, 0)); // satellite dome
  for (const s of [-1, 1]) { for (const [st, y] of [[2.75, -0.62], [2.95, -0.86]] as const) { const m = mid(st), a = Math.acos((y - m) / (m - bottom(st))); const p = bodyPoint(st, a * s); small.push(rod([p[0], p[1], p[2]], [p[0] + 0.02, p[1] - 0.01, p[2] + 0.12 * s], 0.014), rod([p[0] - 0.02, p[1] - 0.01, p[2] + 0.12 * s], [p[0] + 0.24, p[1] - 0.01, p[2] + 0.13 * s], 0.016, 0.009)); } }
  add(merge(small), cowl);
  // windscreen wipers
  const wip: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) { const a = bodyPoint(1.68, 0.34 * s), b = bodyPoint(2.28, 0.13 * s); wip.push(rod([a[0] + 0.015, a[1] + 0.02, a[2]], [b[0] + 0.015, b[1] + 0.025, b[2]], 0.011)); }
  add(merge(wip), dark);
  // light covers at the wing tips and wing roots
  const tipL = wing.point(tA1 + 0.5, 0.02, 1);

  // --- lamps
  const lp: number[] = [], lc: number[] = [], lw: number[] = [], ld: number[] = [];
  const lampAt = (p: V3, c: V3, w: number, d = 0) => { lp.push(...p); lc.push(...c); lw.push(w); ld.push(d); };
  lampAt([tipL[0], tipL[1], tipL[2] + 0.05], [0.05, 1, 0.35], 2.2); lampAt([tipL[0], tipL[1], -tipL[2] - 0.05], [1, 0.05, 0.03], 2.2);
  lampAt([MAIN - LEN - 0.3, YC + 1.3, 0], [1, 0.95, 0.85], 1.4);
  const rootL = wing.point(wing.tAt(2.5), 0.004, 1);
  lampAt([rootL[0] + 0.05, rootL[1], rootL[2]], [1, 0.95, 0.86], 16, 2); lampAt([rootL[0] + 0.05, rootL[1], -rootL[2]], [1, 0.95, 0.86], 16, 2);
  lampAt([MAIN - NOSE_GEAR + 0.22, 1.53, 0], [1, 0.95, 0.86], 12, 2);
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute('aCol', new THREE.Float32BufferAttribute(lc, 3));
  lg.setAttribute('aPow', new THREE.Float32BufferAttribute(lw, 1)); lg.setAttribute('aDir', new THREE.Float32BufferAttribute(ld, 1));
  const pts = new THREE.Points(lg);
  pts.name = 'lamps'; pts.frustumCulled = false; pts.renderOrder = 31; pts.userData.lamps = true;
  body.add(pts);

  mergeParts(body);
  let triangles = 0;
  body.traverse((o) => { if (o instanceof THREE.Mesh) { triangles += (o.geometry as THREE.BufferGeometry).index!.count / 3; if (o.material === glass) o.castShadow = false; } });
  return { body, hinges, triangles };
}

const MOVING = /^(flap|aileron|elevator|rudder|fan|gear|steer|lamps)/;
/** Joins all pieces that share a paint and move together, which cuts the number of draw calls. */
function mergeParts(body: THREE.Object3D) {
  body.updateMatrixWorld(true);
  const groups = new Map<THREE.Object3D, Map<THREE.Material, { geos: THREE.BufferGeometry[]; meshes: THREE.Mesh[] }>>();
  const inverse = new THREE.Matrix4();
  body.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    let owner: THREE.Object3D = o;
    while (owner !== body && !MOVING.test(owner.name)) owner = owner.parent!;
    const byMat = groups.get(owner) ?? groups.set(owner, new Map()).get(owner)!;
    const m = o.material as THREE.Material;
    const e = byMat.get(m) ?? byMat.set(m, { geos: [], meshes: [] }).get(m)!;
    inverse.copy(owner.matrixWorld).invert().multiply(o.matrixWorld);
    e.geos.push((o.geometry as THREE.BufferGeometry).clone().applyMatrix4(inverse));
    e.meshes.push(o);
  });
  for (const [owner, byMat] of groups) for (const [m, { geos, meshes }] of byMat) {
    for (const x of meshes) x.removeFromParent();
    const mesh = new THREE.Mesh(merge(geos), m);
    mesh.castShadow = mesh.receiveShadow = true;
    owner.add(mesh);
  }
  // drop groups left empty
  const empty: THREE.Object3D[] = [];
  body.traverse((o) => { if (o !== body && o.type === 'Group' && !o.children.length && !MOVING.test(o.name)) empty.push(o); });
  for (const o of empty) o.removeFromParent();
}

export function createNarrowbody(livery: Livery = LIVERIES.aerosketch!): Aircraft {
  const kit = kits.get(livery) ?? kits.set(livery, buildKit(livery)).get(livery)!;
  const root = new THREE.Group();
  const body = kit.body.clone(true);
  root.add(body);
  const named = (prefix: string) => { const out: THREE.Object3D[] = []; body.traverse((o) => { if (o.name.startsWith(prefix)) out.push(o); }); return out; };
  const flaps = named('flap'), ailerons = named('aileron'), elevators = named('elevator'), rudder = named('rudder')[0]!, fans = named('fan'), legs = named('gear'), steer = named('steer')[0]!;

  const lamps: Record<string, THREE.IUniform> = { uLamp: { value: 1 }, uPxScale: { value: 1 }, uLanding: { value: 0 } };
  const lm = lampMaterial(lamps);
  // landing lights shine forwards, along the aircraft's own axis
  lm.vertexShader = lm.vertexShader.replace('attribute vec3 aCol;', 'uniform float uLanding; attribute vec3 aCol;')
    .replace('float face = aDir == 0.0 ? 1.0 : smoothstep(-0.02, 0.45, -to.x * aDir);', 'float face = aDir < 1.0 ? 1.0 : uLanding * pow(max(dot(to, normalize(mat3(modelMatrix) * vec3(1.0, -0.05, 0.0))), 0.0), 14.0);');
  (named('lamps')[0] as THREE.Points).material = lm;

  const pose: AircraftPose = { ...PARKED };
  const shift = new THREE.Vector3();
  const turn = (o: THREE.Object3D, angle: number) => o.quaternion.setFromAxisAngle(kit.hinges[o.name]!.axis, angle);
  const setPose = (p: Partial<AircraftPose>) => {
    Object.assign(pose, p);
    for (const f of flaps) { turn(f, pose.flaps * THREE.MathUtils.degToRad(35)); f.position.copy(kit.hinges[f.name]!.home).add(shift.set(-0.62 * pose.flaps, -0.13 * pose.flaps, 0)); }
    for (const f of ailerons) turn(f, (f.name.endsWith('-1') ? -1 : 1) * pose.aileron * 0.35 + pose.flaps * 0.08);
    for (const f of elevators) turn(f, -pose.elevator * 0.4);
    turn(rudder, pose.rudder * 0.4);
    for (const leg of legs) {
      const side = Number(leg.name.slice(5)), k = 1 - pose.gear;
      leg.visible = pose.gear > 0.02;
      leg.rotation.set(side * k * 1.5, 0, side === 0 ? k * 1.75 : 0);
    }
    steer.rotation.y = pose.steer;
    lamps.uLamp!.value = pose.lights; lamps.uLanding!.value = pose.landing;
  };
  setPose({});
  return {
    root, body, pose, setPose, lamps, triangles: kit.triangles,
    update(dt) { for (const f of fans) f.rotation.x += pose.fan * dt * 60; },
  };
}

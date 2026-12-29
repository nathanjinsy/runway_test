import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { View } from './view';
import { atmospheric } from './atmosphere';

/**
 * Vehicles, jet bridges, masts and signs are built from simple solids that carry their own colour, so that each whole
 * object needs a single draw call.
 */
export interface Finish {
  /** 0 = mirror, 1 = dull. */
  rough?: number; metal?: number;
  /** Shines by itself, more at night. */
  glow?: number;
  /** 1 = takes the colour given to each copy. */
  tint?: number;
}

/** Collects coloured pieces of one object. */
export class Shape {
  private list: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, f: Finish = {}): this {
    const n = g.attributes.position!.count, c = new THREE.Color(color), col = new Float32Array(n * 3), fin = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { col.set([c.r, c.g, c.b], i * 3); fin.set([f.rough ?? 0.5, f.metal ?? 0, f.glow ?? 0, f.tint ?? 0], i * 4); }
    const out = g.index ? g : g.clone();
    if (!out.index) out.setIndex([...Array(n).keys()]);
    for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal') out.deleteAttribute(k);
    out.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.setAttribute('aFin', new THREE.BufferAttribute(fin, 4));
    this.list.push(out);
    return this;
  }
  /** Adds everything from another shape, moved by a matrix. */
  put(s: Shape, m: THREE.Matrix4): this { for (const g of s.list) this.list.push(g.clone().applyMatrix4(m)); return this; }
  build(): THREE.BufferGeometry { const g = mergeGeometries(this.list)!; g.computeBoundingSphere(); return g; }
  get empty() { return !this.list.length; }
}

/** A box given by its middle and size, with chamfered edges that catch the light. */
export function box(x: number, y: number, z: number, sx: number, sy: number, sz: number, bevel = Math.min(sx, sy, sz) * 0.08): THREE.BufferGeometry {
  if (bevel <= 0) return new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
  const h = [sx / 2, sy / 2, sz / 2], b = Math.min(bevel, h[0]! * 0.9, h[1]! * 0.9, h[2]! * 0.9), pos: number[] = [], nor: number[] = [], idx: number[] = [];
  const face = (pts: number[][], n: number[]) => { const k = pos.length / 3, l = Math.hypot(...(n as [number, number, number])); for (const p of pts) { pos.push(p[0]! + x, p[1]! + y, p[2]! + z); nor.push(n[0]! / l, n[1]! / l, n[2]! / l); } for (let i = 1; i < pts.length - 1; i++) idx.push(k, k + i, k + i + 1); };
  const turn = (pts: number[][], n: number[]) => { const [p, q, r] = pts as [number[], number[], number[]], u = [q[0]! - p[0]!, q[1]! - p[1]!, q[2]! - p[2]!], v = [r[0]! - p[0]!, r[1]! - p[1]!, r[2]! - p[2]!]; const d = (u[1]! * v[2]! - u[2]! * v[1]!) * n[0]! + (u[2]! * v[0]! - u[0]! * v[2]!) * n[1]! + (u[0]! * v[1]! - u[1]! * v[0]!) * n[2]!; face(d < 0 ? pts.reverse() : pts, n); };
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
    const c = (a + 1) % 3, d = (a + 2) % 3, n = [0, 0, 0]; n[a] = s;
    const at = (p: number, q: number) => { const o = [0, 0, 0]; o[a] = s * h[a]!; o[c] = p * (h[c]! - b); o[d] = q * (h[d]! - b); return o; };
    turn([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], n);
    // the sloping strip to the next side
    for (const t of [-1, 1]) {
      const m = [0, 0, 0]; m[a] = s; m[c] = t;
      const e = (first: boolean, q: number) => { const o = [0, 0, 0]; o[a] = s * (first ? h[a]! : h[a]! - b); o[c] = t * (first ? h[c]! - b : h[c]!); o[d] = q * (h[d]! - b); return o; };
      turn([e(true, -1), e(true, 1), e(false, 1), e(false, -1)], m);
    }
  }
  for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) turn([[i * h[0]!, j * (h[1]! - b), k * (h[2]! - b)], [i * (h[0]! - b), j * h[1]!, k * (h[2]! - b)], [i * (h[0]! - b), j * (h[1]! - b), k * h[2]!]], [i, j, k]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

/** A side view, given as points [x, y] going round, made `width` thick. Flat faces with sharp edges. */
export function prism(points: readonly (readonly [number, number])[], width: number, z = 0): THREE.BufferGeometry {
  const s = new THREE.Shape(points.map((p) => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false, steps: 1 }).translate(0, 0, z - width / 2);
  g.computeVertexNormals();
  return g;
}
/** A round post or bar between two points. */
export function bar(a: readonly [number, number, number], b: readonly [number, number, number], r: number, seg = 8, r1 = r): THREE.BufferGeometry {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), g = new THREE.CylinderGeometry(r1, r, d.length(), seg, 1, seg < 6);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  return g.translate(A.x + d.x / 2, A.y + d.y / 2, A.z + d.z / 2);
}

export const glowAt = { value: 1 };
/** How strongly things that shine by themselves do so; set with the time of day. */
export const setGlow = (k: number) => { glowAt.value = k; };

/** The one material for every coloured solid. */
export function partsMaterial(extra?: Parameters<typeof atmospheric>[1], key = 'parts', opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return atmospheric(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, ...opts }), (s) => {
    s.uniforms.uGlow = glowAt;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFin; attribute vec3 aTint; varying vec4 vFin; varying vec3 vTint;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFin = aFin; vTint = aTint;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlow; varying vec4 vFin; varying vec3 vTint;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), vTint, vFin.w);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFin.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFin.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vFin.z * uGlow;');
    extra?.(s);
  }, key);
}

interface Kind { near: THREE.InstancedMesh; far: THREE.InstancedMesh | null; size: number; at: Float32Array; tint: Float32Array; count: number }
const M = new THREE.Matrix4(), WHITE = new THREE.Color(1, 1, 1);

/** Many copies of a few objects. Each frame the wanted copies are listed again; far ones use the simple version. */
export class Fleet {
  readonly group = new THREE.Group();
  private kinds = new Map<string, Kind>();
  constructor(private readonly material: THREE.Material, private readonly scale = 1) {}

  define(name: string, near: Shape, far: Shape | null, most: number, shadow = true) {
    const make = (s: Shape) => {
      const g = s.build(), m = new THREE.InstancedMesh(g, this.material, most);
      g.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(most * 3).fill(1), 3));
      m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; m.count = 0;
      this.group.add(m);
      return m;
    };
    const n = make(near);
    this.kinds.set(name, { near: n, far: far && make(far), size: n.geometry.boundingSphere!.radius * 2 * this.scale, at: new Float32Array(most * 16), tint: new Float32Array(most * 3), count: 0 });
  }
  clear() { for (const k of this.kinds.values()) k.count = 0; }
  /** Asks for one copy this frame. */
  put(name: string, m: THREE.Matrix4, tint: THREE.Color = WHITE) {
    const k = this.kinds.get(name)!;
    if ((k.count + 1) * 16 > k.at.length) return;
    m.toArray(k.at, k.count * 16); tint.toArray(k.tint, k.count * 3); k.count++;
  }
  /** Places a copy on the ground plan. */
  set(name: string, x: number, y: number, z: number, heading: number, pitch = 0, tint?: THREE.Color) {
    M.makeRotationY(-heading);
    if (pitch) M.multiply(P.makeRotationZ(pitch));
    M.scale(S.setScalar(this.scale)).setPosition(x, y, z);
    this.put(name, M, tint);
  }
  /** Decides what is worth drawing from here. `pixel` is the size of a pixel one metre away; `view` leaves out what is not in the picture. */
  show(cam: THREE.Vector3, pixel: number, nearPx = 34, leastPx = 1.2, view?: View) {
    for (const k of this.kinds.values()) {
      let a = 0, b = 0;
      const na = k.near.instanceMatrix.array as Float32Array, nt = (k.near.geometry.attributes.aTint as THREE.InstancedBufferAttribute).array as Float32Array;
      const fa = k.far?.instanceMatrix.array as Float32Array | undefined, ft = (k.far?.geometry.attributes.aTint as THREE.InstancedBufferAttribute | undefined)?.array as Float32Array | undefined;
      for (let i = 0; i < k.count; i++) {
        const o = i * 16, d = Math.hypot(k.at[o + 12]! - cam.x, k.at[o + 13]! - cam.y, k.at[o + 14]! - cam.z), px = k.size / (Math.max(1, d) * pixel);
        if (px < leastPx || (view && !view.sees(k.at[o + 12]!, k.at[o + 14]!, k.size + 45, k.at[o + 13]!))) continue; // 45 m: long shadows at sunset
        if (!fa || px > nearPx) { na.set(k.at.subarray(o, o + 16), a * 16); nt.set(k.tint.subarray(i * 3, i * 3 + 3), a * 3); a++; } else { fa.set(k.at.subarray(o, o + 16), b * 16); ft!.set(k.tint.subarray(i * 3, i * 3 + 3), b * 3); b++; }
      }
      for (const [m, n] of [[k.near, a], [k.far, b]] as const) if (m) {
        m.count = n; m.visible = n > 0;
        if (!n) continue;
        // only the copies in use go to the graphics chip
        for (const [q, each] of [[m.instanceMatrix, 16], [m.geometry.attributes.aTint as THREE.InstancedBufferAttribute, 3]] as const) { q.clearUpdateRanges(); q.addUpdateRange(0, n * each); q.needsUpdate = true; }
      }
    }
  }
}
const P = new THREE.Matrix4(), S = new THREE.Vector3();

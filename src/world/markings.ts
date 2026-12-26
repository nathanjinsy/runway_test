import * as THREE from 'three';
import { BEAMS_GLSL, atmospheric } from './atmosphere';
import type { Palette } from './palette';
import { roundedPath, type P2 } from '../sim/path';
import {
  CAR_PARKS, CHEVRON, HOLDS, ROADS, RUNUPS, RUNWAYS, RUNWAY_WIDTH, STANDS, TAXIWAYS, TAXI_WIDTH, TURN_PADS, UNPAINTED, Z_LANE, papiX, taxiPath, type Runway,
} from '../sim/layout';

/** Paint colours are looked up by index so that a palette change does not rebuild geometry. */
const enum Ink { White, Taxi, Stand, Chevron, Black, Red }

class PaintBuilder {
  pos: number[] = [];
  off: number[] = []; // direction to widen in, and the half width
  ink: number[] = [];
  uv: number[] = [];
  idx: number[] = [];

  private vert(x: number, z: number, nx: number, nz: number, hw: number, ink: number, u = -1, v = -1) {
    this.pos.push(x, 0, z); this.off.push(nx, nz, hw); this.ink.push(ink); this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }
  /** A painted line along a polyline. It never gets thinner than a set number of pixels. */
  line(pts: readonly (readonly [number, number])[], width: number, ink: Ink, closed = false) {
    const hw = width / 2;
    let a = -1, b = -1;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = pts[i]!, q0 = pts[i - 1] ?? (closed ? pts[n - 2]! : p), q1 = pts[i + 1] ?? (closed ? pts[1]! : p);
      const dx = q1[0] - q0[0], dz = q1[1] - q0[1], l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l, nz = dx / l;
      const c = this.vert(p[0], p[1], nx, nz, hw, ink), d = this.vert(p[0], p[1], -nx, -nz, hw, ink);
      if (a >= 0) this.idx.push(a, c, b, b, c, d);
      a = c; b = d;
    }
  }
  dashes(x0: number, z0: number, x1: number, z1: number, width: number, on: number, gap: number, ink: Ink) {
    const l = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / l, uz = (z1 - z0) / l;
    for (let s = 0; s < l; s += on + gap) {
      const e = Math.min(l, s + on);
      this.line([[x0 + ux * s, z0 + uz * s], [x0 + ux * e, z0 + uz * e]], width, ink);
    }
  }
  poly(points: readonly (readonly [number, number])[], ink: Ink) {
    const ids = points.map((p) => this.vert(p[0], p[1], 0, 0, 0, ink));
    for (let i = 1; i < ids.length - 1; i++) this.idx.push(ids[0]!, ids[i]!, ids[i + 1]!);
  }
  rect(x0: number, z0: number, x1: number, z1: number, ink: Ink) {
    this.poly([[x0, z0], [x0, z1], [x1, z1], [x1, z0]], ink);
  }
  /** One character from the atlas. `dir` is the travel direction that reads it upright: 1 = moving right. */
  glyph(ch: string, x: number, z: number, along: number, across: number, dir: 1 | -1) {
    const i = GLYPHS.indexOf(ch);
    const u0 = i / GLYPHS.length, u1 = (i + 1) / GLYPHS.length;
    // moving right: the top of the character points right, its right-hand side points to +Z
    const c = (a: number, s: number, u: number, v: number) => this.vert(x + a * along * 0.5 * dir, z + s * across * 0.5 * dir, 0, 0, 0, Ink.White, u, v);
    const bl = c(-1, -1, u0, 0), br = c(-1, 1, u1, 0), tr = c(1, 1, u1, 1), tl = c(1, -1, u0, 1);
    this.idx.push(bl, br, tr, bl, tr, tl);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(this.pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('aOff', new THREE.Float32BufferAttribute(this.off, 3));
    g.setAttribute('aInk', new THREE.Float32BufferAttribute(this.ink, 1));
    g.setAttribute('aGlyph', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}

const GLYPHS = '0123456789LCR';
function glyphAtlas(): THREE.CanvasTexture {
  const w = 128, h = 256;
  const c = document.createElement('canvas');
  c.width = w * GLYPHS.length; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, h);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = '900 200px "Arial Narrow", "Bahnschrift", Arial, sans-serif';
  [...GLYPHS].forEach((ch, i) => {
    const m = g.measureText(ch);
    g.save();
    g.translate(w * (i + 0.5), h - 8);
    g.scale((w * 0.8) / m.width, (h - 16) / m.actualBoundingBoxAscent);
    g.fillText(ch, 0, 0);
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

function runway(p: PaintBuilder, r: Runway) {
  const hw = RUNWAY_WIDTH / 2, z = r.z;
  const paleL = RUNUPS.find((q) => q.runway === r.id && q.x0 < 0);
  const start = r.id === 3 ? CHEVRON.x1 : r.x0;
  // edges
  for (const s of [-1, 1]) p.line([[start, z + s * (hw - 1)], [r.x1, z + s * (hw - 1)]], 0.95, Ink.White);
  for (const [t, dir, name, end] of [[r.thresholdL, 1, r.nameL, start], [r.thresholdR, -1, r.nameR, r.x1]] as const) {
    // threshold bar and piano keys
    p.rect(Math.min(t, t - dir * 2.6), z - hw + 1.5, Math.max(t, t - dir * 2.6), z + hw - 1.5, Ink.White);
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) {
      const c = z + s * (4.2 + i * 3.35), x = t + dir * 7;
      p.rect(Math.min(x, x + dir * 42), c - 0.95, Math.max(x, x + dir * 42), c + 0.95, Ink.White);
    }
    // number, then letter
    const nx = t + dir * 88;
    p.glyph(name[0]!, nx, z - 5.6 * dir, 23, 9.2, dir);
    p.glyph(name[1]!, nx, z + 5.6 * dir, 23, 9.2, dir);
    p.glyph(name[2]!, t + dir * 63, z, 19, 8.6, dir);
    // touchdown marks
    // the aiming point starts level with the PAPI lights; touchdown marks closer than 50 m to it are left out
    const aim = (papiX(r.id, dir) - t) * dir;
    for (const [d, bars] of [[150, 3], [300, 3], [450, 2], [600, 1]] as const) if (Math.abs(d - aim) > 50) for (let b = 0; b < bars; b++) for (const s of [-1, 1]) {
      const x = t + dir * d, c = z + s * (10.85 + b * 4.1);
      p.rect(Math.min(x, x + dir * 24), c - 1.35, Math.max(x, x + dir * 24), c + 1.35, Ink.White);
    }
    // aiming point
    for (const s of [-1, 1]) {
      const x = t + dir * aim, c = z + s * 14.1;
      p.rect(Math.min(x, x + dir * 52), c - 4.6, Math.max(x, x + dir * 52), c + 4.6, Ink.White);
    }
    // arrows before the threshold, as drawn
    const room = Math.abs(t - end);
    const count = Math.max(1, Math.round(room / 85));
    for (let i = 0; i < count; i++) {
      const tip = t - dir * (16 + i * (room / count));
      const tail = tip - dir * Math.min(46, room / count - 26);
      p.rect(Math.min(tail, tip - dir * 13), z - 0.75, Math.max(tail, tip - dir * 13), z + 0.75, Ink.White);
      const q: [number, number][] = [[tip, z], [tip - dir * 15, z - 5.2], [tip - dir * 12, z], [tip - dir * 15, z + 5.2]];
      p.poly([q[0]!, q[1]!, q[2]!], Ink.White);
      p.poly([q[0]!, q[2]!, q[3]!], Ink.White);
    }
  }
  p.dashes(r.thresholdL + 116, z, r.thresholdR - 116, z, 1.0, 32, 22, Ink.White);
  if (paleL) p.rect(paleL.x1 - 0.6, z - hw + 1.5, paleL.x1 + 0.6, z + hw - 1.5, Ink.White);
}

export interface Markings { mesh: THREE.Mesh; setPalette(p: Palette): void; uniforms: Record<string, THREE.IUniform> }

export function createMarkings(noise: THREE.Texture): Markings {
  const p = new PaintBuilder();
  // dark outline first, colour on top
  const lines = TAXIWAYS.filter((t) => !UNPAINTED.has(t.id)).map(taxiPath);
  const circles = TURN_PADS.map((t) => Array.from({ length: 65 }, (_, k) => [t.x + Math.cos((k / 32) * Math.PI) * t.r, t.z + Math.sin((k / 32) * Math.PI) * t.r] as const));
  for (const l of lines) p.line(l, 1.25, Ink.Black);
  for (const c of circles) p.line(c, 1.25, Ink.Black, true);
  for (const l of lines) p.line(l, 0.62, Ink.Taxi);
  for (const c of circles) p.line(c, 0.62, Ink.Taxi, true);
  for (const t of TURN_PADS) {
    p.line([[t.x - 7, t.z], [t.x + 7, t.z]], 0.62, Ink.Taxi);
    p.line([[t.x, t.z - 7], [t.x, t.z + 7]], 0.62, Ink.Taxi);
    const [x0, z0, x1, z1] = t.box;
    p.line([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], 0.35, Ink.White);
  }
  for (const s of STANDS) {
    p.line([[s.x, Z_LANE], [s.x, s.stopZ]], 0.55, Ink.Stand);
    p.line([[s.x - 9, s.stopZ], [s.x + 9, s.stopZ]], 0.7, Ink.Stand);
    // parking box
    const w = 27;
    for (const k of [-1, 1]) p.dashes(s.x + k * w, s.stopZ - 4, s.x + k * w, s.stopZ + 62, 0.25, 2.4, 1.4, Ink.Red);
    p.line([[s.x - w, s.stopZ - 6], [s.x + w, s.stopZ - 6]], 0.25, Ink.Red);
  }
  // where the ground crew's vehicles wait, beside every stand
  for (const s of STANDS) {
    const cargo = s.kind === 'cargo', z0 = cargo ? -675 : -670, z1 = cargo ? -630 : -601;
    for (const [a, b, c, d] of [[43.5, z0, 62.5, z1], ...(cargo ? [[-62.5, -692, -43.5, -672]] : [[-62.5, -640, -43.5, -626]])] as const) {
      p.line([[s.x + a!, b!], [s.x + c!, b!], [s.x + c!, d!], [s.x + a!, d!], [s.x + a!, b!]], 0.2, Ink.White);
      for (let k = 0; k < (d! - b!) - 4; k += 9) p.line([[s.x + a!, b! + k + 4], [s.x + a! + 4, b! + k]], 0.12, Ink.White);
    }
  }
  // service road in front of the buildings, with a zebra at every walkway
  for (const z of [-712, -698.5]) p.line([[-700, z], [700, z]], 0.22, Ink.White);
  p.dashes(-700, -705.2, 700, -705.2, 0.18, 4, 4, Ink.White);
  for (const s of STANDS) if (s.kind === 'passenger') for (let k = 0; k < 6; k++) p.rect(s.x - 44 + k * 1.3, -711, s.x - 43.4 + k * 1.3, -699.5, Ink.White);
  // public roads and car parks
  for (const r of ROADS) {
    const path = roundedPath(r.corners), off = (d: number) => path.map((q, i): P2 => { const a = path[Math.max(0, i - 1)]!, b = path[Math.min(path.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [q[0] - ((b[1] - a[1]) / l) * d, q[1] + ((b[0] - a[0]) / l) * d]; });
    for (const e of [-1, 1]) p.line(off(e * (r.width / 2 - 0.6)), 0.16, Ink.White);
    let on = true, left = 3;
    for (let i = 1; i < path.length; i++) { // dashes along the middle
      let [x, z] = path[i - 1]!; const [ex, ez] = path[i]!; let l = Math.hypot(ex - x, ez - z); const ux = (ex - x) / l, uz = (ez - z) / l;
      while (l > 0) { const t = Math.min(l, left); if (on) p.line([[x, z], [x + ux * t, z + uz * t]], 0.16, Ink.White); x += ux * t; z += uz * t; l -= t; left -= t; if (left <= 0) { on = !on; left = on ? 3 : 6; } }
    }
  }
  for (const [x0, z0, x1, z1] of CAR_PARKS) for (let z = z0; z < z1 - 8; z += 16.2) for (let x = x0; x <= x1; x += 2.7) p.line([[x, z], [x, z + 10.4]], 0.1, Ink.White);
  for (const h of HOLDS) {
    const c = Math.cos(h.a), s = Math.sin(h.a);
    const half = (h.half ?? TAXI_WIDTH / 2) - 1.5;
    const at = (along: number, across: number): [number, number] => [h.x + c * along - s * across, h.z + s * along + c * across];
    for (const [d, dashed] of [[-1.5, false], [-0.5, false], [0.5, true], [1.5, true]] as const) {
      const a = at(d, -half), b = at(d, half);
      if (dashed) p.dashes(a[0], a[1], b[0], b[1], 0.42, 1.5, 1.1, Ink.Stand);
      else p.line([a, b], 0.42, Ink.Stand);
    }
  }
  for (const r of RUNWAYS) runway(p, r);
  // chevrons on the left end of runway 3
  const r3 = RUNWAYS[2]!, hw = RUNWAY_WIDTH / 2 - 2;
  for (let x = CHEVRON.x0 - 16; x < CHEVRON.x1 - 6; x += 24) {
    for (const s of [-1, 1]) {
      const cx0 = Math.max(CHEVRON.x0 + 1, x), t = (cx0 - x) / 34;
      p.poly([[x + 34, r3.z], [x + 40, r3.z], [cx0 + 6, r3.z + s * hw * (1 - t)], [cx0, r3.z + s * hw * (1 - t)]].map(([a, b]) => [Math.min(a!, CHEVRON.x1 - 3), b!] as [number, number]), Ink.Chevron);
    }
  }
  p.rect(CHEVRON.x1 - 3, r3.z - hw, CHEVRON.x1 - 1, r3.z + hw, Ink.White);

  const uniforms: Record<string, THREE.IUniform> = {
    uInk: { value: Array.from({ length: 6 }, () => new THREE.Color()) },
    uGlyphs: { value: glyphAtlas() }, uNoise: { value: noise },
    uMinPx: { value: 1.1 }, uFade: { value: 0.32 }, uPxScale: { value: 1 }, uWet: { value: 0 }, uOrtho: { value: 0 },
  };
  const mat = atmospheric(new THREE.MeshStandardMaterial({ roughness: 0.62, transparent: true, depthWrite: false, side: THREE.DoubleSide }), (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec3 aOff; attribute float aInk; attribute vec2 aGlyph; uniform float uMinPx, uPxScale, uFade; uniform vec3 uInk[6];
varying vec3 vInk; varying vec3 vGly; varying vec2 vW; varying float vCov;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{ float w = (projectionMatrix * modelViewMatrix * vec4(transformed, 1.0)).w; float px = max(w, 0.0) * uPxScale;
  float hw = aOff.z; int k = int(aInk + 0.5);
  // only the coloured line is kept wide in the distance; its dark outline fades away
  float want = hw > 0.0 ? max(hw, 0.5 * uMinPx * px * (k == 4 ? 0.6 : 1.0)) : 0.0;
  transformed.xz += aOff.xy * want; vCov = hw > 0.0 ? pow(hw / want, k == 4 ? 2.2 : uFade) : 1.0;
   vInk = uInk[k]; vGly = vec3(aGlyph, step(0.0, aGlyph.x)); vW = transformed.xz; }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
${BEAMS_GLSL}
uniform sampler2D uGlyphs, uNoise; uniform float uWet; varying vec3 vInk; varying vec3 vGly; varying vec2 vW; varying float vCov;`)
      .replace('#include <map_fragment>', `
  float a = vCov;
  if (vGly.z > 0.5) { float g = texture2D(uGlyphs, vGly.xy).r; float e = fwidth(g); a *= smoothstep(0.5 - max(e, 0.08), 0.5 + max(e, 0.08), g); }
  vec4 n1 = texture2D(uNoise, vW / 2.7), n2 = texture2D(uNoise, vW / 41.0);
  float wear = smoothstep(0.30, 0.52, n1.x * 0.6 + n2.y * 0.55);
  a *= mix(0.52, 0.97, wear);
  diffuseColor = vec4(vInk * (0.84 + 0.3 * n1.y), a);
  diffuseColor.rgb *= mix(1.0, 0.82, uWet);`)
      .replace('#include <lights_fragment_end>', 'if (uBeamOn > 0.5) irradiance += uFloodColor * vec3(1.0, 1.08, 1.25) * beams(vW);\n#include <lights_fragment_end>')
      // paint always faces up, whichever way its outline was drawn
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);');
  }, 'paint');
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1;
  mat.polygonOffsetUnits = -2;
  const mesh = new THREE.Mesh(p.build(), mat);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = 11;
  return {
    mesh, uniforms,
    setPalette(q) {
      const ink = uniforms.uInk!.value as THREE.Color[];
      ink[Ink.White]!.copy(q.white); ink[Ink.Taxi]!.copy(q.taxiLine); ink[Ink.Stand]!.copy(q.standLine);
      ink[Ink.Chevron]!.copy(q.chevron); ink[Ink.Black]!.setRGB(0.035, 0.035, 0.037); ink[Ink.Red]!.setRGB(0.42, 0.05, 0.04);
    },
  };
}

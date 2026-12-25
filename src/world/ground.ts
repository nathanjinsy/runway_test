import * as THREE from 'three';
import { BEAMS_GLSL, atmospheric, flatSky, shared } from './atmosphere';
import { AIRPORT } from './country';
import type { Palette } from './palette';
import { roundedPath } from '../sim/path';
import {
  AREAS, CHEVRON, ISLANDS, ROADS, LOOP_ISLAND, MAP_RECT, RUNUPS, RUNWAYS, RUNWAY_SHOULDER, RUNWAY_WIDTH, STANDS, papiX,
  TAXIWAYS, TAXI_WIDTH, TURN_PADS, UNPAINTED, Z_LANE, taxiPath, type Pavement,
} from '../sim/layout';

const MAP_W = 2560;
const MAP_H = 1920;
const FAR = 60;

/** Layers of the photographed materials, in shader order. */
const LAYERS = ['aerial_asphalt_01', 'asphalt_04', 'clean_asphalt', 'granular_concrete', 'concrete_floor_02', 'leafy_grass', 'rocky_terrain_02'];
const LAYER_SIZE = 1024;

interface Prim { ch: number; ax: number; az: number; bx: number; bz: number; hw: number; hh: number; r: number }

/** Draws signed distances (metres, negative inside) for every paved shape into one picture. */
function distanceMap(renderer: THREE.WebGLRenderer, add: Prim[], cut: Prim[]): THREE.WebGLRenderTarget {
  const rt = new THREE.WebGLRenderTarget(MAP_W, MAP_H, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const [x0, z0, x1, z1] = MAP_RECT;
  const cam = new THREE.OrthographicCamera(x0, x1, -z0, -z1, -10, 10);
  const build = (prims: Prim[], negate: boolean) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = prims.length;
    const seg = new Float32Array(prims.length * 4), size = new Float32Array(prims.length * 4);
    prims.forEach((p, i) => { seg.set([p.ax, p.az, p.bx, p.bz], i * 4); size.set([p.hw, p.hh, p.r, p.ch], i * 4); });
    g.setAttribute('aSeg', new THREE.InstancedBufferAttribute(seg, 4));
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 4));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending,
      blendEquation: negate ? THREE.MaxEquation : THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `
        attribute vec4 aSeg, aSize; varying vec2 vP; varying vec4 vSeg, vSize;
        void main() {
          vec2 a = aSeg.xy, b = aSeg.zw, c = (a + b) * 0.5, d = b - a; float l = length(d);
          vec2 u = l > 1e-4 ? d / l : vec2(1.0, 0.0), n = vec2(-u.y, u.x);
          float e = ${FAR.toFixed(1)};
          vP = c + u * position.x * (l * 0.5 + aSize.y + e) + n * position.y * (aSize.x + e);
          vSeg = aSeg; vSize = aSize;
          gl_Position = projectionMatrix * vec4(vP.x, -vP.y, 0.0, 1.0);
        }`,
      // hh < 0: a round-ended strip. hh >= 0: a box along a-b, reaching hh beyond both points, corner radius r.
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying vec4 vSeg, vSize;
        void main() {
          vec2 a = vSeg.xy, b = vSeg.zw; float d;
          vec2 ba = b - a; float l = length(ba); vec2 u = l > 1e-4 ? ba / l : vec2(1.0, 0.0);
          if (vSize.y < 0.0) { float h = clamp(dot(vP - a, u), 0.0, l); d = length(vP - a - u * h) - vSize.x; }
          else { vec2 q = vP - (a + b) * 0.5; q = abs(vec2(dot(q, u), dot(q, vec2(-u.y, u.x)))) - vec2(l * 0.5 + vSize.y, vSize.x) + vSize.z;
                 d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - vSize.z; }
          ${negate ? 'd = -d; vec4 o = vec4(-1000.0);' : 'vec4 o = vec4(1000.0);'}
          int c = int(vSize.w + 0.5);
          if (c == 0) o.r = d; else if (c == 1) o.g = d; else if (c == 2) o.b = d; else o.a = d;
          gl_FragColor = o;
        }`,
    }));
    m.frustumCulled = false;
    return m;
  };
  const scene = new THREE.Scene();
  const prev = renderer.getRenderTarget();
  const auto = renderer.autoClear;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(new THREE.Color(FAR, FAR, FAR), FAR);
  // clear values above 1 need a direct GL clear
  const gl = renderer.getContext() as WebGL2RenderingContext;
  renderer.clear();
  gl.clearBufferfv(gl.COLOR, 0, [FAR, FAR, FAR, FAR]);
  renderer.autoClear = false;
  for (const [p, neg] of [[add, false], [cut, true]] as const) {
    if (!p.length) continue;
    const m = build(p, neg);
    scene.add(m);
    renderer.render(scene, cam);
    scene.remove(m);
    m.geometry.dispose();
    m.material.dispose();
  }
  renderer.setRenderTarget(prev);
  renderer.autoClear = auto;
  return rt;
}

const strip = (ch: number, pts: readonly (readonly [number, number])[], hw: number): Prim[] =>
  // the two end pieces are square, so that one pavement meets the next with a straight joint
  pts.slice(1).map((b, i) => ({ ch, ax: pts[i]![0], az: pts[i]![1], bx: b[0], bz: b[1], hw, hh: hw > 0 && (i === 0 || i === pts.length - 2) ? 0 : -1, r: 0 }));
const box = (ch: number, x0: number, z0: number, x1: number, z1: number, r = 0, angle = 0): Prim => {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2;
  const ux = Math.cos(angle), uz = Math.sin(angle);
  return { ch, ax: cx - ux * hx * 0.5, az: cz - uz * hx * 0.5, bx: cx + ux * hx * 0.5, bz: cz + uz * hx * 0.5, hw: (z1 - z0) / 2, hh: hx * 0.5, r };
};

function noiseTexture(): THREE.DataTexture {
  const n = 512;
  const data = new Uint8Array(n * n * 4);
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let c = 0; c < 4; c++) {
    const sum = new Float32Array(n * n);
    let amp = 1;
    for (const cells of [4, 8, 16, 32, 64, 128, 256]) {
      const g = new Float32Array(cells * cells).map(rnd);
      const s = cells / n;
      for (let y = 0; y < n; y++) {
        const fy = y * s, iy = Math.floor(fy), ty = fy - iy, wy = ty * ty * (3 - 2 * ty);
        for (let x = 0; x < n; x++) {
          const fx = x * s, ix = Math.floor(fx), tx = fx - ix, wx = tx * tx * (3 - 2 * tx);
          const i0 = ix % cells, i1 = (ix + 1) % cells, j0 = (iy % cells) * cells, j1 = ((iy + 1) % cells) * cells;
          const a = g[j0 + i0]! + (g[j0 + i1]! - g[j0 + i0]!) * wx;
          const b = g[j1 + i0]! + (g[j1 + i1]! - g[j1 + i0]!) * wx;
          sum[y * n + x]! += (a + (b - a) * wy) * amp;
        }
      }
      amp *= 0.55;
    }
    let lo = Infinity, hi = -Infinity;
    for (const v of sum) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < sum.length; i++) data[i * 4 + c] = ((sum[i]! - lo) / (hi - lo)) * 255;
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

async function materialArrays(base: string, aniso: number) {
  const n = LAYER_SIZE, layers = LAYERS.length;
  const col = new Uint8Array(n * n * 4 * layers), nor = new Uint8Array(n * n * 4 * layers);
  const means: THREE.Vector3[] = [];
  const lin = new Float32Array(256).map((_, i) => { const s = i / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  const pixels = async (url: string) => {
    const b = await createImageBitmap(await (await fetch(url)).blob(), { resizeWidth: n, resizeHeight: n, resizeQuality: 'high' });
    const c = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true })!;
    c.drawImage(b, 0, 0);
    b.close();
    return c.getImageData(0, 0, n, n).data;
  };
  await Promise.all(LAYERS.map(async (id, l) => {
    const [d, no, r] = await Promise.all(['diff', 'nor', 'rough'].map((k) => pixels(`${base}mat/${id}_${k}.jpg`)));
    const o = l * n * n * 4;
    let mr = 0, mg = 0, mb = 0;
    for (let i = 0; i < n * n * 4; i += 4) {
      col[o + i] = d![i]!; col[o + i + 1] = d![i + 1]!; col[o + i + 2] = d![i + 2]!; col[o + i + 3] = r![i]!;
      nor[o + i] = no![i]!; nor[o + i + 1] = no![i + 1]!; nor[o + i + 2] = no![i + 2]!; nor[o + i + 3] = 255;
      mr += lin[d![i]!]!; mg += lin[d![i + 1]!]!; mb += lin[d![i + 2]!]!;
    }
    means[l] = new THREE.Vector3(mr, mg, mb).divideScalar(n * n);
  }));
  const make = (data: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataArrayTexture(data as Uint8Array<ArrayBuffer>, n, n, layers);
    t.format = THREE.RGBAFormat;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = aniso;
    t.needsUpdate = true;
    return t;
  };
  return { col: make(col, true), nor: make(nor, false), means };
}

export interface Ground {
  mesh: THREE.Mesh;
  uniforms: Record<string, THREE.IUniform>;
  setPalette(p: Palette): void;
  noise: THREE.Texture;
}

export async function createGround(renderer: THREE.WebGLRenderer, base: string): Promise<Ground> {
  const CH: Record<Pavement, number> = { runway: 0, concrete: 1, dark: 2, apron: 3 };
  const a: Prim[] = [];
  const b: Prim[] = [];
  for (const r of RUNWAYS) a.push(box(0, r.x0, r.z - RUNWAY_WIDTH / 2 - RUNWAY_SHOULDER, r.x1, r.z + RUNWAY_WIDTH / 2 + RUNWAY_SHOULDER, 1));
  for (const t of TAXIWAYS) {
    const w = t.width ?? TAXI_WIDTH;
    const pts = taxiPath(t);
    if (w > 0) a.push(...strip(CH[t.pavement], pts, w / 2));
    if (!UNPAINTED.has(t.id)) b.push(...strip(0, pts, 0));
  }
  for (const r of ROADS) a.push(...strip(CH.dark, roundedPath(r.corners), r.width / 2));
  for (const s of AREAS) a.push(box(CH[s.pavement], ...s.rect, s.radius ?? 0, s.angle ?? 0));
  const cut = ISLANDS.map((i) => box(3, ...i.rect, i.radius));
  for (const i of ISLANDS) b.push(box(1, i.rect[0] - 8, i.rect[1] - 8, i.rect[2] + 8, i.rect[3] + 8, i.radius));
  for (const s of STANDS) b.push(...strip(2, [[s.x, Z_LANE], [s.x, s.stopZ]], 0));
  for (const t of TURN_PADS) b.push(...strip(0, Array.from({ length: 33 }, (_, k) => [t.x + Math.cos((k / 16) * Math.PI) * t.r, t.z + Math.sin((k / 16) * Math.PI) * t.r] as const), 0));
  b.push(box(3, ...LOOP_ISLAND, 24));
  const mapA = distanceMap(renderer, a, cut);
  const mapB = distanceMap(renderer, b, []);
  const noise = noiseTexture();
  const mats = await materialArrays(base, Math.min(8, renderer.capabilities.getMaxAnisotropy()));

  const col = () => ({ value: new THREE.Color() });
  const [x0, z0, x1, z1] = MAP_RECT;
  const uniforms: Record<string, THREE.IUniform> = {
    uMapA: { value: mapA.texture }, uMapB: { value: mapB.texture }, uNoise: { value: noise },
    uCol: { value: mats.col }, uNor: { value: mats.nor }, uMean: { value: mats.means },
    uRect: { value: new THREE.Vector4(x0, z1, 1 / (x1 - x0), 1 / (z1 - z0)) },
    uTouch: { value: RUNWAYS.map((r) => new THREE.Vector2(papiX(r.id, 1) + 70, papiX(r.id, -1) - 70)) },
    uRwy: { value: RUNWAYS.map((r) => new THREE.Vector4(r.z, r.thresholdL, r.thresholdR, 0)) },
    uWet: { value: 0 }, uDetail: { value: 1 },
    uRefl: { value: null }, uReflOn: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) },
    uAO: { value: null }, uAOOn: { value: 0 }, uAORect: { value: new THREE.Vector4() },
    uPlaneAO: { value: null }, uPlane: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uPlaneK: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) },
    cGrass: col(), cGrassDry: col(), cIsland: col(), cLoop: col(), cRunway: col(), cShoulder: col(), cConcrete: col(), cApron: col(), cDark: col(), cRunup: col(), cField: col(),
  };

  // small cells keep positions precise near the camera; beyond the fence country.ts takes over
  const [wx, nz, ex, sz] = AIRPORT, xs = [wx, -1600, -1200, -800, -400, 0, 400, 800, 1200, 1600, ex], zs = [nz, -800, -400, 0, 400, 800, 1200, sz];
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
  zs.forEach((z) => xs.forEach((x) => { pos.push(x, 0, z); nrm.push(0, 1, 0); }));
  const n = xs.length;
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < n - 1; i++) { const k = j * n + i; idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setIndex(idx);

  const mat = atmospheric(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, depthWrite: false }), (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = flatSky(s.fragmentShader, 'uWet > 0.0')
      .replace('#include <common>', `#include <common>\n${GROUND_PARS}`)
      .replace('#include <map_fragment>', GROUND_MAIN)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gs.rough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(normalize(vec3(gs.n.x, 1.0, gs.n.y)), 0.0)).xyz);')
      .replace('#include <lights_fragment_end>', `
        #if NUM_DIR_LIGHTS < 2
        if (uAOOn > 0.5) { vec2 ao = (vW.xz - uAORect.xy) * uAORect.zw; vec2 e = min(ao, 1.0 - ao); if (min(e.x, e.y) > 0.0) { float k = texture2D(uAO, vec2(ao.x, 1.0 - ao.y)).r; irradiance *= k; radiance *= mix(k, 1.0, 0.4); } }
        // under the lamps on masts an aircraft throws a soft shadow away from the light
        vec2 awayQ = uFloodOn > 0.0 && floodHere.y > 0.0 ? floodHere.xz / floodHere.y : vec2(0.0); float awayL = length(awayQ); if (awayL > 3.0) awayQ *= 3.0 / awayL;
        for (int i = 0; i < 8; i++) { vec3 k2 = uPlaneK[i]; // strength, size of the shaded square, column in the texture
           if (k2.x <= 0.0) continue; vec2 rel = vW.xz - uPlane[i].xy; if (dot(rel, rel) > k2.y * k2.y * 0.5) continue;
          vec2 l = vec2(dot(rel, uPlane[i].zw), dot(rel, vec2(-uPlane[i].w, uPlane[i].z))) / k2.y + 0.5; if (max(abs(l.x - 0.5), abs(l.y - 0.5)) > 0.497) continue;
          float k = mix(1.0, textureLod(uPlaneAO, vec2((l.x + k2.z) / 4.0, 1.0 - l.y), 0.0).r, k2.x); irradiance *= k; radiance *= mix(k, 1.0, 0.35);
          if (uFloodOn > 0.0) {
            vec2 r2 = rel + awayQ * 4.5; vec2 l2 = vec2(dot(r2, uPlane[i].zw), dot(r2, vec2(-uPlane[i].w, uPlane[i].z))) / k2.y + 0.5;
            float q = max(abs(l2.x - 0.5), abs(l2.y - 0.5)) > 0.497 ? 1.0 : textureLod(uPlaneAO, vec2((l2.x + k2.z) / 4.0, 1.0 - l2.y), 0.0).r;
            reflectedLight.directDiffuse *= mix(1.0, min(1.0, 0.12 + q * q * 0.6 + k * 0.28), k2.x * min(1.0, uFloodOn * 0.9));
          } }
        #endif
        if (uReflOn > 0.5) {
          vec2 suv = gl_FragCoord.xy / uRes; suv.x = 1.0 - suv.x; // the mirrored camera sees left and right swapped
          float smoothK = 1.0 - smoothstep(0.12, 0.75, roughnessFactor);
          float spread = 0.004 + 0.09 * roughnessFactor;
          vec4 rf = vec4(0.0); float tw = 0.0;
          float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453 + uJitter); // on film the renders of one frame share out the way evenly
          for (int i = 0; i < 6; i++) { float o = (float(i) + j) / 6.0 - 0.35; float w = exp(-3.0 * o * o); rf += w * min(texture2D(uRefl, suv + gs.n * vec2(0.05, 0.02) + vec2(0.0, o * spread)), vec4(14.0)); tw += w; } // a lamp must not outshine everything
          rf /= tw;
          radiance = mix(radiance, rf.rgb, clamp(rf.a, 0.0, 1.0) * smoothK);
          radiance += rf.rgb * (1.0 - clamp(rf.a, 0.0, 1.0)) * smoothK;
        }
        if (uBeamOn > 0.5) irradiance += uFloodColor * vec3(1.0, 1.08, 1.25) * beams(vW.xz);
        #include <lights_fragment_end>
        // low sun shining through grass tips
        reflectedLight.directDiffuse += gs.leaf * uSunColor * pow(max(dot(normalize(hazeVec0), uSunDir), 0.0), 3.0) * 0.22 * gs.col;`);
  }, 'ground');
  (mat.defines ??= {}).USE_GROUND = 1;

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = 10; // after buildings and aircraft, so hidden ground is never shaded

  return {
    mesh, uniforms, noise,
    setPalette(p) {
      const set = (k: string, c: THREE.Color) => (uniforms[k]!.value as THREE.Color).copy(c);
      set('cGrass', p.grass); set('cGrassDry', p.grassDry); set('cIsland', p.island); set('cLoop', p.loopIsland);
      set('cRunway', p.runway); set('cShoulder', p.shoulder); set('cConcrete', p.concrete); set('cApron', p.apron);
      set('cDark', p.dark); set('cRunup', p.runup); set('cField', p.field);
    },
  };
}

const fl = (v: number) => (Number.isInteger(v) ? `${v}.0` : `${v}`);
const GROUND_PARS = /* glsl */ `
varying vec3 vW;
uniform float uJitter;
${BEAMS_GLSL}
uniform sampler2D uMapA, uMapB, uNoise, uRefl, uAO; uniform highp sampler2DArray uCol, uNor;
uniform vec3 uMean[7]; uniform vec4 uRect, uRwy[3], uAORect; uniform vec2 uTouch[3]; uniform float uWet, uDetail, uReflOn, uAOOn; uniform vec2 uRes; uniform sampler2D uPlaneAO; uniform vec4 uPlane[8]; uniform vec3 uPlaneK[8];
uniform vec3 cGrass, cGrassDry, cIsland, cLoop, cRunway, cShoulder, cConcrete, cApron, cDark, cRunup, cField;
struct GS { vec3 col; float rough; vec2 n; float leaf; };
vec2 gx, gy;
float fine = 1.0; // 0 where the fine texture could not be seen anyway
vec4 mat4s(int l, vec2 uv, float s) { if (fine < 0.5) return vec4(1.0, 1.0, 1.0, 0.8); vec4 t = textureGrad(uCol, vec3(uv * s, float(l)), gx * s, gy * s); t.rgb /= uMean[l]; return t; }
vec2 nor4s(int l, vec2 uv, float s) { if (fine < 0.5) return vec2(0.0); return textureGrad(uNor, vec3(uv * s, float(l)), gx * s, gy * s).xy * 2.0 - 1.0; }
vec4 noi(vec2 p) { return textureGrad(uNoise, p, gx * 0.0, gy * 0.0); }
vec4 noiS(vec2 p, float s) { return textureGrad(uNoise, p * s, gx * s, gy * s); }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// share of the pixel covered by a line of half width h at signed distance d
float cover(float d, float h, float px) { px = max(px, 1e-3); return (clamp(d + 0.5 * px, -h, h) - clamp(d - 0.5 * px, -h, h)) / px; }
float joints(float x, float s, float h, float px) { return cover((fract(x / s + 0.5) - 0.5) * s, h, px); }
float inside(float d, float px) { return clamp(0.5 - d / max(px, 0.02), 0.0, 1.0); }
`;
const GROUND_MAIN = /* glsl */ `
GS gs;
vec3 hazeVec0 = vW - cameraPosition;
{
  vec2 w = vW.xz;
  gx = dFdx(w); gy = dFdy(w);
  vec2 pxv = abs(gx) + abs(gy); float px = max(pxv.x, pxv.y);
  float farK = smoothstep(0.02, 0.35, px);          // 0 close up, 1 far away
  fine = px < 0.5 ? 1.0 : 0.0;
  vec2 muv = vec2((w.x - uRect.x) * uRect.z, (uRect.y - w.y) * uRect.w);
  vec4 A = vec4(60.0), B = vec4(60.0);
  if (muv.x > 0.0 && muv.x < 1.0 && muv.y > 0.0 && muv.y < 1.0) { A = textureLod(uMapA, muv, 0.0); B = textureLod(uMapB, muv, 0.0); }
  vec2 wr = vec2(w.x * 0.8 - w.y * 0.6, w.x * 0.6 + w.y * 0.8);
  vec4 N0 = noiS(w, 1.0 / 2900.0), N1a = noiS(wr, 1.0 / 610.0), N1b = noiS(w.yx + 31.0, 1.0 / 187.0), N2 = noiS(w, 1.0 / 23.0);
  vec4 N1 = N1a * 0.6 + N1b * 0.4;
  float ragged = (N2.x - 0.5) * 0.9 + (N2.y - 0.5) * 0.5;
  float dPave = min(min(A.r, A.g), min(A.b, A.a));
  float kPave = inside(dPave + ragged * 0.55, px * 0.7);
  float puddle = 0.0;

  // ---- grass and fields
  if (kPave < 1.0) {
    float dry = smoothstep(0.42, 0.85, N1.x * 0.55 + N0.y * 0.5);
    vec3 g = mix(cGrass, cGrassDry, dry * 0.75);
    float isl = inside(B.g, 2.0); g = mix(g, cIsland, isl * 0.9);
    float lp = inside(B.a, 3.0); g = mix(g, cLoop, lp * 0.8);
    // mowing stripes beside the runways
    float mow = (fract(w.y / 22.0) < 0.5 ? 1.0 : -1.0) * (1.0 - smoothstep(0.8, 2.2, pxv.y));
    g *= 1.0 + mow * 0.045 * (1.0 - smoothstep(20.0, 60.0, max(dPave, 0.0)) * 0.6);
    vec4 t1 = mat4s(5, w, 1.0 / 3.1), t2 = mat4s(6, w.yx + 7.0, 1.0 / 17.0);
    float l1 = dot(t1.rgb, vec3(0.33)), l2 = dot(t2.rgb, vec3(0.33));
    g *= mix(1.0, l1, 0.85 * (1.0 - farK * 0.6)) * mix(1.0, l2, 0.35 * (1.0 - farK * 0.85));
    g *= mix(vec3(1.0), t1.rgb / max(l1, 0.05), 0.22);
    g *= 0.72 + 0.56 * N1.z; g *= 0.85 + 0.3 * N0.x;
    // worn, dusty edge next to the pavement
    float edge = 1.0 - smoothstep(0.0, 3.2, dPave + ragged * 1.6);
    g = mix(g, vec3(0.20, 0.165, 0.115) * (0.7 + 0.6 * N2.z), edge * 0.5);
    gs.col = g; gs.rough = 0.95; gs.leaf = 1.0; gs.n = nor4s(5, w, 1.0 / 3.1) * vec2(1.0, -1.0) * 0.9 * (1.0 - farK);
  }
  // ---- pavement
  if (kPave > 0.0) {
    GS p; p.leaf = 0.0;
    float dl = B.r;                       // distance from the painted taxi line
    float grime = exp(-dl * dl / 5.0) * 0.16 + (exp(-pow(abs(dl) - 4.6, 2.0) / 1.4)) * 0.12;
    float kR = inside(A.r, px), kD = inside(A.b, px), kC = inside(A.g, px);
    vec4 stain = mat4s(4, wr, 1.0 / 23.0); float sl = mix(dot(stain.rgb, vec3(0.33)), 0.75 + 0.5 * N1b.z, smoothstep(0.4, 1.6, px));
    if (kR > 0.5) {
      int ri = w.y < 215.0 ? 0 : (w.y < 690.0 ? 1 : 2); vec4 R = uRwy[ri];
      float z = w.y - R.x, az = abs(z);
      float lane = floor(z / 5.35 + 0.5); float lh = h21(vec2(lane, float(ri) + 2.0));
      float block = floor(w.x / 95.0 + lh * 3.0); float bh = h21(vec2(block, lane + 40.0 * float(ri)));
      vec3 c = mix(cShoulder, cRunway, inside(az - ${fl(RUNWAY_WIDTH / 2)}, px));
      c *= 0.93 + 0.14 * lh; c *= bh > 0.93 ? 0.72 : 0.96 + 0.08 * bh;
      vec4 t1 = mat4s(1, w, 1.0 / 2.6), t2 = mat4s(0, w.yx, 1.0 / 15.0);
      c *= mix(vec3(1.0), t1.rgb, 0.9 * (1.0 - farK * 0.7)) * mix(vec3(1.0), t2.rgb, 0.55);
      c *= 1.0 - 0.45 * joints(z + 2.675, 5.35, 0.035, pxv.y) - 0.3 * joints(w.x + lh * 30.0, 95.0, 0.05, pxv.x);
      // tyre rubber where aircraft touch down
      float t = 0.0;
      float a1 = (w.x - uTouch[ri].x) / 260.0, a2 = (w.x - uTouch[ri].y) / 260.0;
      t = exp(-a1 * a1) + exp(-a2 * a2);
      vec2 su = vec2(w.x * 0.0016, z * 0.21 + float(ri) * 0.37); vec4 S = textureGrad(uNoise, su, gx * 0.0016, vec2(gy.x * 0.0016, gy.y * 0.21));
      float lat = exp(-pow((az - 5.0) / 3.1, 2.0)) + 0.35 * exp(-z * z / 60.0);
      float rub = clamp(t * lat * (0.35 + 1.15 * S.x) , 0.0, 0.93) + 0.12 * exp(-z * z / 130.0);
      c *= 1.0 - 0.74 * rub;
      p.col = c; p.rough = mix(t1.a, 0.62, rub * 0.5); p.n = nor4s(1, w, 1.0 / 2.6) * vec2(1.0, -1.0) * 0.55 * (1.0 - farK);
      p.col *= 1.0 + 0.10 * (1.0 - smoothstep(0.0, 5.0, -A.r)) ;
      // pale boxes at the ends, as in the sketch
      float ru = 0.0;
      if (ri == 0) ru = inside(w.x - ${fl(RUNUPS[0]!.x1)}, px); else if (ri == 1) ru = inside(${fl(RUNUPS[1]!.x0)} - w.x, px);
      if (ru > 0.0 && az < ${fl(RUNWAY_WIDTH / 2)}) {
        vec4 t3 = mat4s(3, w, 1.0 / 3.3); vec2 cell = floor(w / 7.5); 
        vec3 cc = cRunup * mix(vec3(1.0), t3.rgb, 0.8 * (1.0 - farK * 0.6)) * mix(1.0, sl, 0.3) * (0.93 + 0.14 * h21(cell));
        cc *= 1.0 - 0.55 * max(joints(w.x, 7.5, 0.04, pxv.x), joints(w.y, 7.5, 0.04, pxv.y)); cc *= 1.0 - 0.5 * rub;
        p.col = mix(p.col, cc, ru);
      }
    } else if (kD > 0.5 && !(A.g < A.b - 40.0)) {
      vec4 t1 = mat4s(2, w, 1.0 / 3.0), t2 = mat4s(0, w, 1.0 / 14.0);
      vec3 c = cDark * mix(vec3(1.0), t1.rgb, 0.8 * (1.0 - farK * 0.6)) * mix(vec3(1.0), t2.rgb, 0.65);
      c *= 1.0 + 0.16 * (1.0 - smoothstep(0.0, 6.0, -A.b)); c *= 1.0 - grime * 0.9;
      c *= 0.86 + 0.28 * N1.y;
      p.col = c; p.rough = 0.9 * t1.a + 0.1; p.n = nor4s(1, w, 1.0 / 2.6) * vec2(1.0, -1.0) * 0.5 * (1.0 - farK);
    } else {
      vec4 t1 = mat4s(3, w, 1.0 / 3.3);
      vec2 cell = floor(w / 7.5); float ch = h21(cell);
      vec3 base = kC > 0.5 ? cConcrete : cApron;
      vec3 c = base * mix(vec3(1.0), t1.rgb, 0.85 * (1.0 - farK * 0.6)) * mix(vec3(1.0), vec3(sl), 0.34);
      float slabs = 1.0 - smoothstep(1.2, 4.0, px);
      c *= 1.0 + (ch - 0.5) * 0.15 * slabs; c *= ch > 0.965 ? 1.0 + 0.13 * slabs : 1.0;
      float jt = max(joints(w.x, 7.5, 0.045, pxv.x), joints(w.y, 7.5, 0.045, pxv.y));
      c *= 1.0 - 0.62 * jt;
      c *= 0.88 + 0.24 * N1.y;
      if (kC > 0.5) c *= 1.0 - 0.16 * (1.0 - smoothstep(0.0, 4.0, -A.g - ragged));
      c *= 1.0 - grime * 1.25;
      // oil and soot where aircraft park
      float ds = B.b; float oil = exp(-ds * ds / 26.0) * smoothstep(0.42, 0.75, N1.w * 0.5 + N2.w * 0.5) + 0.35 * exp(-ds * ds / 9.0) * N2.x;
      if (w.y < ${fl(Z_LANE - 40)}) c *= 1.0 - 0.42 * oil;
      p.col = c; p.rough = mix(0.72, 0.95, t1.a) - oil * 0.18; p.n = nor4s(3, w, 1.0 / 3.3) * vec2(1.0, -1.0) * 0.4 * (1.0 - farK);
      p.n += vec2(0.0);
    }
    // damp pavement after rain
    if (uWet > 0.0) {
      vec4 N3 = noiS(wr, 1.0 / 6.3);
      // puddles: at an angle to the slabs and bent, so that no grid shows; their edges melt together in the distance
      vec2 wb = vec2(w.x * 0.91 + w.y * 0.41, w.y * 0.91 - w.x * 0.41) + (N3.xy - 0.5) * 6.0 + (N1b.yw - 0.5) * 34.0;
      float soft = 0.17 * smoothstep(0.12, 1.2, px);
      float low = smoothstep(0.50 - soft, 0.60 + soft, N1b.x * 0.30 + noiS(wb, 1.0 / 27.0).z * 0.40 + N3.x * 0.22 + N0.z * 0.10);
      puddle = low * uWet;
      p.col *= mix(1.0, 0.74, uWet) * mix(1.0, 0.72, puddle);
      float grit = 0.55 + 0.9 * N3.w;
      p.rough = mix(p.rough, mix(0.40 + 0.16 * grit, 0.10, low), uWet);
      p.n *= mix(1.7, 0.06, puddle);
    }
    if (kPave < 1.0) { gs.col = mix(gs.col, p.col, kPave); gs.rough = mix(gs.rough, p.rough, kPave); gs.n = mix(gs.n, p.n, kPave); gs.leaf = 1.0 - kPave; }
    else gs = p;
  }
  gs.rough = clamp(gs.rough, 0.06, 1.0);
}
diffuseColor.rgb = gs.col;
`;
void CHEVRON; void shared;

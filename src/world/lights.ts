import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { shared } from './atmosphere';
import { HOLDS, PAPIS, RUNWAYS, RUNWAY_WIDTH, TAXIWAYS, TAXI_WIDTH, UNPAINTED, taxiPath } from '../sim/layout';

export interface LampSet { group: THREE.Group; uniforms: Record<string, THREE.IUniform> }

/** All airfield lamps as glowing points, plus the small fixtures you see by day. */
export function createLights(): LampSet {
  const pos: number[] = [], col: number[] = [], siz: number[] = [], dir: number[] = [];
  const fixtures: [number, number, number, number][] = []; // x, y, z, kind
  /** `faces`: 0 is seen from everywhere, 1 is seen by traffic moving right, -1 by traffic moving left. */
  const lamp = (x: number, y: number, z: number, c: readonly number[], power: number, faces = 0) => {
    pos.push(x, y, z); col.push(c[0]!, c[1]!, c[2]!); siz.push(power); dir.push(faces);
  };
  const WHITE = [1, 0.86, 0.62], RED = [1, 0.06, 0.03], GREEN = [0.05, 1, 0.42], BLUE = [0.08, 0.22, 1], AMBER = [1, 0.5, 0.06], COOL = [0.92, 0.95, 1];
  const hw = RUNWAY_WIDTH / 2 + 1.5;
  for (const r of RUNWAYS) {
    for (let x = r.x0 + 10; x <= r.x1 - 5; x += 60) for (const s of [-1, 1]) {
      const tail = (e: number) => Math.abs(x - e) < 600;
      lamp(x, 0.45, r.z + s * hw, tail(r.x1) ? AMBER : WHITE, 1, 1);
      lamp(x, 0.45, r.z + s * hw, tail(r.x0) ? AMBER : WHITE, 1, -1);
      fixtures.push([x, 0, r.z + s * hw, 0]);
    }
    for (let x = r.thresholdL + 30; x < r.thresholdR; x += 30) lamp(x, 0.06, r.z, COOL, 0.55);
    for (const [t, d, end] of [[r.thresholdL, 1, r.x0], [r.thresholdR, -1, r.x1]] as const) {
      for (let k = -10; k <= 10; k++) lamp(t - d * 3, 0.3, r.z + k * 3.05, GREEN, 1.1, d);
      for (let k = -8; k <= 8; k++) lamp(end + (d > 0 ? 2 : -2), 0.3, r.z + k * 3.6, RED, 0.9, -d);
      for (let x = 30; x <= 900; x += 30) for (const s of [-1, 1]) for (let b = 0; b < 3; b++) lamp(t + d * x, 0.06, r.z + s * (9 + b * 1.6), COOL, 0.4, d);
      // approach lights beyond the end: bars get wider, as drawn
      for (let k = 1; k <= 14; k++) {
        const x = end - d * k * 30, n = k % 5 === 0 ? 7 : 2;
        for (let j = -n; j <= n; j++) { lamp(x, 1.4 + k * 0.05, r.z + j * 1.9, COOL, 1.25, d); }
        fixtures.push([x, 0, r.z, k % 5 === 0 ? 2 : 1]);
      }
    }
  }
  for (const p of PAPIS) for (let i = 0; i < 4; i++) {
    const z = p.z + (i - 1.5) * 9;
    lamp(p.x, 0.9, z, i < 2 ? RED : COOL, 2.6, p.faces);
    fixtures.push([p.x, 0, z, 3]);
  }
  // blue taxiway edge lamps and green centre lamps
  const seen: [number, number][] = [];
  for (const t of TAXIWAYS) {
    if (UNPAINTED.has(t.id) || t.width === 0 || t.pavement === 'apron') continue;
    const pts = taxiPath(t);
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!, b = pts[i]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = (acc === 0 ? 0 : 30 - acc); s < l; s += 30) {
        const x = a[0] + ((b[0] - a[0]) * s) / l, z = a[1] + ((b[1] - a[1]) * s) / l;
        if (!RUNWAYS.some((r) => Math.abs(z - r.z) < 44)) lamp(x, 0.05, z, GREEN, 0.3);
        for (const k of [-1, 1]) {
          const ex = x - ((b[1] - a[1]) / l) * k * (TAXI_WIDTH / 2 + 2), ez = z + ((b[0] - a[0]) / l) * k * (TAXI_WIDTH / 2 + 2);
          if (RUNWAYS.some((r) => Math.abs(ez - r.z) < 48) || seen.some((q) => Math.hypot(q[0] - ex, q[1] - ez) < 14)) continue;
          seen.push([ex, ez]);
        }
      }
      acc = (acc + l) % 30;
    }
  }
  // an edge lamp inside another taxiway's pavement would stand in the way, so drop those
  const all = TAXIWAYS.filter((t) => t.width !== 0).map(taxiPath);
  for (const [x, z] of seen) {
    const blocked = z < -262 && z > -430 && x > -94 && x < 712 || all.some((pts) => pts.some((p, i) => {
      const q = pts[i + 1]; if (!q) return false;
      const dx = q[0] - p[0], dz = q[1] - p[1], l2 = dx * dx + dz * dz || 1;
      const t = Math.min(1, Math.max(0, ((x - p[0]) * dx + (z - p[1]) * dz) / l2));
      return Math.hypot(x - p[0] - dx * t, z - p[1] - dz * t) < TAXI_WIDTH / 2 + 1;
    }));
    if (blocked) continue;
    lamp(x, 0.4, z, BLUE, 0.8);
    fixtures.push([x, 0, z, 4]);
  }
  for (const h of HOLDS) for (let k = -4; k <= 4; k++) lamp(h.x - Math.sin(h.a) * k * 3.4, 0.05, h.z + Math.cos(h.a) * k * 3.4, RED, 0.35);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aPow', new THREE.Float32BufferAttribute(siz, 1));
  g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 1));
  const uniforms: Record<string, THREE.IUniform> = { uLamp: { value: 1 }, uPxScale: { value: 1 } };
  const points = new THREE.Points(g, lampMaterial(uniforms));
  points.frustumCulled = false;
  points.renderOrder = 30;
  const group = new THREE.Group();
  group.add(points, fixtureMesh(fixtures));
  return { group, uniforms };
}

/** Glow sprites: tiny, very bright, and at least a pixel or two wide so they never flicker in the distance. */
export function lampMaterial(uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { ...uniforms, ...shared },
    vertexShader: /* glsl */ `
      attribute vec3 aCol; attribute float aPow, aDir; uniform float uLamp, uPxScale, uHazeDensity, uLampDay; varying vec3 vC;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0); vec4 mv = viewMatrix * w; float d = max(-mv.z, 0.5);
        vec3 to = normalize(cameraPosition - w.xyz);
        float face = aDir == 0.0 ? 1.0 : smoothstep(-0.02, 0.45, -to.x * aDir);
        float size = 0.34 * sqrt(aPow * mix(0.12, 1.0, min(uLampDay, 1.0))) / (d * uPxScale);         // real lens size in pixels
        float px = clamp(size * 3.0, 3.2, 90.0);
        float k = uLamp * uLampDay * aPow * face * exp(-uHazeDensity * d);
        // brightness falls with distance, but slowly, the way lamps look to the eye
        vC = aCol * k * 9.0 * pow(clamp(size * 3.0 / px, 0.004, 1.0), 0.62);
        gl_PointSize = px; gl_Position = projectionMatrix * mv;
        if (k < 1e-3) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `varying vec3 vC; void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; float r = dot(p, p); if (r > 1.0) discard;
      float g = exp(-r * 9.0) + 0.16 * (1.0 - r) * (1.0 - r); gl_FragColor = vec4((vC + vec3(dot(vC, vec3(0.25))) * exp(-r * 22.0)) * g, 0.0); }`,
  });
}

/** A thin rail on posts that carries a row of approach lights. */
function lightBar(length: number): THREE.BufferGeometry {
  const posts = Math.max(2, Math.round(length / 6));
  const parts: THREE.BufferGeometry[] = [new THREE.BoxGeometry(0.1, 0.1, length).translate(0, 1.35, 0)];
  for (let i = 0; i < posts; i++) parts.push(new THREE.CylinderGeometry(0.045, 0.045, 1.35, 6).translate(0, 0.675, (i / (posts - 1) - 0.5) * (length - 1)));
  return mergeGeometries(parts)!;
}

function fixtureMesh(list: [number, number, number, number][]): THREE.Object3D {
  const out = new THREE.Group();
  const make = (kind: number, geo: THREE.BufferGeometry, color: number, rough = 0.5) => {
    const items = list.filter((f) => f[3] === kind);
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.2 }), items.length);
    const M = new THREE.Matrix4();
    items.forEach((f, i) => m.setMatrixAt(i, M.makeTranslation(f[0], f[1], f[2])));
    m.frustumCulled = false;
    m.userData.fixture = true;
    out.add(m);
  };
  const lampBody = new THREE.CylinderGeometry(0.1, 0.15, 0.36, 10).translate(0, 0.18, 0);
  make(0, lampBody, 0xd8b13a);
  make(1, lightBar(9), 0x9a9da0);
  make(2, lightBar(28), 0x9a9da0);
  make(3, new THREE.BoxGeometry(1.5, 0.7, 1.1).translate(0, 0.6, 0), 0xd86a1c);
  make(4, new THREE.CylinderGeometry(0.09, 0.14, 0.38, 6).translate(0, 0.19, 0), 0x3a4f86);
  return out;
}

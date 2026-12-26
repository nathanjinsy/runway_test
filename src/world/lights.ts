import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { shared } from './atmosphere';
import { PAPI_ANGLES, PAPI_CHANGE, PAPI_HEIGHT, PAPI_OFFSETS } from '../sim/papi';
import { HOLDS, PAPIS, RUNWAYS, RUNWAY_WIDTH, TAXIWAYS, TAXI_WIDTH, UNPAINTED, taxiPath } from '../sim/layout';

export interface LampSet { group: THREE.Group; uniforms: Record<string, THREE.IUniform> }

const taxiLines = TAXIWAYS.filter((t) => t.width !== 0).map(taxiPath);
/** Whether a point lies on the pavement of any taxiway. */
const onTaxiway = (x: number, z: number) => taxiLines.some((pts) => pts.some((p, i) => {
  const q = pts[i + 1]; if (!q) return false;
  const dx = q[0] - p[0], dz = q[1] - p[1], l2 = dx * dx + dz * dz || 1;
  const t = Math.min(1, Math.max(0, ((x - p[0]) * dx + (z - p[1]) * dz) / l2));
  return Math.hypot(x - p[0] - dx * t, z - p[1] - dz * t) < TAXI_WIDTH / 2 + 1;
}));

/** All airfield lamps as glowing points, plus the small fixtures you see by day. */
export function createLights(): LampSet {
  const pos: number[] = [], col: number[] = [], siz: number[] = [], dir: number[] = [], papi: number[] = [], way: number[] = [];
  const fixtures: [number, number, number, number][] = []; // x, y, z, kind
  /** `faces`: 0 is seen from everywhere, 1 is seen by traffic moving right, -1 by traffic moving left. */
  const lamp = (x: number, y: number, z: number, c: readonly number[], power: number, faces = 0, angle = 0, when = 0) => {
    pos.push(x, y, z); col.push(c[0]!, c[1]!, c[2]!); siz.push(power); dir.push(faces); papi.push(angle); way.push(when);
  };
  const WHITE = [1, 0.86, 0.62], RED = [1, 0.06, 0.03], GREEN = [0.05, 1, 0.42], BLUE = [0.08, 0.22, 1], AMBER = [1, 0.5, 0.06], COOL = [0.92, 0.95, 1];
  const hw = RUNWAY_WIDTH / 2 + 1.5;
  for (const r of RUNWAYS) {
    for (let x = r.x0 + 10; x <= r.x1 - 5; x += 60) for (const s of [-1, 1]) {
      const tail = (e: number) => Math.abs(x - e) < 600;
      lamp(x, 0.45, r.z + s * hw, tail(r.x1) ? AMBER : WHITE, 1, 1);
      lamp(x, 0.45, r.z + s * hw, tail(r.x0) ? AMBER : WHITE, 1, -1);
      if (!onTaxiway(x, r.z + s * hw)) fixtures.push([x, 0, r.z + s * hw, 0]); // flush with the ground where aircraft roll over it
    }
    for (let x = r.thresholdL + 30; x < r.thresholdR; x += 30) lamp(x, 0.06, r.z, COOL, 0.55);
    for (const [t, d, end] of [[r.thresholdL, 1, r.x0], [r.thresholdR, -1, r.x1]] as const) {
      for (let k = -10; k <= 10; k++) lamp(t - d * 3, 0.3, r.z + k * 3.05, GREEN, 1.1, d);
      for (let k = -8; k <= 8; k++) lamp(end + (d > 0 ? 2 : -2), 0.3, r.z + k * 3.6, RED, 0.9, -d);
      for (let x = 30; x <= 900; x += 30) for (const s of [-1, 1]) for (let b = 0; b < 3; b++) lamp(t + d * x, 0.06, r.z + s * (9 + b * 1.6), COOL, 0.4, d, 0, d);
      // approach lights beyond the end: bars get wider, as drawn
      for (let k = 1; k <= 14; k++) {
        const x = end - d * k * 30, n = k % 5 === 0 ? 7 : 2;
        // on only for the direction in use, like the flashers that run towards the runway twice a second
        for (let j = -n; j <= n; j++) { lamp(x, 1.4 + k * 0.05, r.z + j * 1.9, COOL, 1.25, d, 0, d); }
        if (k > 2) lamp(x - d * 1.2, 1.75 + k * 0.05, r.z, [0.86, 0.93, 1], 34, d, -k, d);
        fixtures.push([x, 0, r.z, k % 5 === 0 ? 2 : 1]);
      }
    }
  }
  // PAPI: each unit turns from red to white at its own angle, so the colours depend on where you look from
  const units: PapiUnit[] = [];
  for (const p of PAPIS) PAPI_ANGLES.forEach((angle, i) => {
    const away = Math.sign(p.z - RUNWAYS[p.runway - 1]!.z), z = p.z + away * PAPI_OFFSETS[i]!;
    for (const k of [-1, 0, 1]) lamp(p.x - p.faces * 0.54, PAPI_HEIGHT + 0.028, z + k * PAPI_LENS_GAP, [1, 0.97, 0.9], 22, p.faces, angle);
    units.push({ x: p.x, z, faces: p.faces, angle });
  });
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
  for (const [x, z] of seen) {
    if ((z < -262 && z > -430 && x > -94 && x < 712) || onTaxiway(x, z)) continue;
    lamp(x, 0.4, z, BLUE, 0.8);
    fixtures.push([x, 0, z, 4]);
  }
  // stop bars shine only towards aircraft that come from the taxiway, not towards those leaving the runway
  HOLDS.forEach((h, i) => { const r = [...RUNWAYS].sort((p, q) => Math.abs(p.z - h.z) - Math.abs(q.z - h.z))[0]!, away = Math.sign(h.z - r.z), n = Math.floor(((h.half ?? TAXI_WIDTH / 2) - 2.5) / 2.5); for (let k = -n; k <= n; k++) lamp(h.x - Math.sin(h.a) * k * 2.5, 0.05, h.z + Math.cos(h.a) * k * 2.5, RED, 0.5, away, 0, 10 + i); });

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aPow', new THREE.Float32BufferAttribute(siz, 1));
  g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 1));
  g.setAttribute('aPapi', new THREE.Float32BufferAttribute(papi, 1));
  g.setAttribute('aWay', new THREE.Float32BufferAttribute(way, 1));
  const uniforms: Record<string, THREE.IUniform> = { uLamp: { value: 1 }, uPxScale: { value: 1 }, uWay: { value: 1 }, uHold: { value: HOLDS.map(() => 1) } };
  const points = new THREE.Points(g, lampMaterial(uniforms, 'field'));
  points.frustumCulled = false;
  points.renderOrder = 30;
  const group = new THREE.Group();
  group.add(points, fixtureMesh(fixtures), papiUnits(units));
  return { group, uniforms };
}

/** Glow sprites: tiny, very bright, and at least a pixel or two wide so they never flicker in the distance. */
export function lampMaterial(uniforms: Record<string, THREE.IUniform>, where: 'field' | 'aircraft' | 'town' = 'aircraft'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    defines: where === 'field' ? { FIELD: HOLDS.length } : where === 'town' ? { TOWN: 1 } : {},
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { ...uniforms, ...shared },
    vertexShader: /* glsl */ `
      attribute vec3 aCol; attribute float aPow, aDir, aPapi; uniform float uLamp, uPxScale, uHazeDensity, uLampDay, uTime; varying vec3 vC; varying float vCore, vHide;
      #ifdef FIELD
        attribute float aWay; uniform float uWay, uHold[FIELD];
      #endif
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0); vec4 mv = viewMatrix * w; float d = max(-mv.z, 0.5);
        vec3 to = normalize(cameraPosition - w.xyz);
        float face = aDir == 0.0 ? 1.0 : smoothstep(-0.02, 0.45, -to.x * aDir);
        float white = 1.0, least = 3.2;
        #ifdef FIELD
          if (aWay > 9.0) face = smoothstep(-0.3, 0.05, to.z * aDir) * uHold[int(aWay - 9.5)]; else if (aWay != 0.0) face *= smoothstep(0.0, 0.6, uWay * aWay);
          if (aPapi < 0.0) { float turn = fract(uTime * 2.0 - (14.0 + aPapi) / 26.0); face *= 1.0 - smoothstep(0.05, 0.11, turn); least = 4.5; }
        #endif
        if (aPapi > 0.0) {
          // the beam of the ICAO standard: brightest straight ahead, a quarter as bright about 9 degrees to the side or 4 up and down
          float up = degrees(atan(to.y, length(to.xz))), side = degrees(atan(abs(to.z), -to.x * aDir));
          float beam = exp(-pow(side / 7.8, 2.0) - pow((up - aPapi) / 3.5, 2.0));
          face = pow(beam, 0.4) * smoothstep(0.0002, 0.006, beam);
          white = smoothstep(-0.5, 0.5, (up - aPapi) / ${PAPI_CHANGE.toFixed(4)});
          // far away the four units move together on the screen; draw them small enough to stay apart
          least = clamp(7.4 / (d * uPxScale), 2.0, 6.5);
        }
        float size = 0.34 * sqrt(aPow * mix(0.12, 1.0, min(uLampDay, 1.0))) / (d * uPxScale);         // real lens size in pixels
        // glare grows with distance: up close only the lens itself is bright
        if (aPapi > 0.0) size = clamp(0.0042 * d, 0.3, 2.6) / (3.0 * d * uPxScale);
        float px = clamp(size * 3.0, least, 90.0); vCore = aPapi > 0.0 ? 0.0 : 0.25;
        #ifdef TOWN
          float k = uLamp * aPow * exp(-uHazeDensity * 0.8 * d); least = 1.7;
        #else
          float k = uLamp * uLampDay * aPow * face * exp(-uHazeDensity * d);
        #endif
        // brightness falls with distance, but slowly, the way lamps look to the eye
        vec3 c = aCol;
        if (aPapi > 0.0) c = mix(vec3(1.0, 0.0, 0.0), aCol, white);
        float glow = k * 9.0 * pow(clamp(size * 3.0 / px, 0.004, 1.0), 0.62);
        // up close the lens stays small and only its middle is dazzling
        if (aPapi <= 0.0) { float close = clamp((px - least) / 14.0, 0.0, 1.0); vCore = mix(0.25, 1.4, close); glow = min(glow, mix(400.0, 2.2, close)); }
        vHide = aPapi > 0.0 ? min(1.0, face * 1.6) : 0.0;
        vC = c * (aPapi > 0.0 ? min(glow, 1.5 + 2.5 * c.g) * vHide : glow); // PAPI lamps hide what is behind them, or red would mix with the grass to orange
        gl_PointSize = px; gl_Position = projectionMatrix * mv;
        if (k < 1e-3) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `varying vec3 vC; varying float vCore, vHide; void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; float r = dot(p, p); if (r > 1.0) discard;
      float g = exp(-r * 9.0) + 0.16 * (1.0 - r) * (1.0 - r); gl_FragColor = vec4((vC + vec3(dot(vC, vec3(vCore))) * exp(-r * 22.0)) * g, vHide * min(1.0, g * 1.8)); }`,
  });
}

interface PapiUnit { x: number; z: number; faces: 1 | -1; angle: number }
const PAPI_LENS_GAP = 0.36;
/** The PAPI units themselves: a low orange box with three round lenses on thin legs that would snap off in a collision. */
function papiUnits(units: PapiUnit[]): THREE.Object3D {
  const y = PAPI_HEIGHT, box = (w: number, h: number, d: number, x: number, cy: number, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, cy, z);
  // built facing the arriving aircraft, along -X
  const tilted = (g: THREE.BufferGeometry) => g.translate(0, -y, 0).rotateZ(-0.05).translate(0, y, 0);
  const lenses = [-1, 0, 1].map((k) => k * PAPI_LENS_GAP);
  const body = tilted(mergeGeometries([box(0.98, 0.34, 1.26, 0, y), box(0.22, 0.03, 1.32, -0.55, y + 0.185), box(0.5, 0.05, 1.0, 0.1, y + 0.19), box(0.05, 0.24, 0.9, 0.5, y)])!);
  const face = tilted(box(0.02, 0.27, 1.18, -0.495, y));
  const rings = tilted(mergeGeometries(lenses.map((z) => new THREE.TorusGeometry(0.105, 0.016, 5, 18).rotateY(Math.PI / 2).translate(-0.51, y, z)))!);
  const glass = tilted(mergeGeometries(lenses.map((z) => new THREE.CircleGeometry(0.1, 18).rotateY(-Math.PI / 2).translate(-0.51, y, z)))!);
  const legs = mergeGeometries([[-0.36, -0.5], [-0.36, 0.5], [0.36, 0], [0.36, -0.5], [0.36, 0.5]].flatMap(([x, z]) => [
    new THREE.CylinderGeometry(0.026, 0.026, y - 0.17, 7, 1, true).translate(x!, (y - 0.17) / 2, z!), new THREE.CylinderGeometry(0.07, 0.07, 0.03, 9).translate(x!, 0.1, z!)]))!;
  const slab = box(1.7, 0.09, 1.9, 0, 0.045);
  const out = new THREE.Group(), M = new THREE.Matrix4();
  for (const [geo, color, roughness, metalness] of [[body, 0xe0620f, 0.42, 0.1], [face, 0x15171a, 0.5, 0.2], [rings, 0xa9adb2, 0.3, 0.9], [glass, 0x39424c, 0.08, 0.3], [legs, 0xe3b21c, 0.5, 0.2], [slab, 0x9a978d, 0.9, 0]] as const) {
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color, roughness, metalness }), units.length);
    units.forEach((u, i) => m.setMatrixAt(i, M.makeRotationY(u.faces === 1 ? 0 : Math.PI).setPosition(u.x, 0, u.z)));
    m.frustumCulled = false; m.receiveShadow = true; m.castShadow = geo === body || geo === legs; m.userData.fixture = true;
    out.add(m);
  }
  return out;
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
  make(4, new THREE.CylinderGeometry(0.09, 0.14, 0.38, 6).translate(0, 0.19, 0), 0x3a4f86);
  return out;
}

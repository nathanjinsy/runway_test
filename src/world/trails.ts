import * as THREE from 'three';
import { HAZE_GLSL, shared } from './atmosphere';

/**
 * Airliners passing high above, with contrails. They fly at 10 to 11 km, where the air is cold enough for the water in
 * the exhaust to freeze. Near the ground there are none: there only thin vapour leaves the ends of the flaps in damp air.
 */
interface Jet { z: number; x: number; a: number; y: number; start: number; every: number }
/** Each crosses the sky once in a while: the point on its way nearest to the airport, its direction, height, and timing in seconds. */
const JETS: readonly Jet[] = [
  { x: -1500, z: -9000, a: -0.32, y: 10700, start: -70, every: 520 }, { x: 4000, z: -15500, a: 2.92, y: 11300, start: 60, every: 610 }, { x: 5200, z: 7000, a: 0.62, y: 10100, start: 230, every: 730 },
];
const SPEED = 238, LONG = 30000, REACH = 34000, STEPS = 90;

export function contrails(sky: { value: THREE.Texture | null }, layout: { uK: THREE.IUniform; uV: THREE.IUniform; uTurn: THREE.IUniform }) {
  const g = new THREE.InstancedBufferGeometry(), pos: number[] = [], idx: number[] = [];
  // two strands side by side that soon grow together
  for (const s of [-1, 1]) for (let i = 0; i <= STEPS; i++) { const t = (i / STEPS) ** 2.2, k = pos.length / 3; pos.push(t, -1, s, t, 1, s); if (i < STEPS) idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const head = new THREE.InstancedBufferAttribute(new Float32Array(JETS.length * 4), 4), more = new THREE.InstancedBufferAttribute(new Float32Array(JETS.length * 2), 2);
  g.setAttribute('aHead', head); g.setAttribute('aMore', more); g.instanceCount = JETS.length;
  const uniforms = { ...shared, uSky: sky, ...layout, uStrength: { value: 1 }, uClear: { value: 1 } };
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms,
    vertexShader: /* glsl */ `attribute vec4 aHead; attribute vec2 aMore; varying vec3 vW; varying vec3 vQ; varying float vSide;
      void main() { vec2 d = vec2(cos(aHead.w), sin(aHead.w)), n = vec2(-d.y, d.x); float back = 70.0 + position.x * ${LONG.toFixed(1)}, wide = 7.0 + 150.0 * pow(position.x, 0.8), apart = 14.0 * (1.0 - smoothstep(0.0, 0.10, position.x));
        vec2 p = aHead.xz - d * back + n * (position.y * wide + position.z * apart); vW = vec3(p.x, aHead.y - 90.0 * position.x, p.y); vQ = vec3(position.x, position.y, aMore.x); vSide = aMore.y; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: /* glsl */ `
      #include <common>
      ${HAZE_GLSL}
      uniform sampler2D uSky; uniform float uK, uTurn, uStrength, uClear; uniform vec2 uV; uniform vec3 uUpLight; varying vec3 vW; varying vec3 vQ; varying float vSide;
      float h1(float n) { return fract(sin(n) * 43758.5453); }
      float wob(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i + vSide * 31.0), h1(i + 1.0 + vSide * 31.0), f); }
      void main() {
        float t = clamp(vQ.x, 0.0, 1.0), y = vQ.y + (wob(t * 60.0) - 0.5) * 0.9 * t; float a = exp(-y * y * 2.6) * smoothstep(0.0, 0.004, t) * pow(clamp(1.0 - t, 0.0, 1.0), 1.4) * mix(1.0, 0.45, smoothstep(0.0, 0.5, t));
        a *= mix(1.0, 0.55 + 0.6 * wob(t * 140.0), smoothstep(0.05, 0.4, t)) * vQ.z * uStrength;
        vec3 dir = normalize(vW - cameraPosition);
        // hidden behind the clouds of the sky photo, which are whiter than the clear sky
        if (uClear > 0.5) { float u = atan(dir.z, dir.x) * 0.15915494 + 0.5 + uTurn, row = (0.5 - asin(clamp(dir.y, -1.0, 1.0)) * 0.31830989) * uV.x; vec3 s = textureLod(uSky, vec2(u, 1.0 - row / uV.y), 0.0).rgb; s *= s; s = s / (1.001 - s); a *= 1.0 - smoothstep(0.50, 0.82, s.r / max(s.b, 1e-4)); }
        a *= smoothstep(0.02, 0.10, dir.y); if (a < 0.004) discard;
        vec3 c = uUpLight * 0.55 + uSunColor * (0.24 + 0.5 * pow(max(dot(dir, uSunDir), 0.0), 8.0));
        gl_FragColor = vec4(c * a, a);
      }`,
  });
  const ribbon = new THREE.Mesh(g, m); ribbon.frustumCulled = false; ribbon.renderOrder = 6;
  // the aircraft themselves: only a few pixels, but moving
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute([34, 0, 0, -34, 0, 2.6, -34, 0, -2.6, 6, 0, 2, -14, 0, 31, -18, 0, 31, -8, 0, 2, 6, 0, -2, -14, 0, -31, -18, 0, -31, -8, 0, -2, -28, 0, 1.5, -36, 0, 11, -28, 0, -1.5, -36, 0, -11], 3)); shape.setIndex([0, 1, 2, 3, 4, 5, 3, 5, 6, 7, 9, 8, 7, 10, 9, 11, 12, 1, 13, 2, 14]);
  const bodies = new THREE.InstancedMesh(shape, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...shared }, vertexShader: 'void main() { gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform vec3 uUpLight, uSunColor; void main() { gl_FragColor = vec4(uUpLight * 0.4 + uSunColor * 0.2, 1.0); }' }), JETS.length);
  bodies.frustumCulled = false; bodies.renderOrder = 6;
  const group = new THREE.Group(), M = new THREE.Matrix4(); group.add(ribbon, bodies);
  return {
    group,
    /** How well they show, and whether the photo's clouds may hide them. */
    set(strength: number, clouds: boolean) { uniforms.uStrength.value = strength; uniforms.uClear.value = clouds ? 1 : 0; group.visible = strength > 0; },
    update(time: number) {
      JETS.forEach((j, i) => {
        const t = ((time - j.start) % j.every + j.every) % j.every, s = -REACH + t * SPEED, x = j.x + Math.cos(j.a) * s, z = j.z + Math.sin(j.a) * s;
        // in view while it crosses; afterwards the trail thins out before the next one comes
        const gone = Math.max(0, s - REACH) / SPEED, k = Math.min(1, t / 12) * Math.max(0, 1 - gone / 70);
        head.setXYZW(i, x, j.y, z, j.a); more.setXY(i, k, i * 0.37 + 0.1); bodies.setMatrixAt(i, M.makeRotationY(-j.a).setPosition(x, j.y, z));
      });
      head.needsUpdate = more.needsUpdate = true; bodies.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Thin white threads behind the outer ends of the flaps, in damp air only. */
export class Vapour {
  readonly mesh: THREE.Mesh;
  private readonly a: THREE.InstancedBufferAttribute; private readonly b: THREE.InstancedBufferAttribute; private readonly g = new THREE.InstancedBufferGeometry(); private n = 0;
  constructor(private readonly most = 16) {
    const pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24, k = i * 2; pos.push(t, -1, 0, t, 1, 0); if (i < 24) idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    this.g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); this.g.setIndex(idx);
    this.g.setAttribute('aFrom', this.a = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4)); this.g.setAttribute('aDir', this.b = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4)); this.g.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...shared },
      // aFrom: start and strength; aDir: the way the air goes, and length
      vertexShader: /* glsl */ `attribute vec4 aFrom, aDir; uniform float uTime; varying vec2 vP; varying float vK; varying vec3 vW;
        void main() { float s = position.x * aDir.w; vec3 p = aFrom.xyz + aDir.xyz * s; p.y += sin(s * 0.11 + uTime * 9.0 + aFrom.x) * 0.12 * position.x; vec3 to = normalize(cameraPosition - p), side = normalize(cross(aDir.xyz, to)); float w = 0.14 + 0.5 * position.x;
          vW = p + side * position.y * w; vP = position.xy; vK = aFrom.w; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
      fragmentShader: /* glsl */ `
        #include <common>
        ${HAZE_GLSL}
        uniform vec3 uUpLight; varying vec2 vP; varying float vK; varying vec3 vW;
        void main() { float a = vK * exp(-vP.y * vP.y * 3.0) * smoothstep(0.0, 0.03, vP.x) * pow(clamp(1.0 - vP.x, 0.0, 1.0), 1.8) * 0.6; if (a < 0.004) discard; vec3 dir = normalize(vW - cameraPosition);
          vec3 c = uUpLight * 0.36 + uSunColor * (0.12 + 0.6 * pow(max(dot(dir, uSunDir), 0.0), 8.0)); gl_FragColor = vec4(applyHaze(c, vW - cameraPosition, cameraPosition.y) * a, a); }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 28; this.mesh.visible = false;
  }
  clear() { this.n = 0; }
  put(x: number, y: number, z: number, dx: number, dy: number, dz: number, long: number, strength: number) {
    if (this.n >= this.most || strength < 0.02) return;
    this.a.setXYZW(this.n, x, y, z, strength); this.b.setXYZW(this.n, dx, dy, dz, long); this.n++;
  }
  show() { this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) this.a.needsUpdate = this.b.needsUpdate = true; }
}

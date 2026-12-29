import * as THREE from 'three';
import { HAZE_GLSL, shared } from './atmosphere';

/**
 * Tyre smoke, spray, soot and short flames: soft puffs that grow, drift and thin out. Each is a flat picture facing the camera, torn up by
 * noise, and lit by sky, sun and nearby lamps.
 */
export type PuffKind = 'smoke' | 'spray' | 'flame' | 'soot';
const KINDS: Record<PuffKind, number> = { smoke: 0, spray: 1, flame: 2, soot: 3 };
interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; from: number; to: number; dense: number; seed: number; kind: number }

export class Smoke {
  readonly mesh: THREE.Mesh;
  private readonly list: Puff[] = [];
  private readonly at: THREE.InstancedBufferAttribute; private readonly look: THREE.InstancedBufferAttribute; private readonly geo = new THREE.InstancedBufferGeometry();

  constructor(noise: THREE.Texture, private readonly most = 700) {
    const g = this.geo, live = (n: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(most * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aAt', this.at = live(4)); g.setAttribute('aLook', this.look = live(4)); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...shared, uNoise: { value: noise } },
      // aAt: middle and half size; aLook: density, seed, share of its life that has passed, kind
      vertexShader: /* glsl */ `attribute vec4 aAt, aLook; varying vec2 vP; varying vec4 vLook; varying vec3 vW;
        void main() { vP = position.xy; vLook = aLook; float a = aLook.y * 6.283 + aLook.z * (aLook.y - 0.5) * 1.5; vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy;
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vW = aAt.xyz + (right * q.x + up * q.y) * aAt.w; vP = q; vLook.w = aLook.w; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
      fragmentShader: /* glsl */ `
        #include <common>
        ${HAZE_GLSL}
        uniform sampler2D uNoise; uniform vec3 uUpLight; varying vec2 vP; varying vec4 vLook; varying vec3 vW;
        void main() {
          float r = dot(vP, vP); if (r > 1.0) discard;
          vec2 o = vec2(vLook.y * 7.3, vLook.y * 3.1); vec4 n = texture2D(uNoise, vP * 0.17 + o), m = texture2D(uNoise, vP * 0.45 + o.yx - vLook.z * 0.12);
          float body = (1.0 - r) * (1.0 - r) * 1.5 + (n.x - 0.5) * 1.1 + (m.y - 0.5) * 0.55 - vLook.z * 0.42;
          float a = smoothstep(0.12, 0.95, body) * (1.0 - r) * vLook.x * smoothstep(0.0, 0.5, vW.y + 0.12);
          if (a < 0.004) discard;
          vec3 dir = normalize(vW - cameraPosition); float into = max(dot(dir, uSunDir), 0.0);
          // a flame shines by itself: white and yellow inside, orange outside
          if (vLook.w > 1.5 && vLook.w < 2.5) { float hot = smoothstep(0.2, 1.1, body); gl_FragColor = vec4(applyHaze(mix(vec3(9.0, 2.3, 0.35), vec3(22.0, 13.0, 5.0), hot), vW - cameraPosition, cameraPosition.y) * a, a * 0.5); return; }
          vec3 c = vLook.w > 2.5 ? vec3(0.085, 0.078, 0.072) : mix(vec3(0.70, 0.72, 0.76), vec3(0.92, 0.94, 0.97), vLook.w);
          // thicker parts throw a little shade below; with the sun behind it the edge glows
          float shade = 0.72 + 0.28 * clamp(vP.y * 0.8 + 0.5 + (n.z - 0.5), 0.0, 1.0);
          vec3 light = uUpLight * 0.31831 * shade + uSunColor * (0.10 * shade + 0.55 * pow(into, 9.0) * (1.0 - 0.5 * a)) * smoothstep(-0.02, 0.05, uSunDir.y);
          light += uFloodColor * uFloodOn * 0.035;
          gl_FragColor = vec4(applyHaze(c * light, vW - cameraPosition, cameraPosition.y) * a, a);
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 28; this.mesh.visible = false;
  }
  /** Sends off one puff. Sizes are half widths in metres at the start and at the end of its life. */
  puff(kind: PuffKind, x: number, y: number, z: number, vx: number, vy: number, vz: number, from: number, to: number, life: number, dense: number) {
    if (this.list.length >= this.most) this.list.shift();
    this.list.push({ x, y, z, vx, vy, vz, age: 0, life, from, to, dense, seed: Math.random(), kind: KINDS[kind] });
  }
  get count() { return this.list.length; }
  clear() { this.list.length = 0; }
  update(dt: number) {
    const a = this.at.array, l = this.look.array; let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) if ((this.list[i]!.age += dt) >= this.list[i]!.life) this.list.splice(i, 1);
    for (const p of this.list) {
      const drag = Math.exp(-dt * (p.kind === 1 ? 2.2 : 1.7));
      p.vx *= drag; p.vz *= drag; p.vy = p.vy * drag + (p.kind === 1 ? -0.8 : 0.12) * dt; p.x += p.vx * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += p.vz * dt;
      const k = p.age / p.life, size = p.from + (p.to - p.from) * (1 - (1 - k) ** 2.2), fade = Math.min(1, p.age * 14) * (1 - k) ** 1.35;
      a[n * 4] = p.x; a[n * 4 + 1] = p.y + size * 0.45; a[n * 4 + 2] = p.z; a[n * 4 + 3] = size;
      l[n * 4] = p.dense * fade; l[n * 4 + 1] = p.seed; l[n * 4 + 2] = k; l[n * 4 + 3] = p.kind; n++;
    }
    this.geo.instanceCount = n; this.mesh.visible = n > 0;
    if (n) for (const q of [this.at, this.look]) { q.clearUpdateRanges(); q.addUpdateRange(0, n * 4); q.needsUpdate = true; }
  }
}

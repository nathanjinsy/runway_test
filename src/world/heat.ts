import * as THREE from 'three';
import { shared } from './atmosphere';

/**
 * Hot air behind running engines. It has no colour: it bends the light that passes through it, so everything behind it
 * wobbles. The plumes are drawn as soft puffs into a small picture that says how far, and which way, each point is
 * shifted. The shift is an angle, as in real life: a long lens shows it well, a wide one hardly at all.
 */
const PUFFS = 14;
/** Largest shift, in thousandths of a radian. */
const BEND = 1.5;

export class Heat {
  readonly scene = new THREE.Scene();
  readonly uniforms = { uDepth: { value: null as THREE.Texture | null }, uPx: { value: new THREE.Vector2(1, 1) }, uFov: { value: 0.6 }, uAspect: { value: 1.78 }, uZ: { value: new THREE.Vector2(0.6, 60000) }, uBend: { value: BEND * 1e-3 } };
  private readonly at: THREE.InstancedBufferAttribute; private readonly back: THREE.InstancedBufferAttribute; private readonly look: THREE.InstancedBufferAttribute;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly places: { x: number; y: number; z: number; far: number }[] = [];
  private n = 0;

  constructor(noise: THREE.Texture, private readonly most = 16 * PUFFS) {
    const g = this.geo, live = (k: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(most * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aAt', this.at = live(4)); g.setAttribute('aBack', this.back = live(4)); g.setAttribute('aLook', this.look = live(3)); g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      uniforms: { ...this.uniforms, uTime: shared.uTime, uNoise: { value: noise } },
      // aAt: middle and half size; aBack: the way the air blows, and its speed; aLook: strength, metres behind the engine, seed
      vertexShader: /* glsl */ `attribute vec4 aAt, aBack; attribute vec3 aLook; varying vec2 vP; varying vec4 vFlow; varying vec3 vRel; varying float vK, vZ;
        void main() { vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 off = (right * position.x + up * position.y) * aAt.w; vP = position.xy; vRel = off + aBack.xyz * aLook.y; vFlow = vec4(aBack.xyz, aBack.w);
          vec4 mv = viewMatrix * vec4(aAt.xyz + off, 1.0); vZ = -mv.z; vK = aLook.x * smoothstep(5.0, 16.0, vZ); gl_Position = projectionMatrix * mv; vRel += vec3(0.0, aLook.z * 3.7, aLook.z * 9.1); }`,
      fragmentShader: /* glsl */ `uniform sampler2D uNoise, uDepth; uniform vec2 uPx, uZ; uniform float uTime, uFov, uAspect, uBend; varying vec2 vP; varying vec4 vFlow; varying vec3 vRel; varying float vK, vZ;
        float far(vec2 p) { return uZ.x * uZ.y / (uZ.y - texture2D(uDepth, p).r * (uZ.y - uZ.x)); }
        void main() {
          float r = dot(vP, vP); if (r > 1.0) discard;
          // nothing in front of the hot air is bent
          vec2 here = gl_FragCoord.xy * uPx; float a = vK * (1.0 - r) * (1.0 - r) * smoothstep(0.0, 3.0, far(here) - vZ);
          if (a < 0.002) discard;
          // whirls that travel with the exhaust: large slow ones and small quick ones
          float along = dot(vRel, vFlow.xyz); vec3 side = vRel - vFlow.xyz * along; float run = along - uTime * vFlow.w;
          vec2 p = vec2(run * 0.052 + side.y * 0.10, dot(side, vec3(0.13, 0.05, 0.13)) + side.y * 0.11 + uTime * 0.05), q = vec2(run * 0.135 - side.y * 0.16, dot(side, vec3(0.31, 0.12, 0.31)) - side.y * 0.27 - uTime * 0.11);
          vec2 w = (texture2D(uNoise, p).xy - 0.5) * 1.3 + (texture2D(uNoise, q).yz - 0.5) * 0.9;
          vec2 o = w * a * uBend / (uFov * vec2(uAspect, 1.0));
          // nor may the bent light come from something in front
          o *= step(vZ, far(here + o)) * step(vZ, far(here + o * 2.5));
          gl_FragColor = vec4(o, 0.0, 1.0);
        }`,
    }));
    mesh.frustumCulled = false; this.scene.add(mesh);
  }

  clear() { this.n = 0; this.places.length = 0; }
  /** One engine: where the exhaust leaves it, the way it blows (length 1), thrust from 0 to 1, and the size of the engine. */
  put(x: number, y: number, z: number, dx: number, dy: number, dz: number, thrust: number, size: number) {
    if (thrust < 0.06 || this.n + PUFFS > this.most) return;
    const long = (16 + 58 * thrust) * size, much = 0.42 + 0.58 * thrust;
    for (let i = 0; i < PUFFS; i++) {
      const t = (i + 0.35) / PUFFS, far = long * t ** 1.35, half = (1.15 + far * 0.085) * size;
      // hot air rises, more so where the jet is weak
      this.at.setXYZW(this.n, x + dx * far, y + dy * far + far * far * 0.0016 / much, z + dz * far, half);
      this.back.setXYZW(this.n, dx, dy, dz, 9 + 34 * thrust); this.look.setXYZ(this.n, much * Math.min(1, t * 6) * (1 - t) ** 1.2, far, (x * 0.13 + z * 0.29) % 1); this.n++;
    }
    this.places.push({ x, y, z, far: long });
  }
  show() { this.geo.instanceCount = this.n; if (this.n) for (const a of [this.at, this.back, this.look]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; } }

  /** Whether any of it would be seen from here: in the picture, and shifting things by a good part of a pixel. */
  seen(cam: THREE.PerspectiveCamera, high: number): boolean {
    if (!this.n || (BEND * 1e-3 / THREE.MathUtils.degToRad(cam.fov)) * high < 0.35) return false;
    F.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const pixel = THREE.MathUtils.degToRad(cam.fov) / high;
    return this.places.some((p) => { S.center.set(p.x, p.y, p.z); S.radius = p.far; return F.intersectsSphere(S) && 3 / Math.max(1, cam.position.distanceTo(S.center) * pixel) > 2; });
  }
}
const F = new THREE.Frustum(), M = new THREE.Matrix4(), S = new THREE.Sphere();

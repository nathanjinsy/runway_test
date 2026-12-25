import * as THREE from 'three';
import { shared } from './atmosphere';
import { lampMaterial } from './lights';

/** Lights of the land around the airport: streets, windows, yards and cars. */
export type LampKind = 'street' | 'cool' | 'window' | 'yard' | 'beacon';
const LOOK: Record<LampKind, { color: readonly [number, number, number]; power: number }> = {
  street: { color: [1, 0.62, 0.27], power: 1.5 }, cool: { color: [0.86, 0.93, 1], power: 1.7 }, window: { color: [1, 0.72, 0.38], power: 0.55 }, yard: { color: [1, 0.9, 0.74], power: 1.5 }, beacon: { color: [1, 0.05, 0.03], power: 5 },
};
export interface TownLamp { x: number; y: number; z: number; kind: LampKind }

/** All fixed lamps of the country in one draw call. `strength` is set with the time of day. */
export function townLights(lamps: readonly TownLamp[]) {
  const n = lamps.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), pow = new Float32Array(n);
  let seed = 5; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  lamps.forEach((l, i) => { const k = LOOK[l.kind]; pos.set([l.x, l.y, l.z], i * 3); col.set(k.color, i * 3); pow[i] = k.power * (l.kind === 'beacon' ? 1 : 0.6 + rnd() * 0.8); });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 3)); g.setAttribute('aPow', new THREE.BufferAttribute(pow, 1));
  const uniforms: Record<string, THREE.IUniform> = { uLamp: { value: 1 }, uPxScale: { value: 1 } };
  const mat = lampMaterial(uniforms, 'town'), points = new THREE.Points(g, mat);
  points.frustumCulled = false; points.renderOrder = 29;
  return { points, uniforms, setStrength(k: number) { uniforms.uLamp!.value = k; points.visible = k > 0; } };
}

/**
 * Lamps that move: headlamps and tail lamps of cars and ground vehicles, and the pools of light in front of them.
 * They are listed again for every picture.
 */
export class MovingLights {
  readonly group = new THREE.Group();
  readonly uniforms: Record<string, THREE.IUniform> = { uLamp: { value: 1 }, uPxScale: { value: 1 } };
  private readonly pos: THREE.BufferAttribute; private readonly col: THREE.BufferAttribute; private readonly pow: THREE.BufferAttribute;
  private readonly at: THREE.InstancedBufferAttribute; private readonly look: THREE.InstancedBufferAttribute;
  private readonly points: THREE.Points; private readonly pools: THREE.Mesh; private readonly flat: THREE.InstancedBufferGeometry;
  private n = 0; private m = 0; on = false;

  constructor(private readonly most = 3600, private readonly mostPools = 220) {
    const g = new THREE.BufferGeometry(), live = <T extends THREE.BufferAttribute>(a: T) => { a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('position', this.pos = live(new THREE.BufferAttribute(new Float32Array(most * 3), 3))); g.setAttribute('aCol', this.col = live(new THREE.BufferAttribute(new Float32Array(most * 3), 3))); g.setAttribute('aPow', this.pow = live(new THREE.BufferAttribute(new Float32Array(most), 1)));
    this.points = new THREE.Points(g, lampMaterial(this.uniforms, 'town')); this.points.frustumCulled = false; this.points.renderOrder = 29;
    const f = this.flat = new THREE.InstancedBufferGeometry();
    f.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1, 1, 0, -1, 1, 0, 1, 0, 0, 1], 3)); f.setIndex([0, 2, 1, 0, 3, 2]);
    f.setAttribute('aAt', this.at = live(new THREE.InstancedBufferAttribute(new Float32Array(mostPools * 4), 4))); f.setAttribute('aLook', this.look = live(new THREE.InstancedBufferAttribute(new Float32Array(mostPools * 4), 4))); f.instanceCount = 0;
    this.pools = new THREE.Mesh(f, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, uniforms: { ...shared },
      // aAt: place, direction, length; aLook: colour times strength, and 1 for a round pool
      vertexShader: /* glsl */ `attribute vec4 aAt, aLook; varying vec2 vP; varying vec4 vLook; varying float vD;
        void main() { float c = cos(aAt.z), s = sin(aAt.z), l = aAt.w; vP = position.xz; vLook = aLook; vec2 q = aLook.w > 0.5 ? vec2((position.x * 2.0 - 1.0) * l, position.z * l) : vec2(position.x * l, position.z * l * 0.42);
          vec4 w = vec4(aAt.x + q.x * c - q.y * s, 0.05, aAt.y + q.x * s + q.y * c, 1.0); vec4 mv = viewMatrix * w; vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `uniform float uHazeDensity; varying vec2 vP; varying vec4 vLook; varying float vD;
        void main() { float a; if (vLook.w > 0.5) { vec2 p = vec2(vP.x * 2.0 - 1.0, vP.y); float r = dot(p, p); a = exp(-r * 4.0) * max(1.0 - r, 0.0); }
          else { float wide = 0.16 + 0.75 * max(vP.x, 0.0), y = vP.y / wide; a = exp(-y * y * 2.2) * smoothstep(0.0, 0.10, max(vP.x, 0.0)) * pow(clamp(1.0 - vP.x, 0.0, 1.0), 1.6) * 1.6; }
          gl_FragColor = vec4(vLook.rgb * a * exp(-uHazeDensity * vD), 1.0); }`,
    }));
    this.pools.frustumCulled = false; this.pools.renderOrder = 13;
    this.group.add(this.points, this.pools);
  }
  clear() { this.n = this.m = 0; }
  lamp(x: number, y: number, z: number, r: number, g: number, b: number, power: number) {
    const i = this.n; if (i >= this.most) return;
    const p = this.pos.array, c = this.col.array;
    p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z; c[i * 3] = r; c[i * 3 + 1] = g; c[i * 3 + 2] = b; this.pow.array[i] = power; this.n++;
  }
  /** Light on level ground, starting at a point and reaching `long` metres ahead; `round` for a lamp that shines all round. */
  pool(x: number, z: number, heading: number, long: number, r: number, g: number, b: number, round = false) {
    const i = this.m; if (i >= this.mostPools) return;
    this.at.array.set([x, z, heading, long], i * 4); this.look.array.set([r, g, b, round ? 1 : 0], i * 4); this.m++;
  }
  /** A vehicle seen from the camera: white lamps in front, red ones behind. Far away, each pair melts into one. */
  vehicle(cam: THREE.Vector3, x: number, z: number, heading: number, front: number, back: number, near: number) {
    const c = Math.cos(heading), s = Math.sin(heading), dx = cam.x - x, dz = cam.z - z, d = Math.hypot(dx, dz) || 1, facing = (dx * c + dz * s) / d;
    const far = Math.min(1, d / 260), two = d < 180, share = two ? 0.6 : 1;
    const pair = (along: number, up: number, r: number, g: number, b: number, power: number) => { for (const e of two ? [-0.68, 0.68] : [0]) this.lamp(x + c * along - s * e, up, z + s * along + c * e, r, g, b, power * share); };
    if (facing > -0.12) pair(front, 0.75, 1, 0.93, 0.8, 0.8 + 7 * Math.max(0, facing) ** 6 * far + 1.4 * Math.max(0, facing));
    if (facing < 0.12) pair(-back, 0.78, 1, 0.04, 0.02, 0.55 + 0.5 * far);
    if (d < near) this.pool(x + c * front, z + s * front, heading, 24, 0.105, 0.092, 0.072);
  }
  show() {
    this.points.geometry.setDrawRange(0, this.n); this.points.visible = this.n > 0; this.pools.visible = this.m > 0; this.flat.instanceCount = this.m;
    for (const [a, n] of [[this.pos, this.n], [this.col, this.n], [this.pow, this.n], [this.at, this.m], [this.look, this.m]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
}

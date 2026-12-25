import * as THREE from 'three';
import { atmospheric, flatSky } from './atmosphere';

/**
 * Blades of grass close to a low camera, moving in the wind. The same few thousand tufts travel with the viewer: each
 * jumps ahead by one whole patch when it falls behind, so they stay where they are on the ground. Pavement is kept free
 * by looking at the same map that ground.ts draws from.
 */
const PATCH = 30, COUNT = 7500;
export interface Grass { mesh: THREE.Mesh; /** Shows the grass where it is worth it. `wind` is the way traffic moves; the wind blows against it. */ update(cam: THREE.Vector3, time: number, wind: number): void }

export function createGrass(ground: Record<string, THREE.IUniform>): Grass {
  let seed = 99; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // one tuft: seven bent blades
  const pos: number[] = [], idx: number[] = [], up: number[] = [];
  for (let b = 0; b < 7; b++) {
    const a = rnd() * 6.283, r = rnd() * 0.13, x = Math.cos(a) * r, z = Math.sin(a) * r, lean = 0.05 + rnd() * 0.13, h = 0.07 + rnd() * 0.10, w = 0.006 + rnd() * 0.005, t = rnd() * 6.283, sx = Math.cos(t) * w, sz = Math.sin(t) * w, k = pos.length / 3;
    const at = (q: number): [number, number, number] => [x + Math.cos(a) * lean * q * q, h * q, z + Math.sin(a) * lean * q * q];
    for (const q of [0, 0.55]) { const [px, py, pz] = at(q); pos.push(px - sx * (1 - q * 0.4), py, pz - sz * (1 - q * 0.4), px + sx * (1 - q * 0.4), py, pz + sz * (1 - q * 0.4)); up.push(q, q); }
    pos.push(...at(1)); up.push(1); idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4);
  }
  const g = new THREE.InstancedBufferGeometry(), spot = new Float32Array(COUNT * 4);
  for (let i = 0; i < COUNT; i++) spot.set([rnd() * PATCH, rnd() * PATCH, 0.7 + rnd() * 0.9, rnd()], i * 4);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('aUp', new THREE.Float32BufferAttribute(up, 1));
  g.setAttribute('aSpot', new THREE.InstancedBufferAttribute(spot, 4)); g.setIndex(idx); g.instanceCount = COUNT;
  const own = { uAt: { value: new THREE.Vector2() }, uSway: { value: new THREE.Vector2() } };
  const mat = atmospheric(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), (s) => {
    Object.assign(s.uniforms, own, { uMapA: ground.uMapA!, uRect: ground.uRect!, uNoise: ground.uNoise!, cGrass: ground.cGrass!, cGrassDry: ground.cGrassDry! });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSpot; attribute float aUp; uniform vec2 uAt, uSway; uniform sampler2D uMapA; uniform vec4 uRect; varying vec3 vG; varying vec2 vW2;')
      .replace('#include <begin_vertex>', `
  vec2 at = uAt + mod(aSpot.xy - uAt, ${PATCH.toFixed(1)}) - ${(PATCH / 2).toFixed(1)}; vec4 A = textureLod(uMapA, vec2((at.x - uRect.x) * uRect.z, (uRect.y - at.y) * uRect.w), 0.0);
  float bare = min(min(A.r, A.g), min(A.b, A.a)), far1 = length(at - uAt); float k = aSpot.z * smoothstep(0.25, 1.0, bare) * (1.0 - smoothstep(${(PATCH * 0.3).toFixed(1)}, ${(PATCH * 0.49).toFixed(1)}, far1));
  float gust = sin(dot(at, vec2(0.21, 0.13)) + uSway.y * 1.7) + 0.5 * sin(dot(at, vec2(-0.5, 0.9)) + uSway.y * 3.1 + aSpot.w * 6.0);
  float c1 = cos(aSpot.w * 40.0), s1 = sin(aSpot.w * 40.0); vec3 transformed = vec3(position.x * c1 - position.z * s1, position.y, position.x * s1 + position.z * c1) * k; transformed.x += uSway.x * aUp * aUp * k * (0.05 + 0.035 * gust);
  transformed += vec3(at.x, 0.0, at.y); vG = vec3(aUp, aSpot.w, k); vW2 = at;`);
    s.fragmentShader = flatSky(s.fragmentShader, 'false').replace('#include <common>', '#include <common>\nuniform sampler2D uNoise; uniform vec3 cGrass, cGrassDry; varying vec3 vG; varying vec2 vW2;')
      .replace('#include <map_fragment>', 'if (vG.z < 0.05) discard; diffuseColor.rgb = mix(cGrass, cGrassDry, clamp(texture2D(uNoise, vW2 / 610.0).x * 0.8 - 0.3 + 0.35 * vG.y, 0.0, 1.0)) * mix(0.42, 1.5, vG.x) * (0.8 + 0.4 * vG.y);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse += uSunColor * diffuseColor.rgb * vG.x * 0.22 * pow(max(dot(normalize((vec4(-vViewPosition, 0.0) * viewMatrix).xyz), uSunDir), 0.0), 3.0);');
  }, 'blades');
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 11.5; mesh.visible = false;
  return { mesh, update(cam, time, wind) { mesh.visible = cam.y < 9; own.uAt.value.set(cam.x, cam.z); own.uSway.value.set(-wind, time); } };
}

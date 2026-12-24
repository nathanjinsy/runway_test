import * as THREE from 'three';
import { atmospheric, shared } from './atmosphere';

interface TreeInfo { id: string; height: number; halfWidth: number }

const seeded = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

/** Woods and hedges outside the fence. Each tree is a flat picture that turns towards the camera. */
export async function createTrees(base: string): Promise<THREE.Mesh> {
  const [info, tex] = await Promise.all([
    fetch(`${base}trees/trees.json`).then((r) => r.json() as Promise<TreeInfo[]>),
    new THREE.TextureLoader().loadAsync(`${base}trees/color.webp`),
  ]);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.premultiplyAlpha = true;
  tex.anisotropy = 4;
  const rnd = seeded(4242);
  const items: number[] = [], kinds: number[] = [];
  const free = (x: number, z: number) => {
    const inside = Math.abs(x) < 1745 && z < 1370 && z > -1080;
    // keep the ends of the runways clear for approaching aircraft
    const path = [0, 431, 943].some((r) => Math.abs(z - r) < 70) && Math.abs(x) < 2600;
    return !inside && !path;
  };
  const put = (x: number, z: number, h: number) => {
    if (!free(x, z)) return;
    const k = Math.floor(rnd() * info.length * 4);
    items.push(x, z, h * (0.95 + rnd() * 0.6), rnd());
    kinds.push(k);
  };
  // woods
  for (let i = 0; i < 170; i++) {
    const a = rnd() * Math.PI * 2, r = 1950 + rnd() ** 1.5 * 5200;
    const cx = Math.cos(a) * r * 1.12, cz = Math.sin(a) * r * 0.95 + 100, w = 60 + rnd() * 260, d = 40 + rnd() * 120, t = rnd() * 3.14;
    const n = Math.round((w * d) / (r < 3200 ? 210 : 420));
    for (let k = 0; k < n; k++) { const u = (rnd() - 0.5) * 2 * w, v = (rnd() - 0.5) * 2 * d; if ((u / w) ** 2 + (v / d) ** 2 > 1) continue; put(cx + u * Math.cos(t) - v * Math.sin(t), cz + u * Math.sin(t) + v * Math.cos(t), 13 + rnd() * 6); }
  }
  // hedgerows
  for (let i = 0; i < 130; i++) {
    const a = rnd() * Math.PI * 2, r = 1850 + rnd() * 3600, t = rnd() < 0.5 ? 0.35 : 0.35 + Math.PI / 2, l = 200 + rnd() * 500;
    const cx = Math.cos(a) * r * 1.15, cz = Math.sin(a) * r;
    for (let s = -l / 2; s < l / 2; s += 7 + rnd() * 12) put(cx + Math.cos(t) * s + rnd() * 5, cz + Math.sin(t) * s + rnd() * 5, 8 + rnd() * 6);
  }
  // rows behind the terminal
  for (const z of [-1096, -1118]) for (let x = -1500; x < 1500; x += 15 + rnd() * 9) put(x, z + rnd() * 8, 10 + rnd() * 4);

  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aTree', new THREE.InstancedBufferAttribute(new Float32Array(items), 4));
  g.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(kinds), 1));
  g.instanceCount = kinds.length;
  const rows = info.length;
  const m = atmospheric(new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide }), (s) => {
    s.uniforms.uTrees = { value: tex };
    s.uniforms.uTile = { value: info.map((i) => new THREE.Vector2(i.halfWidth / i.height, (i.halfWidth * 2) / i.height)) };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aTree; attribute float aKind; uniform vec2 uTile[${rows}]; varying vec2 vT; varying vec3 vCrown; varying float vTone;`)
      .replace('#include <beginnormal_vertex>', `
int row = int(aKind) / 4; float colm = mod(aKind, 4.0); vec2 tile = uTile[row]; float hT = aTree.z;
vec3 baseP = vec3(aTree.x, 0.0, aTree.y); vec3 toC = cameraPosition - (baseP + vec3(0.0, hT * 0.5, 0.0)); float dl = length(toC); vec3 fw = toC / dl;
vec3 rt = normalize(vec3(fw.z, 0.0, -fw.x) + vec3(1e-4, 0.0, 0.0));
float steep = smoothstep(0.55, 0.9, fw.y); vec3 upv = normalize(mix(vec3(0.0, 1.0, 0.0), cross(fw, rt), steep)); 
vec3 objectNormal = vec3(0.0, 1.0, 0.0);`)
      .replace('#include <begin_vertex>', `vec3 transformed = baseP + rt * position.x * tile.x * hT + upv * position.y * tile.y * hT + vec3(0.0, steep * hT * 0.4, 0.0);
vT = vec2((colm + (aTree.w > 0.5 ? uv.x : 1.0 - uv.x)) / 4.0, 1.0 - (float(row) + 1.0 - clamp(uv.y, 0.006, 0.985)) / ${rows}.0);
vCrown = rt * position.x + upv * (position.y * 2.0 - 0.9) + fw * 0.75; vTone = 0.72 + 0.5 * fract(aTree.w * 7.31);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uTrees; varying vec2 vT; varying vec3 vCrown; varying float vTone;')
      .replace('#include <map_fragment>', `vec4 tc = texture2D(uTrees, vT, -0.6);
float a = tc.a; float sharp = max(fwidth(a), 1e-3); diffuseColor.a = clamp((a - 0.32) / sharp + 0.5, 0.0, 1.0); if (diffuseColor.a < 0.04) discard;
diffuseColor.rgb = tc.rgb / max(a, 0.05) * vTone * vec3(1.0, 1.3, 0.85); float under = smoothstep(-0.9, 0.7, vCrown.y); diffuseColor.rgb *= mix(0.5, 1.0, under);`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(normalize(vCrown), 0.0)).xyz);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
reflectedLight.directDiffuse += uSunColor * diffuseColor.rgb * vec3(1.1, 1.0, 0.5) * 0.16 * pow(max(dot(normalize((vec4(-vViewPosition, 0.0) * viewMatrix).xyz), uSunDir), 0.0), 4.0);`);
  }, 'trees');
  m.alphaToCoverage = true;
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.name = `trees ${kinds.length}`;
  return mesh;
}

/** Ridges on the horizon, 9 to 22 km away. */
export function createHills(): THREE.Mesh {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const noise = (a: number, f: number, p: number) => Math.sin(a * f + p) * 0.5 + Math.sin(a * f * 2.17 + p * 1.7) * 0.28 + Math.sin(a * f * 4.9 + p * 2.9) * 0.13 + Math.sin(a * f * 11.3 + p * 0.7) * 0.06;
  const rings = [[10500, 45, 9, 1.3], [16000, 150, 6, 4.1], [25000, 380, 5, 2.2]] as const;
  const N = 720;
  for (const [r, h, f, p] of rings) {
    const start = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, y = Math.max(8, h * (0.62 + 0.75 * noise(a, f, p)));
      const x = Math.cos(a), z = Math.sin(a);
      pos.push(x * r, -5, z * r, x * (r + 900), y * 0.55, z * (r + 900), x * (r + 2600), y, z * (r + 2600));
      for (let k = 0; k < 3; k++) { const t = 0.8 + 0.25 * Math.sin(a * 91 + k * 2); col.push(0.075 * t, 0.105 * t, 0.05 * t); }
      if (i < N) { const b = start + i * 3; for (const k of [0, 1]) idx.push(b + k, b + k + 1, b + k + 3, b + k + 1, b + k + 4, b + k + 3); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = atmospheric(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), undefined, 'hills');
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  void shared;
  return mesh;
}

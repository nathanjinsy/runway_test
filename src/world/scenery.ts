import * as THREE from 'three';
import { atmospheric, shared } from './atmosphere';
import type { Block, TreeSpot } from './country';
import { loadPicture } from './photos';

interface TreeInfo { id: string; height: number; halfWidth: number }

const seeded = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

export interface Trees { mesh: THREE.Group; shadows: THREE.Group; /** Light and direction of the shadows; call when the sun changes. */ setSun(strength: number): void }

/** Fetches what the trees need: their sizes, and the pictures, which may come later. */
export const treePhotos = (base: string) => ({ info: fetch(`${base}trees/trees.json`).then((r) => r.json() as Promise<TreeInfo[]>), picture: loadPicture(`${base}trees/color.webp`, true) });

/** Trees outside the fence, each a flat picture that turns towards the camera, and the shadows of trees and houses on the ground. */
export function createTrees(info: readonly TreeInfo[], tex: THREE.Texture, spots: readonly TreeSpot[], blocks: readonly Block[]): Trees {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const rnd = seeded(4242), items: number[] = [], kinds: number[] = [];
  for (const t of spots) { kinds.push(Math.floor(rnd() * info.length * 4)); items.push(t.x, t.z, t.h, rnd()); }

  const cells = new Map<string, number[]>();
  spots.forEach((t, i) => { const key = `${Math.floor(t.x / 2600)} ${Math.floor(t.z / 2600)}`; (cells.get(key) ?? cells.set(key, []).get(key)!).push(i); });
  /** One square of land: the same four corners for each of its trees. */
  const squares = (corners: number[], bySort: string) => [...cells.values()].map((list) => {
    const g = new THREE.InstancedBufferGeometry(), at = new Float32Array(list.length * 4), sort = new Float32Array(list.length), box = new THREE.Box3();
    g.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
    list.forEach((n, i) => { at.set(items.slice(n * 4, n * 4 + 4), i * 4); sort[i] = kinds[n]!; const t = spots[n]!; box.expandByPoint(new THREE.Vector3(t.x, 0, t.z)); });
    g.setAttribute('aTree', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute(bySort, new THREE.InstancedBufferAttribute(sort, 1)); g.instanceCount = list.length;
    g.boundingSphere = box.expandByScalar(60).getBoundingSphere(new THREE.Sphere());
    return g;
  });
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
  const mesh = new THREE.Group();
  for (const g of squares([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 'aKind')) mesh.add(new THREE.Mesh(g, m));
  mesh.name = `trees ${kinds.length}`;

  // shadows lie flat on the ground, pointing away from the sun
  const uniforms = { ...shared, uTrees: { value: tex }, uTile: { value: info.map((i) => new THREE.Vector2(i.halfWidth / i.height, (i.halfWidth * 2) / i.height)) }, uDark: { value: 0.5 } };
  const shade = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `attribute vec4 aTree; attribute float aSort; uniform vec3 uSunDir; uniform vec2 uTile[${rows}]; varying vec3 vT; varying vec3 vP;
      void main() {
        vec2 away = -normalize(uSunDir.xz + vec2(1e-5)), side = vec2(-away.y, away.x); float cot1 = min(length(uSunDir.xz) / max(uSunDir.y, 0.02), 5.0); vec2 p = aTree.xy;
        int row = int(aSort) / 4; vec2 tile = uTile[row]; p += side * position.x * tile.x * aTree.z + away * position.y * tile.y * aTree.z * cot1; vT = vec3((mod(aSort, 4.0) + (position.x * 0.5 + 0.5)) / 4.0, 1.0 - (float(row) + 1.0 - clamp(position.y, 0.006, 0.985)) / ${rows}.0, 0.0);
        vP = vec3(p.x, 0.04, p.y); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
      }`,
    fragmentShader: /* glsl */ `uniform sampler2D uTrees; uniform float uDark, uHazeDensity; varying vec3 vT; varying vec3 vP;
      void main() { float a = vT.z > 0.5 ? 1.0 : smoothstep(0.12, 0.6, texture2D(uTrees, vT.xy).a); a *= uDark * exp(-uHazeDensity * distance(vP, cameraPosition)); if (a < 0.01) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, a); }`,
  });
  const shadows = new THREE.Group();
  for (const g of squares([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 'aSort')) { const one = new THREE.Mesh(g, shade); one.renderOrder = 12; shadows.add(one); }
  // the shadow of a box is its outline drawn along the ground, away from the sun: six corners
  const o = new THREE.InstancedBufferGeometry(), place = new Float32Array(blocks.length * 4), high = new Float32Array(blocks.length);
  blocks.forEach((b, i) => { place.set([b.x, b.z, b.w, b.d], i * 4); high[i] = b.h; });
  o.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, -1, 1, 1, 1, 1, -1, 1, 1, -1, 1, 0], 3)); o.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);
  o.setAttribute('aBox', new THREE.InstancedBufferAttribute(place, 4)); o.setAttribute('aHigh', new THREE.InstancedBufferAttribute(high, 1)); o.instanceCount = blocks.length;
  const boxes = new THREE.Mesh(o, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `attribute vec4 aBox; attribute float aHigh; uniform vec3 uSunDir; varying vec3 vT; varying vec3 vP;
      void main() { vec2 to = -uSunDir.xz / max(uSunDir.y, 0.17) * aHigh, s = vec2(to.x < 0.0 ? -1.0 : 1.0, to.y < 0.0 ? -1.0 : 1.0); vec2 p = aBox.xy + position.xy * s * aBox.zw + to * position.z; vT = vec3(0.0, 0.0, 1.0); vP = vec3(p.x, 0.04, p.y); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`,
    fragmentShader: shade.fragmentShader,
  }));
  boxes.frustumCulled = false; boxes.renderOrder = 12; shadows.add(boxes);
  return { mesh, shadows, setSun(k) { uniforms.uDark.value = k; shadows.visible = k > 0.01; } };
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
  return mesh;
}

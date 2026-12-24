import * as THREE from 'three';
import { atmospheric } from './atmosphere';
import { block, merge, mergeStatic, range, rod, surface, type V3 } from '../aircraft/shape';
import { BUILDINGS, STANDS, TOWER, type Building } from '../sim/layout';

export interface Buildings { group: THREE.Group; uniforms: Record<string, THREE.IUniform> }

const std = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
  atmospheric(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }), undefined, 'plain');

/** Glass that shows furnished, lit rooms behind it without modelling them. Local +Z faces outwards. */
function roomGlass(u: Record<string, THREE.IUniform>, room: [number, number, number], tint: string): THREE.MeshStandardMaterial {
  return atmospheric(new THREE.MeshStandardMaterial({ color: tint, roughness: 0.045, metalness: 0 }), (s) => {
    Object.assign(s.uniforms, u, { uRoom: { value: new THREE.Vector3(...room) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL; varying vec3 vRay; varying vec3 vLN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position; vLN = normal; vRay = position - (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform vec3 uRoom; uniform float uIndoor; varying vec3 vL; varying vec3 vRay; varying vec3 vLN;
float hsh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }`)
      .replace('#include <emissivemap_fragment>', `
{
  vec3 n = normalize(vLN), up = vec3(0.0, 1.0, 0.0), side = normalize(cross(up, n));
  vec3 rd = normalize(vRay); vec3 r = vec3(dot(rd, side), rd.y, dot(rd, -n)); r.z = max(r.z, 0.02);
  vec2 p = vec2(dot(vL, side), vL.y);
  vec2 cell = floor(p / uRoom.xy); vec2 f = p - cell * uRoom.xy;
  float seed = hsh(vec3(cell, 3.0));
  // distance to the walls, ceiling or floor, and back of the room
  float tx = (r.x > 0.0 ? uRoom.x * 3.0 - f.x : f.x + uRoom.x * 2.0) / max(abs(r.x), 1e-3);
  float ty = (r.y > 0.0 ? uRoom.y - f.y : f.y) / max(abs(r.y), 1e-3);
  float tz = uRoom.z / r.z; float t = min(tx, min(ty, tz));
  vec3 q = vec3(p + r.xy * t, r.z * t);
  vec3 c = vec3(0.36, 0.32, 0.27);
  if (t == ty) {
    if (r.y > 0.0) { c = vec3(0.52, 0.50, 0.46); vec2 g = abs(fract(vec2(q.x / 4.5, q.z / 3.0)) - 0.5); c += vec3(6.0, 5.1, 3.9) * smoothstep(0.40, 0.42, max(1.0 - g.x * 2.4, 0.0) * 0.5 + 0.0) * smoothstep(0.43, 0.46, g.y); }
    else { c = vec3(0.30, 0.27, 0.23) * (0.9 + 0.2 * step(0.5, fract(q.x * 0.2))); }
  } else if (t == tz) { c = mix(vec3(0.42, 0.38, 0.32), vec3(0.20, 0.27, 0.33), step(0.62, hsh(vec3(floor(q.x / 4.0), cell.y, 1.0)))); c += step(0.82, hsh(vec3(floor(q.x / 3.0), cell.y, 9.0))) * step(0.45, fract(q.y / uRoom.y)) * step(fract(q.y / uRoom.y), 0.8) * vec3(0.5, 0.9, 1.3); }
  // a layer of people and seats part of the way in
  float tl = 3.2 / r.z; if (tl < t) { vec2 l = p + r.xy * tl; float h = l.y - cell.y * uRoom.y; float k = hsh(vec3(floor(l.x / 0.9), cell.y, 5.0)); float w = abs(fract(l.x / 0.9) - 0.5);
    if (k > 0.72 && h < 1.55 + 0.25 * k && w < (h > 1.42 ? 0.10 : 0.21)) c = vec3(0.05 + 0.12 * fract(k * 91.0), 0.06, 0.07 + 0.1 * fract(k * 37.0)); else if (h < 0.85 && fract(l.x / 7.0) < 0.72) c *= 0.35; }
  float depthDim = exp(-q.z * 0.045);
  // floor slab and window frames
  vec2 m = vec2(abs(fract(p.x / 3.0 + 0.5) - 0.5) * 3.0, min(f.y, uRoom.y - f.y));
  vec2 fw = fwidth(p) ;
  float bar = 1.0 - smoothstep(0.07, 0.07 + max(fw.x, 0.02), m.x); float bar2 = 1.0 - smoothstep(0.32, 0.32 + max(fw.y, 0.02), m.y);
  float solid = max(bar * (1.0 - smoothstep(0.8, 2.5, fw.x)), bar2);
  totalEmissiveRadiance += c * depthDim * uIndoor * (0.75 + 0.5 * seed) * (1.0 - solid);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.43, 0.44), solid); roughnessFactor = mix(roughnessFactor, 0.45, solid);
}
#include <emissivemap_fragment>`);
  }, 'rooms');
}

/** Walls with vertical ribs or panel joints, drawn in the shader so they stay clean at any distance. */
function cladding(color: string, rib: number, depth: number, roughness = 0.55, metalness = 0.15): THREE.MeshStandardMaterial {
  return atmospheric(new THREE.MeshStandardMaterial({ color, roughness, metalness }), (s) => {
    s.uniforms.uRib = { value: new THREE.Vector2(rib, depth) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL; varying vec3 vLN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position; vLN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uRib; varying vec3 vL; varying vec3 vLN;').replace('#include <map_fragment>', `
  float along = abs(vLN.x) > 0.5 ? vL.z : vL.x;
  float fr = fract(along / uRib.x); float fw = fwidth(along / uRib.x);
  float ribK = (0.5 + 0.5 * cos(fr * 6.28318)) * (1.0 - smoothstep(0.25, 0.7, fw));
  float row = fract(vL.y / 5.6); float rw = fwidth(vL.y / 5.6);
  float seam = 1.0 - smoothstep(0.006, 0.006 + rw, min(row, 1.0 - row));
  diffuseColor.rgb *= 1.0 - uRib.y * ribK; diffuseColor.rgb *= 1.0 - 0.35 * seam * (1.0 - smoothstep(0.05, 0.4, rw));
  diffuseColor.rgb *= 0.93 + 0.07 * smoothstep(0.0, 3.0, vL.y);`);
  }, 'clad');
}

function mesh(g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh {
  const o = new THREE.Mesh(g, m);
  o.castShadow = o.receiveShadow = true;
  return o;
}

function terminal(b: Building, glass: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const hw = b.w / 2, hd = b.d / 2;
  const stone = cladding('#cfcac0', 6, 0.05, 0.7, 0), white = std('#e9e9e6', 0.42, 0.1), dark = std('#2a2d31', 0.5, 0.3), under = std('#cdbfa6', 0.6);
  // ground floor: service rooms and roller doors
  g.add(mesh(block(0, 3, -1, b.w, 6, b.d - 6), stone));
  const doors: THREE.BufferGeometry[] = [];
  for (let x = -hw + 14; x < hw - 10; x += 23) doors.push(block(x, 2.3, hd - 3.9, 7, 4.6, 0.3));
  g.add(mesh(merge(doors), dark));
  // two glazed floors
  const glazing = merge([new THREE.PlaneGeometry(b.w - 2, 11.6).translate(0, 5.8, hd - 0.5), new THREE.PlaneGeometry(b.d - 6, 11.6).rotateY(Math.PI / 2).translate(hw - 1, 5.8, -2), new THREE.PlaneGeometry(b.d - 6, 11.6).rotateY(-Math.PI / 2).translate(-hw + 1, 5.8, -2)]);
  const gm = mesh(glazing, glass); gm.position.y = 6.2; gm.castShadow = false; g.add(gm);
  g.add(mesh(merge([block(0, 6.1, 0, b.w + 1, 0.5, b.d), block(0, 12, 0, b.w - 4, 11, b.d - 4)]), white));
  // slanted columns
  const cols: THREE.BufferGeometry[] = [];
  for (let x = -hw + 8; x <= hw - 8; x += 23) cols.push(rod([x, 0, hd + 1.5], [x, 18.6, hd + 5.5], 0.42, 0.34, 10));
  g.add(mesh(merge(cols), white));
  // long wave roof
  const roofY = (x: number, z: number) => 21.4 + 2.6 * Math.cos((x / b.w) * Math.PI * 2 * 5.45) * smooth01((z + hd) / b.d) - 0.0011 * (z - 14) ** 2;
  const xs = range(-hw - 7, hw + 7, 170), zs = range(-hd - 4, hd + 13, 16);
  const uv = (x: number, z: number): [number, number] => [x / 6, z / 6];
  const roof = std('#dfe0df', 0.38, 0.35);
  g.add(mesh(surface(xs, zs, (x, z): V3 => [x, roofY(x, z), z], uv, true), roof));
  g.add(mesh(surface(xs, zs, (x, z): V3 => [x, roofY(x, z) - 0.9 - 0.7 * smooth01((hd + 13 - z) / 10), z], uv), under));
  g.add(mesh(surface(xs, [0, 1], (x, k): V3 => [x, roofY(x, hd + 13) - k * 0.9, hd + 13], uv), white));
  for (const s of [-1, 1]) g.add(mesh(surface(zs, [0, 1], (z, k): V3 => [s * (hw + 7), roofY(s * (hw + 7), z) - k * (0.9 + 0.7 * smooth01((hd + 13 - z) / 10)), z], uv, s < 0 ? false : true), white));
  // rooftop skylights and plant
  const plant: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 16; i++) { const x = -hw + 40 + i * 45; plant.push(block(x, roofY(x, -20) + 0.9, -20, 14, 2.4, 9)); }
  g.add(mesh(merge(plant), std('#b9bbbc', 0.5, 0.3)));
  g.position.set(b.x, 0, b.z);
  return g;
}
const smooth01 = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

/** Passenger bridge from the terminal to the aircraft's front left door. */
function jetBridge(standX: number, stopZ: number, front: number, wall: THREE.Material, dark: THREE.Material, glass: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const door: V3 = [standX - 2.6, 4.35, stopZ + 0.4];
  const rot: V3 = [standX - 21, 5.6, front + 12];
  const tube = (a: V3, b: V3, w: number, h: number, mat: THREE.Material) => {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length();
    const m = mesh(new THREE.BoxGeometry(w, h, l), mat);
    m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize());
    g.add(m);
  };
  const lerp = (k: number): V3 => [rot[0] + (door[0] - rot[0]) * k, rot[1] + (door[1] - rot[1]) * k, rot[2] + (door[2] - rot[2]) * k];
  tube([rot[0], 6.1, front - 1], rot, 3.4, 3.1, wall);
  tube(lerp(0.0), lerp(0.56), 3.5, 3.2, wall); tube(lerp(0.5), lerp(0.93), 3.0, 2.75, wall);
  tube([lerp(0.08)[0], lerp(0.08)[1] + 0.25, lerp(0.08)[2]], [lerp(0.54)[0], lerp(0.54)[1] + 0.25, lerp(0.54)[2]], 3.56, 1.1, glass);
  tube([lerp(0.58)[0], lerp(0.58)[1] + 0.25, lerp(0.58)[2]], [lerp(0.9)[0], lerp(0.9)[1] + 0.25, lerp(0.9)[2]], 3.06, 0.95, glass);
  const r = mesh(new THREE.CylinderGeometry(2.6, 2.6, 3.7, 24), wall); r.position.set(...rot); g.add(r);
  const cab = mesh(merge([new THREE.CylinderGeometry(2.05, 2.05, 2.95, 20), new THREE.BoxGeometry(1.7, 2.9, 3.0).translate(1.0, 0, 0)]), wall); cab.position.set(...lerp(0.95)); g.add(cab);
  const hood = mesh(new THREE.BoxGeometry(0.8, 2.9, 2.9), dark); hood.position.set(door[0] + 0.15, door[1], door[2]); g.add(hood);
  const p = lerp(0.72);
  g.add(mesh(merge([rod([rot[0], 0, rot[2]], [rot[0], 4, rot[2]], 0.55, 0.55, 14), rod([p[0] - 1.6, 0.9, p[2]], [p[0] - 1.6, p[1] + 1, p[2]], 0.17), rod([p[0] + 1.6, 0.9, p[2]], [p[0] + 1.6, p[1] + 1, p[2]], 0.17), block(p[0], 1.0, p[2], 4.0, 0.5, 0.8)]), wall));
  g.add(mesh(merge([-1.5, 1.5].map((s) => new THREE.CylinderGeometry(0.6, 0.6, 0.5, 18).rotateZ(Math.PI / 2).translate(p[0] + s, 0.6, p[2]))), dark));
  return g;
}

function cargo(b: Building): THREE.Group {
  const g = new THREE.Group();
  const wall = cladding('#aeb6bb', 0.9, 0.22, 0.5, 0.35), trim = std('#e4823a', 0.5, 0.1), dark = std('#33373c', 0.55, 0.3), roof = std('#c9cccd', 0.5, 0.3);
  g.add(mesh(block(0, b.h / 2, 0, b.w, b.h, b.d), wall));
  g.add(mesh(block(0, b.h + 0.4, 0, b.w + 1.6, 0.8, b.d + 1.6), roof), mesh(block(0, b.h - 2.2, 0, b.w + 0.3, 1.7, b.d + 0.3), trim));
  const d: THREE.BufferGeometry[] = [], frames: THREE.BufferGeometry[] = [];
  for (let x = -b.w / 2 + 18; x < b.w / 2 - 10; x += 26) { d.push(block(x, 3.6, b.d / 2 + 0.08, 14, 7.2, 0.2)); frames.push(block(x, 7.5, b.d / 2 + 1.6, 16, 0.35, 3.2)); }
  g.add(mesh(merge(d), dark), mesh(merge(frames), roof));
  const v: THREE.BufferGeometry[] = [];
  for (let x = -b.w / 2 + 30; x < b.w / 2; x += 48) for (const z of [-24, 14]) v.push(block(x, b.h + 1.6, z, 18, 1.6, 4));
  g.add(mesh(merge(v), roof));
  g.position.set(b.x, 0, b.z);
  return g;
}

function hangar(b: Building, color: string): THREE.Group {
  const g = new THREE.Group();
  const hw = b.w / 2, hd = b.d / 2, wall = cladding(color, 1.1, 0.2, 0.5, 0.35), roof = std('#d3d6d8', 0.42, 0.4), dark = std('#1b1e22', 0.7), frame = std('#eceeef', 0.5);
  const y = (x: number) => b.h * 0.58 + b.h * 0.42 * Math.cos((x / hw) * Math.PI * 0.5);
  const xs = range(-hw, hw, 40);
  g.add(mesh(surface(xs, [-hd, hd], (x, z): V3 => [x, y(x), z], (x, z) => [x, z], true), roof));
  for (const s of [-1, 1]) {
    g.add(mesh(surface(xs, [0, 1], (x, k): V3 => [x, y(x) * k, s * hd], (x, k) => [x, k], s < 0), wall));
    g.add(mesh(surface([-hd, hd], [0, 1], (z, k): V3 => [s * hw, b.h * 0.58 * k, z], (x, k) => [x, k], s > 0), wall));
  }
  // big sliding doors, partly open
  const h = b.h * 0.66;
  g.add(mesh(block(0, h / 2, hd + 0.15, b.w * 0.8, h, 0.3), dark));
  for (const [x, w] of [[-b.w * 0.3, 0.2], [-b.w * 0.18, 0.2], [b.w * 0.3, 0.2]] as const) g.add(mesh(block(x, h / 2, hd + 0.55, b.w * w, h, 0.5), wall));
  g.add(mesh(block(0, h + 0.6, hd + 0.6, b.w * 0.84, 1.2, 1.4), frame));
  g.position.set(b.x, 0, b.z);
  g.rotation.y = -b.angle;
  return g;
}

function tower(glass: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const concrete = std('#d6d3cb', 0.75), white = std('#eceeee', 0.45, 0.1), dark = std('#2d3136', 0.5, 0.4);
  const lathe = (pts: [number, number][]) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), 40);
  g.add(mesh(lathe([[6.2, 0], [4.6, 8], [3.9, 30], [4.0, 50], [5.4, 56], [8.8, 60], [9.2, 61.5], [9.2, 63]]), concrete));
  const cab = mesh(new THREE.CylinderGeometry(9.6, 8.0, 5.4, 16, 1, true), glass); cab.position.y = 65.8; g.add(cab);
  g.add(mesh(merge([new THREE.CylinderGeometry(7.2, 7.2, 5.2, 24).translate(0, 65.6, 0)]), dark));
  g.add(mesh(lathe([[0, 71.4], [6, 71], [10.8, 69.8], [11, 69.2], [10.4, 68.5], [0, 68.5]]), white));
  g.add(mesh(merge([rod([0, 71, 0], [0, 83, 0], 0.16), rod([2, 71, 1], [2, 78, 1], 0.08), rod([-2, 71, -1], [-2, 77, -1], 0.08), block(0, 73.4, 0, 4.5, 0.9, 0.4), new THREE.CylinderGeometry(9.9, 9.9, 0.25, 32).translate(0, 62.9, 0)]), dark));
  g.add(mesh(block(0, 4, -14, 46, 8, 22), white));
  g.position.set(TOWER[0], 0, TOWER[1]);
  return g;
}

export function createBuildings(): Buildings {
  const group = new THREE.Group();
  const uniforms: Record<string, THREE.IUniform> = { uIndoor: { value: 0.2 } };
  const glass = roomGlass(uniforms, [9, 5.8, 16], '#0e1417');
  const cabGlass = std('#0c1518', 0.04, 0, {}), bridgeGlass = std('#141b20', 0.06);
  const wall = std('#dcdedd', 0.5, 0.15), dark = std('#202327', 0.7);
  for (const b of BUILDINGS) {
    if (b.id === 'terminal') {
      group.add(terminal(b, glass));
      for (const s of STANDS) if (s.kind === 'passenger') group.add(jetBridge(s.x, s.stopZ, b.z + b.d / 2, wall, dark, bridgeGlass));
    } else if (b.id === 'cargo') group.add(cargo(b));
    else group.add(hangar(b, b.id === 'hangar1' ? '#c4ccd1' : '#6e737b'));
  }
  group.add(tower(cabGlass));
  return { group: mergeStatic(group), uniforms };
}

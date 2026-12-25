import * as THREE from 'three';
import { atmospheric } from './atmosphere';
import { partsMaterial } from './parts';

/** Surfaces of buildings. `indoor` is how bright the rooms behind the glass are. */
export const indoor = { value: 0.2 };
export const noiseMap: THREE.IUniform = { value: null };

/** Glass that shows furnished, lit rooms behind it without modelling them. Local +Z faces outwards. */
export function roomGlass(room: [number, number, number], tint: string, people = 1): THREE.MeshStandardMaterial {
  return atmospheric(new THREE.MeshStandardMaterial({ color: tint, roughness: 0.045, metalness: 0 }), (s) => {
    Object.assign(s.uniforms, { uIndoor: indoor, uRoom: { value: new THREE.Vector3(...room) }, uPeople: { value: people } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL; varying vec3 vRay; varying vec3 vLN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position; vLN = normal; vRay = position - (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform vec3 uRoom; uniform float uIndoor, uPeople; varying vec3 vL; varying vec3 vRay; varying vec3 vLN;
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
  float tl = 3.2 / r.z; if (tl < t && uPeople > 0.0) { vec2 l = p + r.xy * tl; float h = l.y - cell.y * uRoom.y; float k = hsh(vec3(floor(l.x / 1.1), cell.y, 5.0)), q1 = fract(k * 91.0), q2 = fract(k * 37.0), tall = 1.12 + 0.16 * q1;
    // travellers: head, round shoulders, legs
    float x = abs((fract(l.x / 1.1) - 0.5) * 1.1 + (q2 - 0.5) * 0.3) / tall, y = h / tall, over = max(y - 1.24, 0.0) / 0.25;
    bool head = length(vec2(x, y - 1.62)) < 0.115, body = y > 0.80 && over < 1.0 && x < 0.23 * sqrt(1.0 - over * over) - 0.03 * smoothstep(1.2, 0.9, y), legs = y <= 0.80 && x < 0.17 && x > 0.02;
    if (k > 0.70 && head) c = mix(vec3(0.30, 0.20, 0.14), vec3(0.10, 0.07, 0.05), q1); else if (k > 0.70 && body) c = 0.06 + 0.26 * vec3(q1, 0.5 * q1 + 0.4 * q2, q2); else if (k > 0.70 && legs) c = vec3(0.05, 0.055, 0.08); else if (h < 0.85 && fract(l.x / 7.0) < 0.72) c *= 0.35; }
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
export function cladding(color: string, rib: number, depth: number, roughness = 0.55, metalness = 0.15, row = 5.6): THREE.MeshStandardMaterial {
  return atmospheric(new THREE.MeshStandardMaterial({ color, roughness, metalness }), (s) => {
    Object.assign(s.uniforms, { uRib: { value: new THREE.Vector3(rib, depth, row) }, uNoise: noiseMap });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL; varying vec3 vLN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position; vLN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRib; uniform sampler2D uNoise; varying vec3 vL; varying vec3 vLN;').replace('#include <map_fragment>', `
  bool flat1 = abs(vLN.y) > 0.6; float along = abs(vLN.x) > 0.5 ? vL.z : vL.x; float high = flat1 ? vL.z : vL.y;
  float fr = fract(along / uRib.x); float fw = fwidth(along / uRib.x);
  float ribK = (0.5 + 0.5 * cos(fr * 6.28318)) * (1.0 - smoothstep(0.25, 0.7, fw));
  float row = fract(high / uRib.z); float rw = fwidth(high / uRib.z);
  float seam = 1.0 - smoothstep(0.006, 0.006 + rw, min(row, 1.0 - row));
  diffuseColor.rgb *= 1.0 - uRib.y * ribK; diffuseColor.rgb *= 1.0 - 0.35 * seam * (1.0 - smoothstep(0.05, 0.4, rw));
  // rain streaks and dust
  vec4 n1 = texture2D(uNoise, vec2(along / 9.0, high / 90.0)), n2 = texture2D(uNoise, vec2(along, high) / 47.0);
  diffuseColor.rgb *= 0.86 + 0.16 * n1.x + 0.10 * n2.y;
  if (!flat1) diffuseColor.rgb *= 0.84 + 0.16 * smoothstep(0.0, 2.2, vL.y + n1.y);`);
  }, 'clad');
}

/** Coloured solids that belong to buildings: the same as vehicles, with a little weathering. */
export const solid = (opts: THREE.MeshStandardMaterialParameters = {}) => partsMaterial((s) => {
  s.uniforms.uNoise = noiseMap;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position, 1.0)).xyz;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uNoise; varying vec3 vWP;')
    .replace('#include <map_fragment>', '#include <map_fragment>\n{ vec4 a = texture2D(uNoise, vec2(vWP.x + vWP.z, vWP.y * 0.12) / 13.0), b = texture2D(uNoise, (vWP.xz + vWP.y) / 61.0); diffuseColor.rgb *= 0.86 + 0.17 * a.x + 0.10 * b.y; }');
}, 'solid', opts);

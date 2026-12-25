import * as THREE from 'three';
import { atmospheric } from './atmosphere';
import { block, merge, rod } from '../aircraft/shape';

/** Aircraft tugs without a tow bar: low, heavy, with a cradle at the rear that lifts the nose wheel. Origin at the cradle, front along +X. */
export interface Tugs { group: THREE.Group; place(i: number, x: number, z: number, heading: number): void }

export function createTugs(count: number, scale: number): Tugs {
  const mat = (color: string, roughness: number, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) => atmospheric(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }), undefined, 'plain');
  const wheels: THREE.BufferGeometry[] = [], hubs: THREE.BufferGeometry[] = [];
  for (const [x, r] of [[1.5, 0.5], [5.35, 0.52]] as const) for (const s of [-1, 1]) {
    wheels.push(new THREE.CylinderGeometry(r, r, 0.42, 20).rotateX(Math.PI / 2).translate(x, r, s * 1.29));
    hubs.push(new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.44, 12).rotateX(Math.PI / 2).translate(x, r, s * 1.3));
  }
  const parts: [THREE.BufferGeometry, THREE.Material][] = [
    // two arms around the nose wheel, the body, and a lower bonnet
    [merge([block(0.35, 0.52, 0.95, 2.3, 0.62, 0.72), block(0.35, 0.52, -0.95, 2.3, 0.62, 0.72), block(4.0, 0.72, 0, 5.2, 0.92, 2.86), block(6.75, 0.62, 0, 0.5, 0.7, 2.7)]), mat('#e9e6dc', 0.42)],
    [merge([block(4.0, 0.36, 0, 5.4, 0.22, 2.92), block(6.98, 0.42, 0, 0.16, 0.34, 2.6), block(1.15, 0.75, 0, 0.5, 0.5, 1.2)]), mat('#d2a11d', 0.5)],
    [merge([block(5.25, 1.52, 0.55, 1.5, 0.76, 1.36), block(5.25, 1.95, 0.55, 1.62, 0.1, 1.48)]), mat('#e9e6dc', 0.42)],
    [merge([block(5.25, 1.55, 0.55, 1.54, 0.5, 1.4)]), mat('#10171c', 0.06)],
    [merge([...wheels, block(0.55, 0.2, 0, 1.4, 0.14, 1.1), block(3.0, 1.2, 0, 1.8, 0.06, 2.2)]), mat('#17181a', 0.8)],
    [merge([...hubs, rod([2.3, 1.18, -1.2], [2.3, 1.62, -1.2], 0.03), rod([2.3, 1.18, 1.2], [2.3, 1.62, 1.2], 0.03), rod([2.3, 1.62, -1.2], [2.3, 1.62, 1.2], 0.03)]), mat('#a7abb0', 0.4, 0.6)],
    [new THREE.CylinderGeometry(0.1, 0.12, 0.2, 10).translate(4.8, 2.1, 0.55), mat('#ff8a12', 0.3, 0, { emissive: '#ff7a00', emissiveIntensity: 1.6 })],
  ];
  const group = new THREE.Group(), M = new THREE.Matrix4(), S = new THREE.Matrix4().makeScale(scale, scale, scale);
  const meshes = parts.map(([geo, material]) => { const m = new THREE.InstancedMesh(geo, material, count); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m); return m; });
  return {
    group,
    place(i, x, z, heading) { M.makeRotationY(-heading).setPosition(x, 0, z).multiply(S); for (const m of meshes) { m.setMatrixAt(i, M); m.instanceMatrix.needsUpdate = true; } },
  };
}

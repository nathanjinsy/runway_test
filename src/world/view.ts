import * as THREE from 'three';

/** What the camera can see, for things on or near the ground. Asked thousands of times for every picture, so it stays with plain numbers. */
export class View {
  private readonly frustum = new THREE.Frustum(); private readonly m = new THREE.Matrix4();
  /** Left, right, bottom, top and near plane: four numbers each. The far one never matters here. */
  private readonly p = new Float64Array(20);
  aim(cam: THREE.PerspectiveCamera): this {
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    [0, 1, 2, 3, 5].forEach((k, i) => { const { normal: n, constant } = this.frustum.planes[k]!; this.p.set([n.x, n.y, n.z, constant], i * 4); });
    return this;
  }
  /** Is anything within `r` metres of this point in the picture? Without a height it is a point of the ground. */
  sees(x: number, z: number, r: number, y = 0): boolean {
    const p = this.p;
    for (let i = 0; i < 20; i += 4) if (p[i]! * x + p[i + 1]! * y + p[i + 2]! * z + p[i + 3]! < -r) return false;
    return true;
  }
}

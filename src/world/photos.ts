import * as THREE from 'three';
import { LAYERS, LAYER_SIZE, NOISE_SIZE, type FromHelper } from './photo-list';

/**
 * The photographed materials and the noise pattern of the ground. A helper beside the page makes them ready, while the page itself already
 * builds the airport. The textures exist at once and are filled once `ready` is done.
 */
export function loadPhotos(base: string, aniso: number) {
  const n = LAYER_SIZE, means = LAYERS.map(() => new THREE.Vector3(1, 1, 1));
  const repeat = <T extends THREE.Texture>(t: T, a: number): T => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = a; return t; };
  const layers = () => new THREE.DataArrayTexture(null, n, n, LAYERS.length);
  const col = repeat(layers(), aniso), nor = repeat(layers(), Math.min(2, aniso)); // the relief is far too fine to notice at a flat angle
  col.colorSpace = THREE.SRGBColorSpace;
  const noise = repeat(new THREE.DataTexture(null, NOISE_SIZE, NOISE_SIZE, THREE.RGBAFormat), 4);
  const fill = (t: THREE.Texture, data: Uint8Array<ArrayBuffer>) => { (t.image as { data: unknown }).data = data; t.needsUpdate = true; };
  const ready = new Promise<void>((ok, no) => {
    const helper = new Worker(new URL('./photos.worker.ts', import.meta.url), { type: 'module' }), fail = (why: string) => { helper.terminate(); no(new Error(`the ground photos: ${why}`)); };
    helper.onerror = (e) => fail(e.message || 'the helper did not start');
    helper.onmessage = ({ data }: MessageEvent<FromHelper>) => {
      if ('failed' in data) { fail(data.failed); return; }
      if ('noise' in data) { fill(noise, data.noise); return; }
      fill(col, data.col); fill(nor, data.nor); data.means.forEach((m, i) => means[i]!.fromArray(m)); helper.terminate(); ok();
    };
    helper.postMessage(new URL(base, location.href).href);
  });
  return { col, nor, means, noise, ready };
}

/**
 * A texture whose picture is still on its way; it is there once `ready` is done. The picture is unpacked beside the page, which would
 * otherwise stand still when it is first shown.
 */
export function loadPicture(url: string, seeThrough = false): { texture: THREE.Texture; ready: Promise<void> } {
  const texture = new THREE.Texture(); texture.flipY = false; // it is turned over while it is unpacked
  const ready = (async () => {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
    texture.image = await createImageBitmap(await answer.blob(), { imageOrientation: 'flipY', premultiplyAlpha: seeThrough ? 'premultiply' : 'none', colorSpaceConversion: 'none' });
    texture.needsUpdate = true;
  })();
  return { texture, ready };
}

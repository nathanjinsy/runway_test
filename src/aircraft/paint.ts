import * as THREE from 'three';

/** A painted picture as plain pixels, four bytes each, the lowest row first. */
export interface Picture { data: Uint8Array<ArrayBuffer>; width: number; height: number }

/**
 * Brings the paint of the aircraft to the graphics chip. All of it together is some 300 MB, which would hold up the start for a second. So a
 * kind of aircraft gets its paint when it first appears; the rest follows in thin strips while the airport is already running.
 */
export class Paint {
  private readonly textures = new Map<Picture, THREE.DataTexture>();
  private readonly waiting = new Map<THREE.Texture, { from: THREE.DataTexture; row: number }>();
  private readonly strip = new THREE.Box2(); private readonly at = new THREE.Vector2();

  /** The texture of a picture; the same picture always gives the same one. Its pixels follow later. */
  texture(p: Picture, srgb: boolean, aniso = 8): THREE.DataTexture {
    const known = this.textures.get(p); if (known) return known;
    const t = new THREE.DataTexture(null, p.width, p.height);
    t.source.dataReady = false; // only makes room for it
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
    this.textures.set(p, t); this.waiting.set(t, { from: new THREE.DataTexture(p.data, p.width, p.height), row: 0 });
    return t;
  }
  /** Sends all that is missing of these textures now. */
  finish(renderer: THREE.WebGLRenderer, of: Iterable<THREE.Texture>) { for (const t of of) while (this.waiting.has(t)) this.send(renderer, t, Infinity); }
  /** Sends the next strip. Returns whether there was one. */
  more(renderer: THREE.WebGLRenderer, bytes = 1.5e6): boolean { for (const t of this.waiting.keys()) { this.send(renderer, t, bytes); return true; } return false; }

  private send(renderer: THREE.WebGLRenderer, t: THREE.Texture, bytes: number) {
    const w = this.waiting.get(t)!, { width, height } = w.from.image as { width: number; height: number }, to = Math.min(height, w.row + Math.max(1, Math.floor(bytes / (width * 4))));
    renderer.initTexture(t);
    t.generateMipmaps = to === height; // the smaller versions are made once all rows are there
    this.strip.min.set(0, w.row); this.strip.max.set(width, to);
    renderer.copyTextureToTexture(w.from, t, this.strip, this.at.set(0, w.row));
    w.row = to;
    if (to === height) this.waiting.delete(t);
  }
}

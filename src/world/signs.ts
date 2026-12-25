import * as THREE from 'three';
import { atmospheric } from './atmosphere';

/** Lettering for the whole airport: every sign gets a place in one large picture, so all of them are one draw call. */
export interface SignLook { back: string; ink: string; font?: string; weight?: number; /** Letter height as a share of the sign's height. */ size?: number; /** Shines at night, 0 to 1. */ lit?: number; border?: string; spacing?: number }
const SIZE = 2048;

export class Signs {
  private canvas = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private x = 0; private y = 0; private row = 0;
  private known = new Map<string, [number, number, number, number]>();
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private lit: number[] = []; private idx: number[] = [];

  constructor() {
    this.canvas.width = this.canvas.height = SIZE;
    this.g = this.canvas.getContext('2d', { willReadFrequently: true })!;
  }
  private cell(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    const old = this.known.get(key);
    if (old) return old;
    if (this.x + w + 4 > SIZE) { this.x = 0; this.y += this.row + 4; this.row = 0; }
    if (this.y + h > SIZE) throw new Error('No room for more signs');
    const g = this.g, c: [number, number, number, number] = [this.x, this.y, w, h];
    g.save(); g.translate(this.x, this.y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(g, w, h); g.restore();
    this.x += w + 4; this.row = Math.max(this.row, h);
    this.known.set(key, c);
    return c;
  }
  /** Text on a board `w` by `h` metres; the board's middle is at `at` and it faces `heading` (0 = +X, growing clockwise from above). */
  text(text: string | readonly (readonly [string, string])[], look: SignLook, at: readonly [number, number, number], w: number, h: number, heading: number, pxHigh = 72) {
    const pw = Math.min(SIZE - 8, Math.max(8, Math.round((pxHigh * w) / h))), key = JSON.stringify([text, look, pw, pxHigh]);
    const c = this.cell(key, pw, pxHigh, (g) => {
      g.fillStyle = look.back; g.fillRect(0, 0, pw, pxHigh);
      if (look.border) { g.strokeStyle = look.border; g.lineWidth = pxHigh * 0.07; g.strokeRect(pxHigh * 0.055, pxHigh * 0.055, pw - pxHigh * 0.11, pxHigh * 0.89); }
      const px = pxHigh * (look.size ?? 0.72) * 1.38, parts = typeof text === 'string' ? [[text, look.ink] as const] : text;
      g.font = `${look.weight ?? 700} ${px}px ${look.font ?? '"Arial Narrow", Arial, sans-serif'}`; g.textBaseline = 'alphabetic';
      (g as unknown as { letterSpacing: string }).letterSpacing = `${(look.spacing ?? 0) * px}px`;
      const wide = parts.reduce((l, p) => l + g.measureText(p[0]).width, 0), k = Math.min(1, (pw * 0.94) / wide), cap = g.measureText('H').actualBoundingBoxAscent;
      g.translate(pw / 2 - (wide * k) / 2, pxHigh / 2 + cap / 2); g.scale(k, 1);
      let x = 0;
      for (const [t, ink] of parts) { g.fillStyle = ink; g.fillText(t, x, 0); x += g.measureText(t).width; }
    });
    this.board(c, at, w, h, heading, look.lit ?? 0);
  }
  /** A board with any drawing on it. */
  picture(key: string, pw: number, ph: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, at: readonly [number, number, number], w: number, h: number, heading: number, lit = 0) { this.board(this.cell(key, pw, ph, draw), at, w, h, heading, lit); }

  private board([cx, cy, cw, ch]: readonly [number, number, number, number], [x, y, z]: readonly [number, number, number], w: number, h: number, heading: number, lit: number) {
    const nx = Math.cos(heading), nz = Math.sin(heading), rx = nz, rz = -nx, k = this.pos.length / 3; // to the reader's right
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      this.pos.push(x + (rx * a * w) / 2, y + (b * h) / 2, z + (rz * a * w) / 2); this.nor.push(nx, 0, nz);
      this.uv.push((cx + 0.5 + (a > 0 ? cw - 1 : 0)) / SIZE, 1 - (cy + 0.5 + (b < 0 ? ch - 1 : 0)) / SIZE); this.lit.push(lit);
    }
    this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  build(glow: THREE.IUniform): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('aLit', new THREE.Float32BufferAttribute(this.lit, 1)); g.setIndex(this.idx);
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = atmospheric(new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, side: THREE.FrontSide }), (s) => {
      s.uniforms.uGlow = glow;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLit; varying float vLit;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = aLit;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlow; varying float vLit;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vLit * uGlow;');
    }, 'signs');
    m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4;
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    return mesh;
  }
}

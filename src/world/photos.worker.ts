import { LAYERS, LAYER_SIZE, NOISE_SIZE, type FromHelper } from './photo-list';

/** Runs beside the page: makes the noise pattern, then unpacks the ground photos and lays them on top of each other. */
const send = (m: FromHelper, ...give: Uint8Array<ArrayBuffer>[]) => self.postMessage(m, { transfer: give.map((g) => g.buffer) });

self.onmessage = async ({ data: base }: MessageEvent<string>) => {
  try {
    const noise = noisePattern(); send({ noise }, noise);
    const { col, nor, means } = await photos(base); send({ col, nor, means }, col, nor);
  } catch (e) { send({ failed: e instanceof Error ? e.message : String(e) }); }
};

/** Four patterns that repeat without a seam, one in each colour. */
function noisePattern(): Uint8Array<ArrayBuffer> {
  const n = NOISE_SIZE, data = new Uint8Array(n * n * 4);
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let c = 0; c < 4; c++) {
    const sum = new Float32Array(n * n);
    let amp = 1;
    for (const cells of [4, 8, 16, 32, 64, 128, 256]) {
      const g = new Float32Array(cells * cells).map(rnd);
      const s = cells / n;
      for (let y = 0; y < n; y++) {
        const fy = y * s, iy = Math.floor(fy), ty = fy - iy, wy = ty * ty * (3 - 2 * ty);
        for (let x = 0; x < n; x++) {
          const fx = x * s, ix = Math.floor(fx), tx = fx - ix, wx = tx * tx * (3 - 2 * tx);
          const i0 = ix % cells, i1 = (ix + 1) % cells, j0 = (iy % cells) * cells, j1 = ((iy + 1) % cells) * cells;
          const a = g[j0 + i0]! + (g[j0 + i1]! - g[j0 + i0]!) * wx;
          const b = g[j1 + i0]! + (g[j1 + i1]! - g[j1 + i0]!) * wx;
          sum[y * n + x]! += (a + (b - a) * wy) * amp;
        }
      }
      amp *= 0.55;
    }
    let lo = Infinity, hi = -Infinity;
    for (const v of sum) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < sum.length; i++) data[i * 4 + c] = ((sum[i]! - lo) / (hi - lo)) * 255;
  }
  return data;
}

async function photos(base: string) {
  const n = LAYER_SIZE, layers = LAYERS.length;
  const col = new Uint8Array(n * n * 4 * layers), nor = new Uint8Array(n * n * 4 * layers), means: number[][] = [];
  const lin = new Float32Array(256).map((_, i) => { const s = i / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  const pixels = async (url: string) => {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
    const b = await createImageBitmap(await answer.blob(), { resizeWidth: n, resizeHeight: n, resizeQuality: 'high' });
    const c = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true })!;
    c.drawImage(b, 0, 0);
    b.close();
    return c.getImageData(0, 0, n, n).data;
  };
  await Promise.all(LAYERS.map(async (id, l) => {
    const [d, no, r] = await Promise.all(['diff', 'nor', 'rough'].map((k) => pixels(`${base}mat/${id}_${k}.jpg`)));
    const o = l * n * n * 4;
    let mr = 0, mg = 0, mb = 0;
    for (let i = 0; i < n * n * 4; i += 4) {
      col[o + i] = d![i]!; col[o + i + 1] = d![i + 1]!; col[o + i + 2] = d![i + 2]!; col[o + i + 3] = r![i]!;
      nor[o + i] = no![i]!; nor[o + i + 1] = no![i + 1]!; nor[o + i + 2] = no![i + 2]!; nor[o + i + 3] = 255;
      mr += lin[d![i]!]!; mg += lin[d![i + 1]!]!; mb += lin[d![i + 2]!]!;
    }
    means[l] = [mr, mg, mb].map((m) => m / (n * n));
  }));
  return { col, nor, means };
}

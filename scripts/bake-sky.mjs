// Turns each 8K HDR sky photo into what the demo needs:
//  sky/<name>.jpg   the sky picture above the horizon, compressed brightness, 8192 px wide
//  sky/<name>.bin   a small half-float copy for lighting, with the sun disc removed
//  sky/sky.json     sun direction and strength measured from the photo
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const EW = 1024, EH = 256;

function toHalf(v) {
  if (!(v > 0)) return 0;
  if (v >= 65504) return 0x7bff;
  const e = Math.floor(Math.log2(v));
  if (e < -14) return Math.round(v * 2 ** 24);
  return Math.min(((e + 15) << 10) + Math.round((v / 2 ** e - 1) * 1024), 0x7bff);
}

function process8k(buf) {
  // header
  let p = 0, line = '';
  const next = () => { let s = ''; while (buf[p] !== 10) s += String.fromCharCode(buf[p++]); p++; return s; };
  do { line = next(); } while (!/^-Y/.test(line));
  const [, h, w] = /-Y (\d+) \+X (\d+)/.exec(line).map(Number);
  const rows = Math.round(h / 2) + 24; // a little below the horizon
  const rgbe = new Uint8Array(w * rows * 4);
  const scan = [new Uint8Array(w), new Uint8Array(w), new Uint8Array(w), new Uint8Array(w)];
  for (let y = 0; y < rows; y++) {
    if (buf[p] !== 2 || buf[p + 1] !== 2) throw new Error('unexpected HDR encoding');
    p += 4;
    for (const c of scan) for (let x = 0; x < w;) {
      let n = buf[p++];
      if (n > 128) { n -= 128; c.fill(buf[p++], x, x + n); x += n; } else { c.set(buf.subarray(p, p + n), x); p += n; x += n; }
    }
    for (let x = 0, o = y * w * 4; x < w; x++, o += 4) { rgbe[o] = scan[0][x]; rgbe[o + 1] = scan[1][x]; rgbe[o + 2] = scan[2][x]; rgbe[o + 3] = scan[3][x]; }
  }
  const exp = new Float64Array(256).map((_, e) => (e ? 2 ** (e - 136) : 0));
  // typical brightness: geometric mean over the upper half
  let ls = 0, ln = 0;
  for (let y = 0; y < h / 2; y += 8) for (let x = 0; x < w; x += 8) {
    const o = (y * w + x) * 4, e = exp[rgbe[o + 3]];
    ls += Math.log(1e-6 + (0.2126 * rgbe[o] + 0.7152 * rgbe[o + 1] + 0.0722 * rgbe[o + 2]) * e); ln++;
  }
  const typical = Math.exp(ls / ln);
  const clamp = typical * 40;
  const k = typical * 4; // spends most of the 8 bits on clouds and glow, not on the darkest blue
  const sun = [0, 0, 0], dir = [0, 0, 0];
  const env = new Float64Array(EW * EH * 3);
  const out = Buffer.alloc(w * rows * 4);
  const bx = w / EW, by = h / 2 / EH;
  let peak = 0;
  for (let y = 0; y < rows; y++) {
    const el = Math.PI * (0.5 - (y + 0.5) / h);
    const dw = (2 * Math.PI / w) * (Math.PI / h) * Math.cos(el);
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4, e = exp[rgbe[o + 3]];
      let r = rgbe[o] * e, g = rgbe[o + 1] * e, b = rgbe[o + 2] * e;
      const n = Math.random() - 0.5;
      out[o] = Math.min(255, Math.max(0, Math.sqrt(r / (r + k)) * 255 + 0.5 + n));
      out[o + 1] = Math.min(255, Math.max(0, Math.sqrt(g / (g + k)) * 255 + 0.5 + n));
      out[o + 2] = Math.min(255, Math.max(0, Math.sqrt(b / (b + k)) * 255 + 0.5 + n));
      out[o + 3] = 255;
      if (y < h / 2) {
        const l = Math.max(r, g, b);
        if (l > peak) peak = l;
        if (l > clamp) {
          const s = clamp / l, d = 1 - s;
          sun[0] += r * d * dw; sun[1] += g * d * dw; sun[2] += b * d * dw;
          const a = ((x + 0.5) / w - 0.5) * 2 * Math.PI, wgt = l * d * dw;
          dir[0] += Math.cos(el) * Math.cos(a) * wgt; dir[1] += Math.sin(el) * wgt; dir[2] += Math.cos(el) * Math.sin(a) * wgt;
          r *= s; g *= s; b *= s;
        }
        const i = (Math.floor(y / by) * EW + Math.floor(x / bx)) * 3;
        env[i] += r; env[i + 1] += g; env[i + 2] += b;
      }
    }
  }
  const half = new Uint16Array(EW * EH * 3);
  const E = [0, 0, 0];
  for (let i = 0; i < env.length; i++) { env[i] /= bx * by; half[i] = toHalf(env[i]); }
  for (let y = 0; y < EH; y++) {
    const el = (Math.PI / 2) * (1 - (y + 0.5) / EH);
    const dw = (2 * Math.PI / EW) * (Math.PI / 2 / EH) * Math.cos(el) * Math.sin(el);
    for (let x = 0; x < EW; x++) for (let c = 0; c < 3; c++) E[c] += env[(y * EW + x) * 3 + c] * dw;
  }
  const len = Math.hypot(...dir) || 1;
  return { w, rows, h, out, half: Buffer.from(half.buffer), meta: { width: w, rows, fullHeight: h, k, clamp, peak, sunDir: dir.map((v) => v / len), sunIrradiance: sun, skyIrradiance: E, envWidth: EW, envHeight: EH } };
}

if (!isMainThread) {
  const r = process8k(await readFile(workerData.file));
  parentPort.postMessage({ ...r });
} else {
  const { SKIES } = await import('./fetch-assets.mjs');
  const { localServer, launchEdge } = await import('./lib/edge.mjs');
  const t = Date.now();
  const outDir = path.join(root, 'public', 'assets', 'sky');
  await mkdir(outDir, { recursive: true });
  const only = process.argv.slice(2), known = await readFile(path.join(outDir, 'sky.json'), 'utf8').then(JSON.parse, () => ({}));
  const meta = only.length ? known : {}, blobs = { '/': Buffer.from('<!doctype html><title>bake</title>') };
  const names = Object.entries(SKIES).filter(([n]) => !only.length || only.includes(n));
  const saved = [];
  const server = await localServer({}, blobs, async (name, data) => { await writeFile(path.join(outDir, name), data); saved.push(`${name} ${(data.length / 1e6).toFixed(1)} MB`); });
  const browser = await launchEdge();
  const page = await browser.newPage();
  await page.goto(server.url);
  const one = async ([name, id]) => {
    const r = await new Promise((ok, fail) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { file: path.join(root, '.cache/polyhaven/sky', `${id}.hdr`) } });
      w.once('message', ok); w.once('error', fail);
    });
    meta[name] = { id, ...r.meta };
    await writeFile(path.join(outDir, `${name}.bin`), r.half);
    blobs[`/raw/${name}`] = Buffer.from(r.out);
    await page.evaluate(async ({ name, w, rows }) => {
      const raw = new Uint8ClampedArray(await (await fetch(`/raw/${name}`)).arrayBuffer());
      const c = new OffscreenCanvas(w, rows);
      c.getContext('2d').putImageData(new ImageData(raw, w, rows), 0, 0);
      const b = await c.convertToBlob({ type: 'image/jpeg', quality: 1 });
      await fetch(`/save/${name}.jpg`, { method: 'POST', body: b });
    }, { name, w: r.w, rows: r.rows });
    delete blobs[`/raw/${name}`];
  };
  // two at a time keeps memory use moderate
  const q = [...names];
  await Promise.all([0, 1].map(async () => { for (let n = q.shift(); n; n = q.shift()) await one(n); }));
  await writeFile(path.join(outDir, 'sky.json'), JSON.stringify(meta, null, 1));
  await browser.close(); server.close();
  console.log(saved.join('\n'));
  for (const [n, m] of Object.entries(meta)) {
    const [x, y, z] = m.sunDir;
    console.log(n, 'k', m.k.toFixed(3), 'peak', m.peak.toFixed(0), 'sun el', (Math.asin(y) * 57.3).toFixed(1), 'az', (Math.atan2(z, x) * 57.3).toFixed(1), 'E sun', m.sunIrradiance.map((v) => v.toFixed(2)).join(','), 'E sky', m.skyIrradiance.map((v) => v.toFixed(2)).join(','));
  }
  console.log(`done in ${((Date.now() - t) / 1000).toFixed(0)} s`);
}

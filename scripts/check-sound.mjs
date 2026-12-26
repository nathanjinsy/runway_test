// Renders what can be heard in a few scenes to sound files, with the same code as the live airport, and measures them. No sound is played.
// node scripts/check-sound.mjs [scene ...]      results: shots/sound/<scene>.wav and .png (pitch over time, loudness below)
import path from 'node:path'; import { mkdir, writeFile } from 'node:fs/promises'; import { createServer } from 'vite'; import { launchEdge } from './lib/edge.mjs';

const root = path.resolve(import.meta.dirname, '..'), dir = path.join(root, 'shots/sound'); await mkdir(dir, { recursive: true });
/** `when` starts the scene, `lead` seconds earlier would be too late: the traffic is moved on until it is true. */
const SCENES = {
  'take-off': { kind: 'runway', time: 'day', seconds: 45, phase: 'take-off' }, landing: { kind: 'runway', time: 'day', seconds: 40, phase: 'approach', eta: 16 }, cockpit: { kind: 'pilot', time: 'sunset', seconds: 60, phase: 'approach', eta: 34 },
  window: { kind: 'wing', time: 'day', seconds: 50, phase: 'take-off' }, gate: { kind: 'gate', time: 'day', seconds: 60, phase: 'pushback' }, tower: { kind: 'tower', time: 'night', seconds: 40, phase: 'taxi-out' }, air: { kind: 'air', time: 'day', seconds: 30, phase: 'climb' }, pilotup: { kind: 'pilot', time: 'day', seconds: 45, phase: 'take-off' },
};
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--')), names = wanted.length ? wanted : Object.keys(SCENES), radio = !process.argv.includes('--no-radio');
const server = await createServer({ root, server: { port: 0, open: false }, logLevel: 'error' }); await server.listen(); const browser = await launchEdge();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); page.on('pageerror', (e) => console.log('page error', e.message)); page.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 300)); });
  await page.goto(`${server.resolvedUrls.local[0]}?capture`); await page.waitForFunction('window.demo', null, { timeout: 60000 });
  for (const name of names) {
    const r = await page.evaluate(async ({ s, radio }) => {
      const { demo } = window, t = demo.traffic({ seed: 11, dir: 1, maxPlanes: 8 }), { sim, view, cameras } = t; sim.advance(200); demo.camera.aspect = 1280 / 720;
      const fits = (p) => p.phase === s.phase && (s.eta === undefined || (p.eta < s.eta && p.eta > s.eta - 2)); view.skip(1500, () => sim.planes.some(fits)); const plane = sim.planes.find(fits); if (!plane) return null;
      cameras.set(s.kind, plane, false); cameras.update(0.03);
      const rate = 48000, ctx = new OfflineAudioContext(2, rate * s.seconds, rate), sound = new demo.Sound(sim, '/assets/', ctx), log = []; sound.setRadio(radio); sound.setOn(true); await Promise.all(sound.loading); sound.onSay = (x) => { if (x) log.push([ctx.currentTime, `${x.from}: ${x.parts.map((p) => p.show).join(' ')}`]); };
      let phase = plane.phase; const events = []; const warn = console.warn; console.warn = () => {};
      for (let k = 1; k < s.seconds * 30 - 2; k++) void ctx.suspend(k / 30).then(async () => {
        view.update(1 / 30); cameras.update(1 / 30); demo.camera.updateMatrixWorld(); sound.update({ camera: demo.camera, kind: cameras.kind, plane: cameras.plane, time: s.time, where: (p) => view.where(p) });
        if (plane.phase !== phase) { phase = plane.phase; events.push([k / 30, phase]); } await Promise.all(sound.loading); await ctx.resume();
      });
      const b = await ctx.startRendering(); console.warn = warn; const L = b.getChannelData(0), R = b.getChannelData(1);
      // --- loudness by second, and a picture: time to the right, pitch upwards
      const rows = [], N = 4096, W = 1200, H = 420, c = new OffscreenCanvas(W, H + 130), g = c.getContext('2d'), img = g.createImageData(W, H), cos = new Float32Array(N / 2), sin = new Float32Array(N / 2); for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / N); sin[i] = Math.sin((2 * Math.PI * i) / N); }
      const fft = (re, im) => { for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } } for (let len = 2; len <= N; len <<= 1) { const st = N / len; for (let i = 0; i < N; i += len) for (let k = 0; k < len / 2; k++) { const cr = cos[k * st], ci = -sin[k * st], a = i + k, q = a + len / 2, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr; re[q] = re[a] - xr; im[q] = im[a] - xi; re[a] += xr; im[a] += xi; } } };
      for (let x = 0; x < W; x++) { const at = Math.floor((x / W) * (L.length - N)), re = new Float32Array(N), im = new Float32Array(N); for (let i = 0; i < N; i++) re[i] = (L[at + i] + R[at + i]) * 0.5 * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); fft(re, im);
        for (let y = 0; y < H; y++) { const f = 40 * (12000 / 40) ** (1 - y / H), i = (f / rate) * N, a = Math.floor(i), m = Math.hypot(re[a], im[a]), db = 20 * Math.log10(m / N * 4 + 1e-7), v = Math.max(0, Math.min(1, (db + 92) / 72)); const o = (y * W + x) * 4; img.data[o] = 255 * Math.min(1, v * 1.8); img.data[o + 1] = 255 * Math.max(0, v * 1.6 - 0.5); img.data[o + 2] = 255 * Math.max(0.12, v < 0.5 ? v : 2 * v - 1); img.data[o + 3] = 255; } }
      g.fillStyle = '#111'; g.fillRect(0, 0, W, H + 130); g.putImageData(img, 0, 0); let peak = 0; for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
      const db = (v) => 20 * Math.log10(v + 1e-6); g.strokeStyle = '#6cf'; g.beginPath(); for (let x = 0; x < W; x++) { const a = Math.floor((x / W) * L.length), n = Math.floor(L.length / W); let q = 0; for (let i = a; i < a + n; i++) q += (L[i] ** 2 + R[i] ** 2) / 2; g.lineTo(x, H + 100 - Math.max(0, db(Math.sqrt(q / n)) + 60) * 1.6); } g.stroke();
      for (let sec = 0; sec < s.seconds; sec++) { let q = 0, l = 0, ri = 0; for (let i = sec * rate; i < (sec + 1) * rate; i++) { l += L[i] ** 2; ri += R[i] ** 2; } q = (l + ri) / 2; rows.push(`${db(Math.sqrt(q / rate)).toFixed(0)}`); }
      g.font = '12px sans-serif'; g.fillStyle = '#fff'; for (const f of [100, 300, 1000, 3000, 10000]) g.fillText(`${f} Hz`, 4, H * (1 - Math.log(f / 40) / Math.log(300)) + 4); for (const [at, what] of events) { const x = (at / s.seconds) * W; g.fillRect(x, 0, 1, H + 100); g.fillText(what, x + 3, 14); } for (let q = 0; q < s.seconds; q += 5) g.fillText(`${q}`, (q / s.seconds) * W, H + 126); g.fillStyle = '#ff8'; log.forEach(([at, what], i) => g.fillText(what.slice(0, 60), Math.min(W - 330, (at / s.seconds) * W), H + 14 + (i % 3) * 12));
      const wav = new Uint8Array(44 + L.length * 4), v = new DataView(wav.buffer), put = (o, t) => [...t].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0))); put(0, 'RIFF'); v.setUint32(4, 36 + L.length * 4, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); put(36, 'data'); v.setUint32(40, L.length * 4, true); for (let i = 0; i < L.length; i++) { v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true); }
      const b64 = async (blob) => { const u = new Uint8Array(await blob.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t); };
      return { flight: `${plane.flight} ${plane.spec.name}`, rows: rows.join(' '), peak: peak.toFixed(2), events: events.map(([a, w]) => `${a.toFixed(0)} s ${w}`).join(', '), log: log.map(([a, w]) => `${a.toFixed(1)} ${w}`), png: await b64(await c.convertToBlob()), wav: await b64(new Blob([wav])) };
    }, { s: SCENES[name], radio });
    if (!r) { console.log(`${name}: no such moment`); continue; }
    await writeFile(path.join(dir, `${name}.png`), Buffer.from(r.png, 'base64')); await writeFile(path.join(dir, `${name}.wav`), Buffer.from(r.wav, 'base64'));
    console.log(`${name}: ${r.flight}, peak ${r.peak}, ${r.events}\n  dB by second: ${r.rows}`); for (const l of r.log) console.log(`    ${l}`);
  }
} finally { await browser.close(); await server.close(); }

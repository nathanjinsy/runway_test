// Makes everything recorded that can be heard: the voices of the radio, birds and crickets. Engines, tyres and wind are worked out live.
// Every part of a sentence (src/sim/phrases.ts) is spoken once by the free voice model Kokoro and kept in .cache/voice/takes; parts that are
// there already are skipped. "pack" trims them, makes them equally loud, and writes public/assets/voice and public/assets/sound.
//   node scripts/bake-sounds.mjs speak     about 20 minutes; needs: npm install --prefix .cache/voice kokoro-js
//   node scripts/bake-sounds.mjs pack
import path from 'node:path'; import os from 'node:os'; import { createHash } from 'node:crypto'; import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs'; import { mkdir, readFile, writeFile } from 'node:fs/promises'; import { createServer } from 'vite'; import { launchEdge, localServer } from './lib/edge.mjs';

const root = path.resolve(import.meta.dirname, '..'), cache = path.join(root, '.cache/voice'), takes = path.join(cache, 'takes'), out = path.join(root, 'public/assets/voice');
/** Who speaks, and how fast. People on the radio speak quickly; the altimeter does not. */
const CAST = {
  tower: ['am_michael', 1.2], ground: ['af_sarah', 1.22], pilot0: ['am_fenrir', 1.25], pilot1: ['am_puck', 1.22], pilot2: ['am_eric', 1.25], pilot3: ['af_nova', 1.25], pilot4: ['am_liam', 1.25], pilot5: ['am_onyx', 1.2],
  pilot6: ['am_echo', 1.25], pilot7: ['af_aoede', 1.25], altimeter: ['am_adam', 1.0], mate: ['am_liam', 1.1],
};
const vite = await createServer({ root, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const { script, CALLS } = await vite.ssrLoadModule('/src/sim/phrases.ts'), { ALL_STANDS, ARRIVALS, DEPARTURES } = await vite.ssrLoadModule('/src/sim/routes.ts');
const lines = { ...script(ALL_STANDS, Object.keys(ARRIVALS), Object.keys(DEPARTURES)), altimeter: [...CALLS.heights.map((h) => h[1]), CALLS.retard], mate: [CALLS.eighty, CALLS.hundred, CALLS.v1, CALLS.rotate, CALLS.positive, CALLS.gear] };
await vite.close();
const all = Object.entries(lines).flatMap(([who, l]) => l.map((say) => { const [voice, speed] = CAST[who]; return { who, say, voice, speed, file: path.join(takes, `${createHash('sha1').update(`${voice} ${speed} ${say}`).digest('hex').slice(0, 16)}.f32`) }; }));

if (process.argv[2] === 'speak') {
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); await mkdir(takes, { recursive: true });
  const load = (p) => import(pathToFileURL(path.join(cache, 'node_modules', p)).href);
  const { env } = await load('@huggingface/transformers/dist/transformers.node.mjs'); env.cacheDir = path.join(cache, 'models');
  const { KokoroTTS } = await load('kokoro-js/dist/kokoro.js'), tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'fp32', device: 'cpu' });
  const todo = all.filter((a) => !existsSync(a.file)), t0 = Date.now(); console.log(`${todo.length} of ${all.length} parts to speak`);
  for (const [i, a] of todo.entries()) {
    const { audio } = await tts.generate(a.say, { voice: a.voice, speed: a.speed });
    await writeFile(a.file, Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength));
    if (i % 50 === 49) console.log(`${i + 1} spoken, ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  console.log(`all ${all.length} parts are there, ${Math.round((Date.now() - t0) / 1000)} s`); process.exit(0);
}

// ---- pack: the browser turns the recordings into small Opus files
const missing = all.filter((a) => !existsSync(a.file)); if (missing.length) { console.log(`${missing.length} parts have not been spoken yet`); if (!process.argv.includes('--some')) process.exit(1); }
const saved = {}, server = await localServer({ '/lib/': path.join(root, 'node_modules/mediabunny/dist/bundles'), '/takes/': takes, '/raw/': path.join(root, '.cache/sound/raw') }, { '/': Buffer.from('<!doctype html><title>pack</title>') }, (name, data) => { saved[name] = data; });
const browser = await launchEdge();
try {
  const page = await browser.newPage(); page.on('pageerror', (e) => console.log(e.message)); await page.goto(`${server.url}/`);
  await page.evaluate(async () => {
    const mb = await import('/lib/mediabunny.mjs'), encode = async (buffer, bitrate, format) => { const target = new mb.BufferTarget(), out = new mb.Output({ format, target }), source = new mb.AudioBufferSource({ codec: 'opus', bitrate }); out.addAudioTrack(source); await out.start(); await source.add(buffer); source.close(); await out.finalize(); return target.buffer; };
    /** Cuts the silence off both ends, and makes the speech as loud as the rest. */
    window.voice = async (file) => {
      const d = new Float32Array(await (await fetch(`/takes/${file}`)).arrayBuffer()), rate = 24000, win = 240, loud = []; for (let i = 0; i + win <= d.length; i += win) { let s = 0; for (let k = i; k < i + win; k++) s += d[k] * d[k]; loud.push(Math.sqrt(s / win)); }
      const top = [...loud].sort((a, b) => b - a)[Math.floor(loud.length * 0.1)], edge = Math.max(0.002, top * 0.03), a = Math.max(0, loud.findIndex((v) => v > edge) - 5), z = Math.min(loud.length, loud.length - [...loud].reverse().findIndex((v) => v > edge) + 4);
      const from = a * win, n = (z - a) * win; let sum = 0, count = 0; for (let i = a; i < z; i++) if (loud[i] > top * 0.2) { sum += loud[i] ** 2; count++; }
      const g = 0.13 / Math.sqrt(sum / count), b = new AudioBuffer({ length: n, sampleRate: rate, numberOfChannels: 1 }), o = b.getChannelData(0); for (let i = 0; i < n; i++) o[i] = Math.max(-0.98, Math.min(0.98, d[from + i] * g)) * Math.min(1, i / 60, (n - i) / 200);
      const bytes = new Uint8Array(await encode(b, 26000, new mb.OggOutputFormat())); let text = ''; for (const v of bytes) text += String.fromCharCode(v); return { data: btoa(text), seconds: Math.round((n / rate) * 100) / 100 };
    };
    window.nature = async (file, start, seconds, level, name, top) => {
      const c = new OfflineAudioContext(2, 48000, 48000), all = await c.decodeAudioData(await (await fetch(`/raw/${file}`)).arrayBuffer()), n = Math.round(seconds * 48000), o = new OfflineAudioContext(2, n, 48000), s = o.createBufferSource(), h = o.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = 260; s.buffer = all; let last = h; s.connect(h);
      if (top) for (const q of [0.51, 0.6, 0.9, 2.56]) { const f = o.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = top; f.Q.value = 20 * Math.log10(q); last.connect(f); last = f; } // field crickets by day are louder than the birds
      last.connect(o.destination); s.start(0, start);
      const b = await o.startRendering(); let sum = 0; for (const v of b.getChannelData(0)) sum += v * v; const g = level / Math.sqrt(sum / n); let peak = 0; for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) { d[i] = Math.max(-0.95, Math.min(0.95, d[i] * g)); peak = Math.max(peak, Math.abs(d[i])); } }
      const bytes = await encode(b, 72000, new mb.WebMOutputFormat()); await fetch(`/save/${name}`, { method: 'POST', body: bytes }); return `${name}: ${all.duration.toFixed(0)} s recorded, ${seconds} s used, ${Math.round(bytes.byteLength / 1024)} kB, peak ${peak.toFixed(2)}`;
    };
  });
  await mkdir(path.join(root, 'public/assets/sound'), { recursive: true });
  for (const [file, start, seconds, level, name] of [['1911.mp3', 8, 44, 0.1, 'birds.webm', 3500], ['1880.mp3', 30, 40, 0.1, 'crickets.webm']]) { console.log(await page.evaluate((a) => window.nature(...a), [file, start, seconds, level, name])); await writeFile(path.join(root, 'public/assets/sound', name), saved[name]); }
  await mkdir(out, { recursive: true }); const index = {}; let total = 0, seconds = 0;
  for (const who of Object.keys(lines)) {
    const mine = all.filter((a) => a.who === who && existsSync(a.file)), chunks = []; index[who] = {}; let at = 0;
    for (let i = 0; i < mine.length; i += 12) { // a dozen at a time
      const group = mine.slice(i, i + 12), done = await page.evaluate((files) => Promise.all(files.map((f) => window.voice(f))), group.map((a) => path.basename(a.file)));
      done.forEach((d, k) => { const b = Buffer.from(d.data, 'base64'); index[who][group[k].say] = [at, b.length, d.seconds]; at += b.length; seconds += d.seconds; chunks.push(b); });
    }
    await writeFile(path.join(out, `${who}.bin`), Buffer.concat(chunks)); total += at; console.log(`${who}: ${mine.length} parts, ${Math.round(at / 1024)} kB`);
  }
  await writeFile(path.join(out, 'index.json'), JSON.stringify(index)); console.log(`${Math.round(seconds / 60)} minutes of speech, ${(total / 1e6).toFixed(1)} MB`);
} finally { await browser.close(); server.close(); }

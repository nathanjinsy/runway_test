// Makes the finished film, in steps that can be repeated one by one:
// node scripts/render-film.mjs sheet [scene ...]    small pictures of every scene on one sheet, in shots/
// node scripts/render-film.mjs still scene@seconds ... [--samples=32] [--bend=0]    single full-size frames, in shots/; bend = strength of the hot air
// node scripts/render-film.mjs frames [scene ...] [--samples=32] [--again]    every frame in full quality, in .cache/film/
//        A scene whose frames are all there is skipped, so the work can be stopped and continued.
// node scripts/render-film.mjs cut [--rate=6] [--out=file.mp4]    joins the frames into the film; rate in megabits per second
//        --scene=hot-air makes a film of one scene only, --size=960x540 a smaller one.
// node scripts/render-film.mjs check [--out=file.mp4]    decodes the film and compares every picture with its frames
// --draft makes a small, quick version of everything, in .cache/film-draft/
// --long takes the scenes of the film with sound, in .cache/film-long/; scripts/film-sound.mjs makes the rest of that film
import path from 'node:path';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { toX, toY } from './lib/drawing.mjs';
import { launchEdge, localServer } from './lib/edge.mjs';

const args = process.argv.slice(2), opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d, [part = 'sheet', ...only] = args.filter((a) => !a.startsWith('--'));
const root = path.resolve(import.meta.dirname, '..'), draft = args.includes('--draft'), long = args.includes('--long'), store = path.join(root, '.cache', `film${long ? '-long' : ''}${draft ? '-draft' : ''}`), shots = path.join(root, 'shots');
const problems = [], samples = Number(opt('samples', part === 'sheet' || draft ? 6 : 32)), [W, H] = opt('size', draft ? '640x360' : '1920x1080').split('x').map(Number), FPS = 30, one = opt('scene');

/** The window in which the control panel is shown: 1440 x 810 units, 1920 x 1080 pixels. */
const SCREEN = { viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 / 3 };
/** The real page, without its controls. Chance is replaced by numbers that repeat, so that every run gives the same film. */
async function open() {
  const server = await createServer({ root, server: { port: 0, open: false, watch: null, hmr: false }, logLevel: 'error' }); await server.listen();
  const browser = await launchEdge(), page = await browser.newPage(long ? SCREEN : { viewport: { width: 640, height: 360 } });
  page.on('pageerror', (e) => problems.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text().slice(0, 700)); });
  await page.addInitScript(() => { let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; });
  await page.goto(`${server.resolvedUrls.local[0]}?capture&planes=8${part === 'frames' && !draft ? '&sharp=1' : ''}`);
  await page.waitForFunction('window.demo || document.querySelector("#status")?.textContent.startsWith("Could not")', null, { timeout: 90000 });
  const scenes = await page.evaluate((long) => window.demo.film[long ? 'long' : 'scenes'].map((s) => ({ name: s.name, seconds: s.seconds, time: s.time, melt: s.melt, panel: !!s.panel })), long);
  // a page can play only one scene with the control panel
  const fresh = async () => { await page.reload(); await page.waitForFunction('window.demo', null, { timeout: 90000 }); };
  return { page, fresh, scenes: scenes.filter((s) => (only.length ? only.some((o) => o.split('@')[0] === s.name) : s.name !== 'hot-air')), close: async () => { await browser.close(); await server.close(); } };
}

if (part === 'sheet') {
  await mkdir(shots, { recursive: true });
  const { page, scenes, fresh, close } = await open(), columns = Number(opt('columns', 4)), [w, h] = opt('size', '480x270').split('x').map(Number);
  try {
    for (const s of scenes) {
      if (s.panel) {
        // the page itself, with everything that lies over the picture
        await fresh(); const seconds = opt('at')?.split(',').map(Number) ?? Array.from({ length: columns * Number(opt('rows', 2)) }, (_, i, a) => (s.seconds - 0.05) * (i / (columns * Number(opt('rows', 2)) - 1)));
        await page.evaluate(async (name) => { const d = window.demo; d.resize(960, 540); window.play = await d.film.open(name); window.nr = 0; }, s.name);
        for (const [i, t] of seconds.entries()) {
          const text = await page.evaluate(async ({ t, samples }) => { const { play } = window, n = Math.max(1, Math.round(t * 30)); while (window.nr < n - 1) { await play.skip(); window.nr++; } if (window.nr < n) { window.demo.pipe.cut(); await play.frame(samples); window.nr++; } play.old.style.opacity = play.over; const p = play.cameras.plane; return `${play.t.toFixed(1)}: ${play.cameras.kind} ${p?.flight ?? ''} ${p?.spec.id ?? ''} ${p?.phase ?? ''} | ${document.querySelector('#news').textContent}`; }, { t, samples });
          await page.waitForTimeout(400); await page.screenshot({ path: path.join(shots, `sheet-${s.name}-${i}.jpg`), type: 'jpeg', quality: 85, scale: 'css' }); console.log(`${s.name} ${text}`);
        }
        await fresh(); continue;
      }
      const r = await page.evaluate(async ({ name, samples, columns, rows, w, h, long }) => {
        const d = window.demo, scene = long ? d.film.named(name) : d.film.scenes.find((x) => x.name === name), t0 = performance.now(); d.resize(w, h);
        const play = await d.film.player().open(scene), n = columns * rows, sheet = Object.assign(document.createElement('canvas'), { width: columns * w, height: rows * h }), c = sheet.getContext('2d'), text = [];
        c.font = '600 15px Segoe UI'; let done = 0;
        for (let i = 0; i < n; i++) {
          const at = Math.round(((play.frames - 1) * i) / (n - 1)); while (done < at) { play.skip(); done++; }
          if (i === 0) d.pipe.cut(); await play.frame(samples); done++;
          const x = (i % columns) * w, y = Math.floor(i / columns) * h; c.drawImage(document.querySelector('#view'), x, y, w, h);
          const p = play.plane, label = `${play.at.toFixed(1)} s  ${p.flight} ${p.phase} ${Math.round(p.v * 1.944)} kt ${Math.round(p.y)} m`; c.fillStyle = '#000a'; c.fillRect(x, y, c.measureText(label).width + 12, 21); c.fillStyle = '#fff'; c.fillText(label, x + 6, y + 15);
          text.push(`${play.at.toFixed(1)}: ${p.x.toFixed(0)}, ${p.y.toFixed(0)}, ${p.z.toFixed(0)}`);
        }
        play.close();
        return { jpg: sheet.toDataURL('image/jpeg', 0.88).split(',')[1], text: `${p2(play.plane)} | ${text.join(' | ')}`, ms: performance.now() - t0 };
        function p2(p) { return `${p.flight} ${p.livery} ${p.spec.id}`; }
      }, { name: s.name, samples, columns, rows: Number(opt('rows', 2)), w, h, long });
      await writeFile(path.join(shots, `sheet-${s.name}.jpg`), Buffer.from(r.jpg, 'base64')); console.log(`${s.name} (${s.seconds} s, ${s.time}): ${r.text}, ${(r.ms / 1000).toFixed(1)} s`);
    }
  } catch (e) { console.log('stopped:', e.message.slice(0, 900)); } finally { await close(); }
}
if (part === 'still') {
  await mkdir(shots, { recursive: true });
  const { page, close } = await open();
  try {
    for (const o of only) {
      const [name, at = '0'] = o.split('@'), r = await page.evaluate(async ({ name, at, samples, bend }) => {
        const d = window.demo; d.world.stage.heat.uniforms.uBend.value *= bend; d.resize(1920, 1080); const play = await d.film.player().open(d.film.scenes.find((s) => s.name === name)), t0 = performance.now();
        for (let i = Math.round(at * 30) - 1; i > 0; i--) play.skip(); d.pipe.cut(); await play.frame(2); const t = performance.now(); await play.frame(samples); const jpg = document.querySelector('#view').toDataURL('image/jpeg', 0.93).split(',')[1], ms = performance.now() - t, e = d.camera.position; play.close();
        const p = play.plane; return { jpg, text: `${p.flight} ${p.phase} at ${p.x.toFixed(0)}, ${p.y.toFixed(0)}, ${p.z.toFixed(0)}; camera ${e.x.toFixed(0)}, ${e.y.toFixed(1)}, ${e.z.toFixed(0)}, ${d.camera.fov.toFixed(1)} degrees; ${Math.round(ms)} ms (${Math.round(t - t0)} ms to get there)` };
      }, { name, at: Number(at), samples, bend: Number(opt('bend', 1)) });
      await writeFile(path.join(shots, `still-${o.replace('@', '-')}${opt('bend') ? `-bend${opt('bend')}` : ''}.jpg`), Buffer.from(r.jpg, 'base64')); console.log(`${o}: ${r.text}`);
    }
  } catch (e) { console.log('stopped:', e.message.slice(0, 900)); } finally { await close(); }
}
if (part === 'frames') {
  const { page, scenes, fresh, close } = await open(), begun = Date.now(); let made = 0;
  // the drawing as a net of points on the ground: where each lies on the photo at first, and where once it is bent onto the airport
  const S = 1.347, x0 = -1057 * S, z0 = -775 * S, NX = 80, NZ = 62, net = [];
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const x = x0 + (2045 * S * i) / NX, z = z0 + (1600 * S * j) / NZ; net.push(x, z, i / NX, j / NZ, toX(x, z) / 2045, toY(x, z) / 1600); }
  try {
    await page.exposeFunction('keep', async (name, n, data) => { await writeFile(path.join(store, name, `${String(n).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64')); });
    for (const s of scenes) {
      const dir = path.join(store, s.name), want = Math.round(s.seconds * FPS), have = existsSync(dir) ? (await readdir(dir)).length : 0;
      if (have === want && !args.includes('--again')) { console.log(`${s.name}: all ${want} frames are there`); continue; }
      await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
      if (s.panel) await fresh();
      const t0 = Date.now(), total = await page.evaluate(async ({ name, samples, W, H, net, NX, NZ, long }) => {
        const d = window.demo, T = d.THREE, canvas = document.querySelector('#view'); d.resize(W, H);
        // an old picture that fades out over the new one is part of the frame
        const both = new OffscreenCanvas(W, H).getContext('2d', { alpha: false }), jpg = async () => { const b = await both.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.96 }), u = new Uint8Array(await b.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t); };
        const play = long ? await d.film.open(name) : await d.film.player().open(d.film.scenes.find((x) => x.name === name)), ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
        let paper = null;
        if (name === 'map') {
          const g = new T.BufferGeometry(), at = [], a = [], b = [], idx = []; for (let i = 0; i < net.length; i += 6) { at.push(net[i], 0, net[i + 1]); a.push(net[i + 2], net[i + 3]); b.push(net[i + 4], net[i + 5]); }
          for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * (NX + 1) + i; idx.push(k, k + NX + 1, k + 1, k + 1, k + NX + 1, k + NX + 2); }
          g.setAttribute('position', new T.Float32BufferAttribute(at, 3)); g.setAttribute('aFlat', new T.Float32BufferAttribute(a, 2)); g.setAttribute('aBent', new T.Float32BufferAttribute(b, 2)); g.setIndex(idx);
          const map = await new T.TextureLoader().loadAsync('/reference/sketch.jpg'); map.colorSpace = T.NoColorSpace; map.anisotropy = 8;
          const m = new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide, uniforms: { map: { value: map }, bend: { value: 0 }, alpha: { value: 1 } },
            vertexShader: 'attribute vec2 aFlat, aBent; uniform float bend; varying vec2 vU, vE; void main() { vE = aFlat; vU = mix(aFlat, aBent, bend); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
            // white paper goes first, so that the coloured lines stay a little longer
            fragmentShader: 'uniform sampler2D map; uniform float alpha; varying vec2 vU, vE; void main() { vec3 c = texture2D(map, vec2(vU.x, 1.0 - vU.y)).rgb; float ink = clamp(1.15 * (max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b))) + 0.9 * (0.62 - dot(c, vec3(0.333))), 0.0, 1.0); vec2 e = min(vE, 1.0 - vE); float edge = mix(1.0, smoothstep(0.0, 0.08, min(e.x, e.y)), step(alpha, 0.999)); gl_FragColor = vec4(c, clamp(alpha * (1.0 + 0.8 * ink * (1.0 - alpha)), 0.0, 1.0) * edge); }' });
          const world = new T.Scene(), mesh = new T.Mesh(g, m); mesh.frustumCulled = false; world.add(mesh);
          paper = (t) => { const alpha = 1 - ease((t - 2.6) / 2.0); if (alpha <= 0) return 0; m.uniforms.alpha.value = alpha; m.uniforms.bend.value = ease((t - 1.9) / 2.3); d.renderer.setRenderTarget(null); d.renderer.render(world, d.camera); return alpha; };
        }
        for (let n = 1; n <= play.frames; n++) {
          if (paper && n / 30 < 2.4) { play.skip(); d.camera.updateMatrixWorld(true); d.pipe.cut(); } else await play.frame(samples);
          paper?.(n / 30);
          if (play.over > 0) { both.globalAlpha = 1; both.drawImage(canvas, 0, 0); both.globalAlpha = play.over; both.drawImage(play.old, 0, 0, W, H); await window.keep(name, n, await jpg()); }
          else await window.keep(name, n, canvas.toDataURL('image/jpeg', 0.96).split(',')[1]);
        }
        play.close?.(); return play.frames;
      }, { name: s.name, samples, W, H, net, NX, NZ, long }); if (s.panel) await fresh();
      made += total; console.log(`${s.name}: ${total} frames, ${((Date.now() - t0) / 1000 / total).toFixed(2)} s each; ${((Date.now() - begun) / 60000).toFixed(1)} minutes so far`);
    }
  } catch (e) { console.log('stopped:', e.message.slice(0, 900)); } finally { await close(); }
}

if (part === 'cut' || part === 'check') {
  // the list of pictures: which frames each one is mixed from
  const listing = await createServer({ root, server: { middlewareMode: true, watch: null }, appType: 'custom', logLevel: 'error' }), { SCENES, HOT_AIR } = await listing.ssrLoadModule('/src/film/scenes.ts'); await listing.close();
  const plan = []; let start = 0;
  for (const s of one ? [...SCENES, HOT_AIR].filter((q) => q.name === one) : SCENES) {
    const n = Math.round(s.seconds * FPS), over = one ? 0 : Math.round(s.melt * FPS); start -= over;
    for (let i = 0; i < n; i++) { const at = start + i, f = `/frames/${s.name}/${String(i + 1).padStart(4, '0')}.jpg`; if (i < over) plan[at] = { a: plan[at].a, b: f, k: (i + 1) / (over + 1) }; else plan[at] = { a: f }; }
    start += n;
  }
  const dark = one ? 0 : Math.round(1.3 * FPS); for (let i = 0; i < dark; i++) plan[plan.length - 1 - i].dim = Math.min(1, i / (dark - 4));
  const out = path.resolve(root, opt('out', draft ? '.cache/film-draft/film.mp4' : 'review/step6/film.mp4')); let saved = null;
  await mkdir(path.dirname(out), { recursive: true });
  const html = '<!doctype html><link rel="icon" href="data:,"><canvas id="c"></canvas><script type="module">import * as mb from "/mb/mediabunny.mjs"; window.mb = mb;</script>';
  const server = await localServer({ '/frames/': store, '/mb/': path.join(root, 'node_modules/mediabunny/dist/bundles'), '/out/': path.dirname(out) }, { '/': html }, async (_, data) => { saved = data; });
  const browser = await launchEdge(), page = await browser.newPage();
  page.on('pageerror', (e) => problems.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 700)); });
  try {
    await page.goto(server.url); await page.waitForFunction('window.mb');
    const r = await page.evaluate(async ({ plan, W, H, FPS, rate, part, file }) => {
      const load = async (u) => createImageBitmap(await (await fetch(u)).blob()), smooth = (k) => k * k * (3 - 2 * k), known = new Map();
      const pic = (u) => { if (!known.has(u)) known.set(u, load(u)); return known.get(u); };
      const compose = async (g, p, w, h) => { g.globalAlpha = 1; g.drawImage(await pic(p.a), 0, 0, w, h); if (p.b) { g.globalAlpha = smooth(p.k); g.drawImage(await pic(p.b), 0, 0, w, h); } if (p.dim !== undefined && p.dim < 1) { g.globalAlpha = 1 - smooth(p.dim); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); } g.globalAlpha = 1; };
      const forget = async (i) => { const near = new Set(plan.slice(Math.max(0, i - 1), i + 8).flatMap((p) => [p.a, p.b])); for (const [u, b] of known) if (!near.has(u)) { known.delete(u); (await b).close(); } };
      const M = window.mb, canvas = document.querySelector('#c'); canvas.width = W; canvas.height = H; const t0 = performance.now();
      if (part === 'cut') {
        const g = canvas.getContext('2d', { alpha: false }), target = new M.BufferTarget(), out = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target }); let config;
        const source = new M.CanvasSource(canvas, { codec: 'avc', quality: new M.Quality({ bitrate: rate * 1e6, bitrateMode: 'variable' }), keyFrameInterval: 2, latencyMode: 'quality', onEncoderConfig: (c) => { config = `${c.codec}, ${c.hardwareAcceleration ?? 'any'} encoder`; } });
        out.addVideoTrack(source, { frameRate: FPS }); await out.start();
        for (let i = 0; i < plan.length; i++) { for (const p of plan.slice(i, i + 6)) { void pic(p.a); if (p.b) void pic(p.b); } await compose(g, plan[i], W, H); await source.add(i / FPS, 1 / FPS); await forget(i); }
        await out.finalize(); await fetch('/save/film.mp4', { method: 'POST', body: target.buffer });
        return `${plan.length} pictures, ${(plan.length / FPS).toFixed(1)} s, ${(target.buffer.byteLength / 1e6).toFixed(1)} MB, ${config}, made in ${((performance.now() - t0) / 1000).toFixed(0)} s`;
      }
      // every picture of the film beside the one it was made from
      const w = 160, h = 90, make = (x, y, often) => new OffscreenCanvas(x, y).getContext('2d', { alpha: false, willReadFrequently: often }), one = make(w, h, true), two = make(w, h, true), big = make(W, H, false); one.imageSmoothingQuality = two.imageSmoothingQuality = 'medium';
      const input = new M.Input({ formats: M.ALL_FORMATS, source: new M.BlobSource(await (await fetch(file)).blob()) }), track = await input.getPrimaryVideoTrack(), sink = new M.VideoSampleSink(track), off = []; let i = 0, late = 0;
      for await (const s of sink.samples()) {
        if (Math.abs(s.timestamp - i / FPS) > 0.002) late++;
        // both go through the same full-size canvas, so that they are made small in the same way
        s.draw(big, 0, 0, W, H); s.close(); one.drawImage(big.canvas, 0, 0, w, h); await compose(big, plan[i], W, H); two.drawImage(big.canvas, 0, 0, w, h); await forget(i); for (const p of plan.slice(i + 1, i + 5)) void pic(p.a);
        const a = one.getImageData(0, 0, w, h).data, b = two.getImageData(0, 0, w, h).data; let sum = 0, worst = 0; for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) { let q = 0; for (let v = 0; v < 10; v++) for (let u = 0; u < 10; u++) { const k = ((y * 10 + v) * w + x * 10 + u) * 4; q += Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]); } sum += q; worst = Math.max(worst, q / 300); }
        off.push([sum / (w * h * 3), worst]); i++;
      }
      const mean = off.reduce((n, o) => n + o[0], 0) / off.length, bad = off.map((o, k) => [k, o]).filter(([, o]) => o[1] > 14).map(([k, o]) => `${(k / FPS).toFixed(2)} s: ${o[1].toFixed(0)}`), top = [...off].sort((a, b) => b[1] - a[1])[0];
      return `${track.displayWidth} x ${track.displayHeight}, ${await track.getCodecParameterString()}; ${i} of ${plan.length} pictures decoded, ${late} at a wrong time; difference on average ${mean.toFixed(2)} of 255, worst part of any picture ${top[1].toFixed(1)}; damaged pictures: ${bad.length ? bad.slice(0, 12).join(', ') : 'none'}; ${((performance.now() - t0) / 1000).toFixed(0)} s`;
    }, { plan, W, H, FPS, rate: Number(opt('rate', draft ? 2 : 5.4)), part, file: `/out/${path.basename(out)}` });
    if (saved) await writeFile(out, saved); console.log(`${path.relative(root, out)}: ${r}`);
  } catch (e) { console.log('stopped:', e.message.slice(0, 900)); } finally { await browser.close(); server.close(); }
}
if (problems.length) console.log(`PAGE MESSAGES (${problems.length}):\n${[...new Set(problems)].slice(0, 5).join('\n---\n')}`);

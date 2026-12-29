// Makes the film with sound (review/film/airport.mp4) from its scenes in src/film/long.ts. First draw the pictures:
// node scripts/render-film.mjs frames --long [scene ...]
// Then, each of these on its own; the results are kept in .cache/film-long/:
// node scripts/film-sound.mjs radio               what tower and pilots say: radio.wav, and radio.json with the words and their times
// node scripts/film-sound.mjs sound [scene ...]    what can be heard at the camera of each scene, worked out in step with the pictures
// node scripts/film-sound.mjs panel [scene ...]    the control panel, the mouse and the texts as pictures without background; panel radio: only the texts of the other scenes
// node scripts/film-sound.mjs mix                 joins all sounds: film.wav, with a picture of the loudness, film.png
// node scripts/film-sound.mjs cut [--rate=5] [--out=file.mp4]      joins pictures, panel and sound into the film
// node scripts/film-sound.mjs check [--out=file.mp4]     decodes the film, and compares every picture and the sound with what they were made from
import path from 'node:path';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { GPU_ARGS, launchEdge, localServer } from './lib/edge.mjs';

const args = process.argv.slice(2), opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d, [part = 'radio', ...only] = args.filter((a) => !a.startsWith('--'));
const root = path.resolve(import.meta.dirname, '..'), store = path.join(root, '.cache/film-long'), FPS = 30, W = 1920, H = 1080, RATE = 48000, problems = [];
/** Seconds of sound before and after each scene, so that sounds can flow into each other at a cut. */
const EARLY = 1, LATE = 1;
const note = (page) => { page.on('pageerror', (e) => problems.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text().slice(0, 500)); }); };

/** Runs in the page: a sound as a wave file, in letters that can be handed over. */
const TOOLS = () => {
  window.toWav = async (b) => {
    const L = b.getChannelData(0), R = b.getChannelData(1), u = new Uint8Array(44 + L.length * 4), v = new DataView(u.buffer), put = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    put(0, 'RIFF'); v.setUint32(4, 36 + L.length * 4, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, b.sampleRate, true); v.setUint32(28, b.sampleRate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); put(36, 'data'); v.setUint32(40, L.length * 4, true);
    for (let i = 0; i < L.length; i++) { v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true); }
    let t = ''; for (let i = 0; i < u.length; i += 32766) t += btoa(String.fromCharCode(...u.subarray(i, i + 32766))); return t;
  };
  window.peak = (b) => { let p = 0; for (let c = 0; c < b.numberOfChannels; c++) for (const x of b.getChannelData(c)) p = Math.max(p, Math.abs(x)); return p; };
  window.loud = (b, from, to) => { let q = 0, n = 0; for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = Math.max(0, Math.round(from * b.sampleRate)); i < Math.min(d.length, Math.round(to * b.sampleRate)); i++) { q += d[i] * d[i]; n++; } } return 10 * Math.log10(q / Math.max(1, n) + 1e-10); };
};

/** The real page. Nothing is drawn here, so the smallest textures will do. */
async function airport() {
  const server = await createServer({ root, server: { port: 0, open: false, watch: null, hmr: false }, logLevel: 'error' }); await server.listen();
  const browser = await launchEdge(), page = await browser.newPage({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 / 3 }); note(page);
  await page.addInitScript(() => { let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }); await page.addInitScript(TOOLS);
  const load = async () => { await page.goto(`${server.resolvedUrls.local[0]}?capture&planes=8&sharp=0.125`); await page.waitForFunction('window.demo', null, { timeout: 90000 }); };
  await load(); return { page, load, close: async () => { await browser.close(); await server.close(); } };
}
/** Where the scenes lie in the film, without a browser. */
async function plan() {
  const s = await createServer({ root, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' }), { LONG, TALKS, lay, hasPanel } = await s.ssrLoadModule('/src/film/long.ts'); await s.close();
  return { ...lay(), scenes: LONG.map((x) => ({ name: x.name, seconds: x.seconds, panel: hasPanel(x) })), talks: TALKS };
}
const film = await plan(), startOf = (name) => film.parts.find((p) => p.name === name).from / FPS, wanted = film.scenes.filter((s) => !only.length || only.includes(s.name));
const radioLog = async () => JSON.parse(await readFile(path.join(store, 'radio.json'), 'utf8'));
await mkdir(store, { recursive: true });

if (part === 'plan') { for (const p of film.parts) console.log(`${(p.from / FPS).toFixed(1).padStart(6)}  ${p.name}, ${(p.frames / FPS).toFixed(1)} s`); console.log(`${(film.frames / FPS).toFixed(1)} s, ${film.frames} pictures`); }

if (part === 'radio') {
  const { page, close } = await airport();
  try {
    const r = await page.evaluate(async ({ talks, seconds, RATE }) => {
      const d = window.demo, F = d.film, plan = [], text = (s) => `${s.from}: ${s.parts.map((p) => p.show).join(' ')}`;
      for (const t of talks) {
        // the same traffic as in the scene; everything somebody would say is written down
        const s = F.named(t.of ?? t.scene), found = F.findScene(s), sim = F.trafficOf(s), radio = new d.Radio(sim), all = []; let turned = false;
        const until = found.begins + s.seconds + 60;
        for (let n = 0; sim.time < until; n++) {
          if (t.topic === 'wind' && !turned && sim.time >= found.begins + t.at - 0.4) { sim.setWind(-sim.dir); turned = true; }
          sim.step(); if (n % 6) continue; radio.listen();
          for (const w of radio.waiting.splice(0)) { if (w.topic !== t.topic) continue; const says = w.make(); if (says) all.push({ time: sim.time, own: w.plane?.id === found.id, says }); }
        }
        const own = all.filter((a) => a.own), best = (own.length ? own : all).sort((a, b) => Math.abs(a.time - found.begins - t.at) - Math.abs(b.time - found.begins - t.at))[0];
        if (!best) throw new Error(`${t.scene}: nobody says anything about "${t.topic}"`);
        plan.push({ ...t, start: t.start, says: (t.take ?? best.says.map((s) => s.parts.map((_, i) => i))).map((take, i) => ({ ...best.says[i], parts: take.map((k) => best.says[i].parts[k]) })).filter((s) => s.parts.length).map((s) => ({ ...s, parts: s.parts.map((q, k) => (k === s.parts.length - 1 ? { ...q, show: q.show.replace(/,$/, '.') } : q)) })), off: best.time - found.begins });
      }
      const ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE), bank = new d.Bank(ctx, '/assets/voice/'), out = ctx.createGain(); out.gain.value = 0.4 * 0.68; out.connect(ctx.destination);
      const player = new d.RadioPlayer(ctx, bank, d.makeNoises(ctx), out), log = []; player.onSay = (s) => log.push({ at: ctx.currentTime, say: s && { from: s.from, pilot: s.voice.startsWith('pilot'), text: s.parts.map((p) => p.show).join(' ') } });
      // the words are fetched first, so that everybody speaks exactly when planned
      for (const p of plan) for (const s of p.says) for (const q of s.parts) if (!(await bank.part(s.voice, q.say))) throw new Error(`no recording: ${q.say}`);
      const lines = [];
      for (let k = 1; k < seconds * 30 - 1; k++) void ctx.suspend(k / 30).then(async () => { const now = k / 30; for (const p of plan) if (!p.done && now >= p.start) { p.done = true; if (player.speaking) lines.push(`!!! ${p.scene}: somebody still speaks`); await player.play({ topic: p.topic, plane: null, says: p.says }); lines.push(`${p.scene} at ${player.marks.slice(0, -1).map((m) => m.at.toFixed(1)).join(', ')} s, ends at ${player.busyUntil.toFixed(1)} s, really said ${p.off.toFixed(0)} s after its beginning\n${p.says.map((s) => `      ${text(s)}`).join('\n')}`); p.end = player.busyUntil; } player.tick(); await ctx.resume(); });
      const b = await ctx.startRendering(); return { wav: await window.toWav(b), peak: window.peak(b), log, lines, talks: plan.map((p) => [p.start, p.end]) };
    }, { talks: film.talks.map((t) => ({ ...t, start: startOf(t.scene) + t.at })), seconds: film.frames / FPS, RATE });
    await writeFile(path.join(store, 'radio.wav'), Buffer.from(r.wav, 'base64')); await writeFile(path.join(store, 'radio.json'), JSON.stringify({ says: r.log, talks: r.talks }, null, 1)); console.log(`${r.lines.join('\n')}\npeak ${r.peak.toFixed(2)}`);
  } catch (e) { console.log('stopped:', e.message.slice(0, 900)); } finally { await close(); }
}

if (part === 'sound') {
  await mkdir(path.join(store, 'sound'), { recursive: true }); const { page, load, close } = await airport(); let used = false;
  try {
    for (const s of wanted) {
      if (used && s.panel) await load(); used = s.panel || used; const t0 = Date.now();
      const r = await page.evaluate(async ({ s, EARLY, LATE, RATE }) => {
        const d = window.demo, all = EARLY + s.seconds + LATE, ctx = new OfflineAudioContext(2, Math.round(all * RATE), RATE); d.resize(640, 360);
        const play = await d.film.open(s.name, EARLY, ctx), scene = d.film.named(s.name), sound = play.sound ?? new d.Sound(play.sim, '/assets/', ctx); sound.setRadio(false); sound.setOn(true); await Promise.all(sound.loading);
        const kind = scene.window ? 'wing' : s.name === 'map' ? 'sketch' : s.name === 'good-night' ? 'air' : 'runway';
        const hear = play.hear ? () => play.hear() : () => sound.update({ camera: d.camera, kind, plane: play.plane, time: scene.time, where: (p) => play.view.where(p) }), seen = [], star = play.plane ?? play.cameras.plane; let phase = star?.phase;
        for (let k = 1; k < all * 30 - 2; k++) void ctx.suspend(k / 30).then(async () => { await play.skip(); d.camera.updateMatrixWorld(); hear(); if (star && star.phase !== phase) { phase = star.phase; seen.push(`${(k / 30 - EARLY).toFixed(1)} ${phase}`); } await Promise.all(sound.loading); await ctx.resume(); });
        const b = await ctx.startRendering(); play.close?.(); const rows = []; for (let t = EARLY; t < EARLY + s.seconds; t++) rows.push(window.loud(b, t, t + 1).toFixed(0));
        return { wav: await window.toWav(b), peak: window.peak(b), rows, seen };
      }, { s, EARLY, LATE, RATE });
      await writeFile(path.join(store, 'sound', `${s.name}.wav`), Buffer.from(r.wav, 'base64')); console.log(`${s.name}: peak ${r.peak.toFixed(2)}, dB by second ${r.rows.join(' ')}${r.seen.length ? `; ${r.seen.join(', ')}` : ''}; ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      if (s.panel) { await load(); used = false; }
    }
  } catch (e) { console.log('stopped:', e.message.slice(0, 900)); } finally { await close(); }
}

if (part === 'panel') {
  const { page, load, close } = await airport(), { says } = await radioLog();
  const STYLE = `html, body { background: transparent !important; } #view, #old, #start { visibility: hidden !important; }
    #mouse { position: fixed; left: 0; top: 0; width: 30px; height: 30px; margin: -3px 0 0 -4px; z-index: 9; filter: drop-shadow(0 2px 3px rgb(0 0 0 / .55)); } #mouse[hidden], #ring[hidden], #keys[hidden] { display: none; }
    #ring { position: fixed; left: 0; top: 0; width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 50%; box-sizing: border-box; border: 3px solid var(--sign); z-index: 8; }
    #keys { position: fixed; right: 22px; top: 88px; display: flex; gap: 10px; } #keys b { width: 52px; height: 52px; box-sizing: border-box; border-radius: 8px; border: 1px solid rgb(255 255 255 / .28); background: var(--panel); color: var(--ink); font: 600 25px/50px "Segoe UI", system-ui, sans-serif; text-align: center; } #keys b.down { background: var(--sign); color: #14130d; transform: translateY(2px); }`;
  const shot = (file) => page.screenshot({ path: file, omitBackground: true }), box = (say) => { const b = document.querySelector('#radio'); b.replaceChildren(); if (say) { const who = document.createElement('b'); who.textContent = say.from; who.className = say.pilot ? 'pilot' : ''; b.append(who, ` ${say.text}`); } };
  try {
    if (!only.length || only.includes('radio')) {
      // what is said over the scenes without the panel, in the same type
      const dir = path.join(store, 'panel/radio'); await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true }); await page.addStyleTag({ content: STYLE }); await page.evaluate(() => document.body.classList.add('idle')); await page.waitForTimeout(500);
      for (const [i, s] of says.entries()) if (s.say) { await page.evaluate(box, s.say); await shot(path.join(dir, `${i}.png`)); }
      await writeFile(path.join(dir, 'texts.json'), JSON.stringify(says.map((s) => s.say?.text ?? null)));
      console.log(`radio: ${says.filter((s) => s.say).length} texts`); await load();
    }
    for (const s of wanted.filter((q) => q.panel)) {
      const dir = path.join(store, 'panel', s.name), n = Math.round(s.seconds * FPS), from = startOf(s.name), t0 = Date.now(); await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
      await page.addStyleTag({ content: STYLE });
      await page.evaluate(async (name) => {
        const d = window.demo, acts = d.film.named(name).panel.acts, make = (tag, id, html = '') => { const e = document.createElement(tag); e.id = id; e.innerHTML = html; document.body.append(e); return e; };
        const mouse = make('div', 'mouse', '<svg viewBox="0 0 30 30" width="30" height="30"><path d="M4 3v20l5.200-4.700 3.500 8 3.900-1.700-3.500-7.800 7-.6z" fill="#fff" stroke="#111" stroke-width="1.500" stroke-linejoin="round"/></svg>'), ring = make('div', 'ring'), keys = make('div', 'keys', '<b>↑</b><b>↓</b>'); keys.hidden = !acts.some((a) => a.key);
        d.resize(640, 360); const play = window.play = await d.film.open(name), begun = new Map();
        /** Movements that the browser would play by the clock on the wall follow the film instead. */
        window.still = () => { for (const a of document.getAnimations()) { if (!begun.has(a)) begun.set(a, play.t); const ms = (play.t - begun.get(a)) * 1000, end = a.effect.getComputedTiming().endTime; if (ms >= end) a.finish(); else { a.pause(); a.currentTime = ms; } } };
        window.next = async () => {
          await play.skip(); const p = play.hand.pointer(play.t), away = document.body.classList.contains('idle') || !acts.some((a) => a.press); mouse.hidden = away; mouse.style.transform = `translate(${p.x}px, ${p.y}px) scale(${p.pressed < 0.14 ? 0.86 : 1})`; mouse.style.transformOrigin = '4px 3px';
          const k = p.pressed / 0.45; ring.hidden = away || k > 1; ring.style.transform = `translate(${p.x}px, ${p.y}px) scale(${0.35 + 0.75 * Math.sqrt(k)})`; ring.style.opacity = String(1 - k);
          keys.children[0].className = p.key === 'ArrowUp' ? 'down' : ''; keys.children[1].className = p.key === 'ArrowDown' ? 'down' : ''; return away ? null : [p.x, p.y];
        };
      }, s.name);
      let last;
      for (let i = 1; i <= n; i++) {
        const at = await page.evaluate(() => window.next()); if (at) await page.mouse.move(at[0], at[1]);
        const now = from + i / FPS, k = says.findLastIndex((q) => q.at <= now), say = k >= 0 ? k : null; if (say !== last) { last = say; await page.evaluate(box, say === null ? null : says[say].say); }
        await page.evaluate(() => window.still()); await shot(path.join(dir, `${String(i).padStart(4, '0')}.png`));
      }
      console.log(`${s.name}: ${n} pictures of the panel, ${((Date.now() - t0) / 1000).toFixed(0)} s`); await load();
    }
  } catch (e) { console.log('stopped:', e.message.slice(0, 900)); } finally { await close(); }
}

if (part === 'mix' || part === 'cut' || part === 'check') {
  const { says } = await radioLog(), out = path.resolve(root, opt('out', 'review/film/airport.mp4')); await mkdir(path.dirname(out), { recursive: true });
  /** Every sentence, from its first to its last word; the text stays 0.9 s longer. */
  const talks = says.flatMap((s, i) => (s.say ? [[s.at, says[i + 1].at - (says[i + 1].say ? 0.3 : 0.9)]] : []));
  // the list of pictures: which frame each one is made from, which one it melts into, and what lies over it
  const pictures = []; for (const [k, p] of film.parts.entries()) for (let i = 0; i < p.frames; i++) {
    const at = p.from + i, f = String(i + 1).padStart(4, '0'), me = { a: `/frames/${p.name}/${f}.jpg`, ...(film.scenes[k].panel ? { over: `/frames/panel/${p.name}/${f}.png` } : {}) };
    if (i < p.over) pictures[at] = { ...pictures[at], b: me.a, overB: me.over, k: (i + 1) / (p.over + 1) }; else pictures[at] = me;
  }
  for (const [i, p] of pictures.entries()) { // the radio, where no panel shows it
    if (p.over || p.overB) continue; const now = (i + 1) / FPS, k = says.findLastIndex((q) => q.at <= now); if (k < 0 || !says[k].say) continue;
    const since = now - says[k].at, first = k === 0 || !says[k - 1].say, left = says[k + 1] && !says[k + 1].say ? says[k + 1].at - now : 9; p.text = { u: `/frames/panel/radio/${k}.png`, k: Math.min(1, first ? since / 0.2 : 1, left / 0.25) };
  }
  const dark = Math.round(1.6 * FPS); for (let i = 0; i < dark; i++) pictures[pictures.length - 1 - i].dim = Math.min(1, i / (dark - 4));
  const saved = {}, html = '<!doctype html><link rel="icon" href="data:,"><canvas id="c"></canvas><script type="module">import * as mb from "/mb/mediabunny.mjs"; window.mb = mb;</script>';
  const server = await localServer({ '/frames/': store, '/mb/': path.join(root, 'node_modules/mediabunny/dist/bundles'), '/out/': path.dirname(out) }, { '/': html }, async (name, data) => { saved[name] = data; });
  const browser = await launchEdge({ args: [...GPU_ARGS, '--js-flags=--expose-gc'] }), page = await browser.newPage(); note(page); await page.addInitScript(TOOLS);
  try {
    await page.goto(server.url); await page.waitForFunction('window.mb');
    if (part === 'mix') {
      const r = await page.evaluate(async ({ parts, talks, frames, FPS, RATE, EARLY }) => {
        const all = frames / FPS, first = new OfflineAudioContext(2, Math.round(all * RATE), RATE), ctx = new OfflineAudioContext(2, Math.round(all * RATE), RATE), get = async (u) => ctx.decodeAudioData(await (await fetch(u)).arrayBuffer()), VOICE = 1.5;
        const end = ctx.createGain(), limit = ctx.createDynamicsCompressor(), after = ctx.createGain(); limit.threshold.value = -7; limit.knee.value = 4; limit.ratio.value = 12; limit.attack.value = 0.002; limit.release.value = 0.15; after.gain.value = 0.86; end.connect(limit).connect(after).connect(ctx.destination);
        const curve = (up) => Float32Array.from({ length: 33 }, (_, i) => (up ? Math.sin : Math.cos)((i / 32) * Math.PI * 0.5));
        for (const [i, p] of parts.entries()) {
          const b = await get(`/frames/sound/${p.name}.wav`), s = first.createBufferSource(), g = first.createGain(), even = first.createGain(), next = parts[i + 1], from = p.from / FPS, to = from + p.frames / FPS; s.buffer = b; s.connect(even).connect(g).connect(first.destination);
          // people do not touch the volume while they watch: quiet scenes come half the way up to the loud ones
          const lift = Math.max(-2, Math.min(7, 0.5 * (-19 - window.loud(b, EARLY, EARLY + p.frames / FPS)))); even.gain.value = 10 ** (lift / 20);
          // a plain cut: the sounds overlap for a moment, so that nothing clicks; a melting picture: they melt too
          const [a0, a1] = i === 0 ? [0, 0.8] : p.over ? [from, from + p.over / FPS] : [from - 0.14, from + 0.06], [z0, z1] = !next ? [to - 1.7, to] : next.over ? [to - next.over / FPS, to] : [to - 0.06, to + 0.16];
          g.gain.setValueAtTime(0, 0); g.gain.setValueCurveAtTime(curve(true), a0, a1 - a0); if (z1 <= all) g.gain.setValueCurveAtTime(curve(false), z0, z1 - z0 - 0.001);
          const start = from - EARLY; s.start(Math.max(0, start), Math.max(0, -start));
        }
        // the airport steps back while somebody speaks, as far as it takes to understand every word
        const airport = await first.startRendering(), spoken = await get('/frames/radio.wav'), from = ctx.createBufferSource(), air = ctx.createGain(), voice = ctx.createBufferSource(), level = ctx.createGain(), clear = [];
        from.buffer = airport; from.connect(air).connect(end); from.start(0); level.gain.value = VOICE; voice.buffer = spoken; voice.connect(level).connect(end); voice.start(0);
        for (const [a, z] of talks) {
          const says = window.loud(spoken, a + 0.3, z) + 20 * Math.log10(VOICE), around = window.loud(airport, a, z), dip = Math.max(0.25, Math.min(0.7, 10 ** ((says - 9 - around) / 20))); clear.push(`${a.toFixed(0)} s ${dip.toFixed(2)} (${(says - around - 20 * Math.log10(dip)).toFixed(0)} dB above)`);
          air.gain.setTargetAtTime(dip, Math.max(0, a - 0.25), 0.16); if (!talks.some(([b]) => b > z && b - z < 0.7)) air.gain.setTargetAtTime(1, z + 0.1, 0.35);
        }
        const b = await ctx.startRendering(), peak = window.peak(b), rows = parts.map((p) => `${p.name} ${window.loud(b, p.from / FPS, (p.from + p.frames) / FPS).toFixed(0)}`);
        // loudness as a picture: every scene, and who speaks
        const c = Object.assign(document.createElement('canvas'), { width: 1800, height: 260 }), g = c.getContext('2d'), X = (t) => (t / all) * 1800; g.fillStyle = '#15181c'; g.fillRect(0, 0, 1800, 260); g.fillStyle = '#ffc61a55'; for (const [a, z] of talks) g.fillRect(X(a), 0, X(z) - X(a), 230);
        g.strokeStyle = '#7cf'; g.beginPath(); for (let x = 0; x < 1800; x++) { const l = window.loud(b, (x / 1800) * all, ((x + 1) / 1800) * all); g.moveTo(x, 230); g.lineTo(x, 230 - Math.max(0, l + 60) * 3.8); } g.stroke(); g.font = '11px Segoe UI'; g.fillStyle = '#fff'; parts.forEach((p, i) => { g.fillRect(X(p.from / FPS), 0, 1, 230); g.fillText(p.name, X(p.from / FPS) + 3, 240 + (i % 2) * 13); });
        return { wav: await window.toWav(b), png: c.toDataURL().split(',')[1], peak, all: window.loud(b, 0, all), rows, clear };
      }, { parts: film.parts, talks, frames: film.frames, FPS, RATE, EARLY });
      await writeFile(path.join(store, 'film.wav'), Buffer.from(r.wav, 'base64')); await writeFile(path.join(store, 'film.png'), Buffer.from(r.png, 'base64')); console.log(`peak ${r.peak.toFixed(2)}, loudness ${r.all.toFixed(1)} dB; ${r.rows.join(', ')}\nairport while somebody speaks: ${r.clear.join(', ')}`);
    } else {
      if (await readFile(path.join(store, 'panel/radio/texts.json'), 'utf8').catch(() => '') !== JSON.stringify(says.map((s) => s.say?.text ?? null))) throw new Error('the radio has changed since its texts were made: run "panel radio" first');
      const missing = [...new Set(pictures.flatMap((p) => [p.a, p.b, p.over, p.overB, p.text?.u]).filter(Boolean))].filter((u) => !existsSync(path.join(store, u.slice(8)))); if (missing.length) throw new Error(`${missing.length} pictures are missing, for example ${missing[0]}`);
      const r = await page.evaluate(async ({ pictures, W, H, FPS, rate, part, file }) => {
        const load = async (u) => { for (let n = 0; ; n++) try { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(`${u}: ${r.status}`); return await createImageBitmap(new Blob([await r.arrayBuffer()])); } catch (e) { if (n > 7) throw new Error(`${u}: ${e.message}`); await new Promise((ok) => setTimeout(ok, 150 * (n + 1))); } }, smooth = (k) => k * k * (3 - 2 * k), known = new Map(), urls = (p) => [p.a, p.b, p.over, p.overB, p.text?.u].filter(Boolean), pic = (u) => { if (!known.has(u)) known.set(u, load(u)); return known.get(u); };
        const compose = async (g, p, w, h) => {
          const put = async (u, alpha) => { if (u) { const b = await pic(u); g.globalAlpha = alpha; g.drawImage(b, 0, 0, w, h); } }, k = p.b ? smooth(p.k) : 0;
          await put(p.a, 1); await put(p.b, k); await put(p.over, 1 - k); await put(p.overB, k); if (p.text) await put(p.text.u, Math.max(0, p.text.k));
          if (p.dim !== undefined && p.dim < 1) { g.globalAlpha = 1 - smooth(p.dim); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); } g.globalAlpha = 1;
        };
        const forget = async (i) => { const near = new Set(pictures.slice(Math.max(0, i - 1), i + 8).flatMap(urls)); for (const [u, b] of known) if (!near.has(u)) { known.delete(u); (await b).close(); } if (i % 150 === 0) window.gc?.(); }; // thousands of pictures: the browser has to let go of them
        const M = window.mb, canvas = document.querySelector('#c'), t0 = performance.now(); canvas.width = W; canvas.height = H;
        const sound = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(await (await fetch('/frames/film.wav')).arrayBuffer());
        if (part === 'cut') {
          const g = canvas.getContext('2d', { alpha: false }), target = new M.BufferTarget(), out = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target }); let config;
          const source = new M.CanvasSource(canvas, { codec: 'avc', quality: new M.Quality({ bitrate: rate * 1e6, bitrateMode: 'variable' }), keyFrameInterval: 2, latencyMode: 'quality', onEncoderConfig: (c) => { config = c.codec; } });
          const codec = await M.getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: 48000 }); if (!codec) throw new Error('this browser cannot pack sound');
          const audio = new M.AudioBufferSource({ codec, quality: new M.Quality({ bitrate: 192e3 }) }); out.addVideoTrack(source, { frameRate: FPS }); out.addAudioTrack(audio); await out.start();
          const heard = audio.add(sound).then(() => audio.close());
          for (let i = 0; i < pictures.length; i++) { for (const p of pictures.slice(i, i + 6)) for (const u of urls(p)) void pic(u); await compose(g, pictures[i], W, H); await source.add(i / FPS, 1 / FPS); await forget(i); }
          source.close(); await heard; await out.finalize(); await fetch('/save/film.mp4', { method: 'POST', body: target.buffer });
          return `${pictures.length} pictures, ${(pictures.length / FPS).toFixed(1)} s, ${(target.buffer.byteLength / 1e6).toFixed(1)} MB, ${config} and ${codec}, made in ${((performance.now() - t0) / 1000).toFixed(0)} s`;
        }
        // every picture of the film beside the one it was made from
        const w = 160, h = 90, make = (x, y, often) => new OffscreenCanvas(x, y).getContext('2d', { alpha: false, willReadFrequently: often }), one = make(w, h, true), two = make(w, h, true), big = make(W, H, false); one.imageSmoothingQuality = two.imageSmoothingQuality = 'medium';
        const input = new M.Input({ formats: M.ALL_FORMATS, source: new M.BlobSource(await (await fetch(file)).blob()) }), track = await input.getPrimaryVideoTrack(), ear = await input.getPrimaryAudioTrack(), sink = new M.VideoSampleSink(track), off = []; let i = 0, late = 0;
        for await (const s of sink.samples()) {
          if (Math.abs(s.timestamp - i / FPS) > 0.002) late++; s.draw(big, 0, 0, W, H); s.close(); one.drawImage(big.canvas, 0, 0, w, h); await compose(big, pictures[i], W, H); two.drawImage(big.canvas, 0, 0, w, h); await forget(i); for (const p of pictures.slice(i + 1, i + 5)) for (const u of urls(p)) void pic(u);
          const a = one.getImageData(0, 0, w, h).data, b = two.getImageData(0, 0, w, h).data; let sum = 0, worst = 0; for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) { let q = 0; for (let v = 0; v < 10; v++) for (let u = 0; u < 10; u++) { const k = ((y * 10 + v) * w + x * 10 + u) * 4; q += Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]); } sum += q; worst = Math.max(worst, q / 300); } off.push([sum / (w * h * 3), worst]); i++;
        }
        // the sound of the film against the mix: how loud each tenth of a second is, tried with small shifts in time
        const whole = new Float32Array(sound.length); let got = 0; for await (const { buffer, timestamp } of new M.AudioBufferSink(ear).buffers()) { const d = buffer.getChannelData(0), at = Math.round(timestamp * 48000); for (let k = 0; k < d.length; k++) if (at + k >= 0 && at + k < whole.length) whole[at + k] = d[k]; got = Math.max(got, at + d.length); }
        const mix = sound.getChannelData(0), like = (shift) => { let ab = 0, aa = 0, bb = 0; for (let k = 5000; k < mix.length - 5000; k += 7) { const a = mix[k], b = whole[k + shift]; ab += a * b; aa += a * a; bb += b * b; } return ab / Math.sqrt(aa * bb); }; let best = [0, -1]; for (let s = -2400; s <= 2400; s += 8) { const c = like(s); if (c > best[1]) best = [s, c]; } for (let s = best[0] - 8; s <= best[0] + 8; s++) { const c = like(s); if (c > best[1]) best = [s, c]; }
        const mean = off.reduce((n, o) => n + o[0], 0) / off.length, bad = off.map((o, k) => [k, o]).filter(([, o]) => o[1] > 14).map(([k, o]) => `${(k / FPS).toFixed(2)} s: ${o[1].toFixed(0)}`), top = [...off].sort((a, b) => b[1] - a[1])[0];
        return `${track.displayWidth} x ${track.displayHeight}, ${await track.getCodecParameterString()}; ${i} of ${pictures.length} pictures decoded, ${late} at a wrong time; difference on average ${mean.toFixed(2)} of 255, worst part of any picture ${top[1].toFixed(1)}; damaged pictures: ${bad.length ? bad.slice(0, 12).join(', ') : 'none'}\nsound: ${await ear.getCodecParameterString()}, ${ear.numberOfChannels} channels, ${ear.sampleRate} Hz, ${(got / 48000).toFixed(2)} of ${(sound.length / 48000).toFixed(2)} s; like the mix to ${(best[1] * 100).toFixed(1)} percent, ${(best[0] / 48).toFixed(1)} ms late; ${((performance.now() - t0) / 1000).toFixed(0)} s`;
      }, { pictures, W, H, FPS, rate: Number(opt('rate', 5)), part, file: `/out/${path.basename(out)}` });
      if (saved['film.mp4']) await writeFile(out, saved['film.mp4']); console.log(`${path.relative(root, out)}: ${r}`);
    }
  } catch (e) { console.log('stopped:', e.message.slice(0, 900)); process.exitCode = 1; } finally { await browser.close(); server.close(); }
}
if (problems.length) console.log(`PAGE MESSAGES (${problems.length}):\n${[...new Set(problems)].slice(0, 5).join('\n---\n')}`);

// Records the pictures and the clip for review/step5. node scripts/record-step5.mjs stills [name ...] | clip
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { launchEdge } from './lib/edge.mjs';

const [part = 'stills', ...only] = process.argv.slice(2), root = path.resolve(import.meta.dirname, '..'), out = path.join(root, 'review', 'step5');
await mkdir(out, { recursive: true });
const landing = (t) => `p.phase === 'rollout' && p.phaseTime > ${t}`;
/** Name: light, camera, angle, aircraft to wait for, and the traffic to use. */
const STILLS = {
  hero: ['sunset', 'gate', 1, "p.phase === 'taxi-in' && p.stand?.kind === 'passenger' && p.route.endS - p.s < 26 && p.livery === 'delta'", { seed: 7 }],
  'night-landing': ['night', 'runway', 0, landing(0.75) + " && p.spec.stand === 'passenger'", { seed: 7 }],
  'dusk-takeoff': ['dusk', 'runway', 1, "p.phase === 'climb' && p.y > 9 && p.livery === 'united'", { seed: 9 }],
  'smoke-day': ['day', 'runway', 0, landing(0.8) + " && p.livery === 'american'", { seed: 5 }],
  final: ['sunset', null, 0, "p.phase === 'approach' && p.eta < 4", { seed: 4 }, { cam: [-78, -4, 34], look: [0, 6, 0], fov: 40 }],
  spray: ['sunset', 'runway', 1, landing(3.2), { seed: 12, dir: -1 }],
  window: ['sunset', 'wing', 0, "p.phase === 'climb' && p.y > 90 && p.spec.id === 'a321'", { seed: 4 }],
  'window-night': ['night', 'wing', 1, "p.phase === 'rollout' && p.phaseTime > 2.5 && p.spec.stand === 'passenger'", { seed: 9 }],
  pilot: ['night', 'pilot', 0, "p.phase === 'approach' && p.eta < 17", { seed: 9 }],
  tower: ['dusk', 'tower', 0, "p.phase === 'line-up' && p.v < 1", { seed: 4 }],
  hangar: ['dusk', 'gate', 0, "p.phase === 'tow-in' && p.hooked && p.phaseTime > 20", { seed: 4 }],
  gate: ['night', 'gate', 0, "p.phase === 'parked' && p.phaseTime > 48 && p.stand.kind === 'passenger'", { seed: 4 }],
  ...Object.fromEntries(['day', 'sunset', 'dusk', 'night'].flatMap((t) => [[`air-${t}`, [t, 'air', 0, "p.phase === 'line-up'", { seed: 4 }]], [`apron-${t}`, [t, 'gate', 1, "p.phase === 'parked' && p.phaseTime > 48 && p.livery === 'american' && p.stand.kind === 'passenger'", { seed: 4 }]]])),
};
const server = await createServer({ root, server: { port: 0, open: false }, logLevel: 'error' });
await server.listen();
const browser = await launchEdge(part === 'clip' ? { headless: false, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--start-maximized', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] } : {});
const page = await browser.newPage(part === 'clip' ? { viewport: { width: 960, height: 540 } } : { viewport: { width: 640, height: 360 } }), problems = [];
page.on('pageerror', (e) => problems.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 400)); });
try {
  if (part === 'stills') {
    await page.goto(`${server.resolvedUrls.local[0]}?capture&planes=8`); await page.waitForFunction('window.demo', null, { timeout: 60000 });
    for (const [name, [light, mode, angle, when, traffic, free]] of Object.entries(STILLS)) {
      if (only.length && !only.some((o) => name.startsWith(o))) continue;
      const r = await page.evaluate(async ({ light, mode, angle, when, traffic, free }) => {
        const d = window.demo; d.resize(1600, 900); await d.time(light);
        const { view, sim, cameras } = d.traffic({ dir: 1, maxPlanes: 8, ...traffic }), test = new Function('p', `return ${when}`); let p;
        if (!view.skip(9000, () => !!(p = sim.planes.find(test)))) return null;
        if (mode) { cameras.set(mode, mode === 'air' ? null : p, false); for (let i = 0; i < angle; i++) cameras.set(mode, p, false); }
        d.world.setLineWeight(mode === 'air' ? 1.4 : 1.1); d.world.update(0.4);
        for (let i = 0; i < 30 && mode; i++) cameras.update(0.05);
        if (free) { const q = view.where(p), c = Math.cos(q.heading), s = Math.sin(q.heading), at = ([f, up, r]) => new d.THREE.Vector3(q.x + c * f - s * r, Math.max(1.4, q.y + up), q.z + s * f + c * r), g = d.world.stage.focus; d.camera.up.set(0, 1, 0); d.camera.fov = free.fov; d.camera.near = 0.6; d.camera.position.copy(at(free.cam)); d.camera.lookAt(at(free.look)); d.camera.updateProjectionMatrix(); g.center.set(q.x, q.y * 0.4, q.z); g.radius = 80; g.height = 60; }
        d.camera.updateMatrixWorld(); await d.render({ quality: 'live' });
        const w = view.where(p), far = d.camera.position.distanceTo(new d.THREE.Vector3(w.x, w.y + 5, w.z)), res = await d.render({ quality: 'film', samples: 40 }, mode === 'air' || mode === 'wing' || mode === 'pilot' ? 0 : 0.02, far);
        if (mode === 'pilot') view.setVisible(p, true);
        return { text: `${p.flight} ${p.phase}, ${Math.round(res.ms)} ms, ${res.light}`, jpg: document.querySelector('#view').toDataURL('image/jpeg', 0.86).split(',')[1] };
      }, { light, mode, angle, when, traffic, free });
      if (!r) { console.log(`${name}: the moment never came`); continue; }
      await writeFile(path.join(out, `${name}.jpg`), Buffer.from(r.jpg, 'base64')); console.log(`${name}: ${r.text}`);
    }
  } else {
    // the director at work, recorded in real time, once in every light
    await page.goto(`${server.resolvedUrls.local[0]}?seed=${only[0] ?? 4}&fixed`); await page.waitForFunction('window.demo?.live', null, { timeout: 60000 });
    await page.bringToFront(); await page.waitForTimeout(6000); // all skies have to be here
    const clip = await page.evaluate(async () => {
      const { live, renderer } = window.demo, { cameras, sim, view, light } = live, wait = (s) => new Promise((ok) => setTimeout(ok, s * 1000));
      view.skip(900, () => sim.planes.some((p) => p.phase === 'approach' && p.eta < 13 && p.eta > 11)); cameras.set('auto', null, false);
      const type = ['video/mp4;codecs=avc1.4d002a', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)), parts = [], rec = new MediaRecorder(renderer.domElement.captureStream(30), { mimeType: type, videoBitsPerSecond: 1500000 });
      rec.ondataavailable = (e) => parts.push(e.data); const done = new Promise((ok) => { rec.onstop = ok; }), log = []; let frames = 0, on = true; const count = () => { frames++; if (on) requestAnimationFrame(count); }; count(); const t0 = performance.now(); rec.start(1000);
      for (const t of ['day', 'sunset', 'dusk', 'night']) { await light(t); for (let i = 0; i < 7; i++) { await wait(2); log.push(`${t} ${cameras.kind} ${cameras.plane?.flight ?? ''} ${cameras.plane?.phase ?? ''}`); } }
      on = false; const fps = (frames * 1000) / (performance.now() - t0); rec.stop(); await done;
      const b = new Uint8Array(await new Blob(parts).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return { type, data: btoa(s), log, fps };
    });
    const file = `clip.${clip.type.includes('mp4') ? 'mp4' : 'webm'}`; await writeFile(path.join(out, file), Buffer.from(clip.data, 'base64')); console.log(`${file}: ${(clip.data.length * 0.75 / 1e6).toFixed(1)} MB, ${clip.fps.toFixed(0)} fps\n${clip.log.join('\n')}`);
  }
} finally { if (problems.length) console.log('PROBLEMS', [...new Set(problems)].slice(0, 4)); await browser.close(); await server.close(); }

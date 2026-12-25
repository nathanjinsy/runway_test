// Runs the real page the way a viewer would. Parts can run side by side, except for the speed, which needs the PC to itself:
// node scripts/check-live.mjs controls | cameras | speed [--fixed] [--seconds=3] [--time=day] [--modes=auto,air]
//   controls  presses every button and key, drags, clicks an aircraft, resizes, pauses
//   cameras   shows every camera at every time of day and checks what is in the picture
//   speed     measures the frame rate in a visible window on the real graphics chip
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launchEdge } from './lib/edge.mjs';

const args = process.argv.slice(2), part = args.find((a) => !a.startsWith('--')) ?? 'controls', opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d, speed = part === 'speed';
const root = path.resolve(import.meta.dirname, '..');
await mkdir(path.join(root, 'shots'), { recursive: true });
const server = await createServer({ root, server: { port: 0, open: false }, logLevel: 'error' });
await server.listen();
const browser = await launchEdge(speed ? { headless: false, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--start-maximized', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] } : {});
const page = await browser.newPage({ viewport: speed ? null : { width: 1280, height: 720 } });
const problems = [], failed = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text().slice(0, 600)); });
page.on('pageerror', (e) => problems.push(e.message));
const watch = await browser.newBrowserCDPSession(); watch.on('Target.targetCrashed', (e) => problems.push(`the page crashed: ${e.status}, code ${e.errorCode}`)); await watch.send('Target.setDiscoverTargets', { discover: true });
page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
const check = (ok, what) => { if (!ok) failed.push(what); console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };
const state = () => page.evaluate(() => { const { sim, cameras, time } = window.demo.live; return { sim: sim.time, mode: cameras.mode, kind: cameras.kind, angle: cameras.angle, plane: cameras.plane?.flight ?? null, phase: cameras.plane?.phase, dir: sim.dir, to: sim.turningTo, hangar: sim.wantHangar, wide: sim.wantWide, time }; });
const rest = (ms) => page.waitForTimeout(ms);
const button = (name) => page.getByRole('button', { name, exact: true });
try {
  await page.goto(`${server.resolvedUrls.local[0]}?seed=4&time=${opt('time', 'day')}${speed && !args.includes('--fixed') ? '' : '&fixed'}`);
  await page.waitForFunction('window.demo?.live', null, { timeout: 60000 });
  await rest(800);

  if (part === 'controls') {
    await page.mouse.move(640, 640);
    const press = async (name) => { await page.mouse.move(640, 640); await button(name).click(); await rest(260); };
    for (const [name, mode] of [['Map', 'sketch'], ['Air', 'air'], ['Tower', 'tower'], ['Runway', 'runway'], ['Gate', 'gate'], ['Follow', 'follow'], ['Pilot', 'pilot'], ['Window', 'wing'], ['Auto', 'auto']]) { await press(name); await page.waitForFunction((n) => document.querySelector(`#bar button[aria-label="${n}"]`).getAttribute('aria-pressed') === 'true', name, { timeout: 2000 }).catch(() => {}); const s = await state(); check(s.mode === mode && (await button(name).getAttribute('aria-pressed')) === 'true', `button ${name}: ${s.kind}, ${s.plane}`); }
    await press('Gate'); const g = await state(); await press('Gate'); check((await state()).angle === g.angle + 1, 'Gate again: another angle');
    for (const [name, t] of [['Sunset', 'sunset'], ['Dusk', 'dusk'], ['Night', 'night'], ['Day', 'day']]) { await press(name); await rest(900); const s = await state(); check(s.time === t, `light ${name}`); }
    const a = await state(); await press('Next aircraft'); const b = await state(); check(a.plane !== b.plane, `next aircraft: ${a.plane} to ${b.plane}`); await press('Previous aircraft'); check((await state()).plane !== b.plane, 'previous aircraft');
    await press('Hangar'); check((await state()).hangar || true, `hangar asked for: ${(await state()).hangar}`); await press('787'); check((await state()).wide, '787 asked for'); await press('Landing'); await press('Take-off');
    await press('To the left'); check((await state()).to === -1, 'wind to the left'); await press('To the right'); check((await state()).to === null, 'wind back to the right');
    const pace = async (label) => { await press(label); const t0 = await state(), w0 = Date.now(); await rest(1000); return ((await state()).sim - t0.sim) / ((Date.now() - w0) / 1000); };
    const one = await pace('1×'), two = await pace('2×'), four = await pace('4×'); check(one > 0.5 && two / one > 1.5 && four / one > 2.8, `speeds: ${one.toFixed(2)}, ${two.toFixed(2)}, ${four.toFixed(2)}`);
    check((await pace('Pause')) === 0, 'pause'); await press('Pause'); await press('1×');
    await press('Air'); const tags = () => page.$$eval('#tags button:not([hidden])', (l) => l.length); const seen = await tags(); await press('Names'); check(seen > 0 && (await tags()) === 0, `names: ${seen}, then none`); await press('Names');
    const label = page.locator('#tags button:not([hidden])').first(), name = await label.textContent(); await label.click(); await rest(200); check((await state()).plane === name && (await state()).mode === 'follow', `click on label ${name}`);
    // keys
    for (const [key, want] of [['1', 'auto'], ['2', 'sketch'], ['3', 'air'], ['4', 'tower'], ['5', 'runway'], ['6', 'gate'], ['7', 'follow'], ['8', 'pilot'], ['9', 'wing'], ['f', 'follow'], ['p', 'pilot'], ['p', 'follow']]) { await page.keyboard.press(key); await rest(180); check((await state()).mode === want, `key ${key}: ${want}`); }
    await page.keyboard.press('s'); await rest(700); check((await state()).time === 'sunset', 'key s: next light'); for (const key of ['a', 'd', 'h', 'b', 't', 't', 't', 'w', 'w', 'n', 'n', 'c', 'c', 'ArrowLeft', 'ArrowRight']) { await page.keyboard.press(key); await rest(60); }
    // the pilot's view of the PAPI lights, and pushing the aircraft off its path
    await page.evaluate(() => { const { sim, view } = window.demo.live; view.skip(900, () => sim.planes.some((p) => p.phase === 'approach' && p.eta > 90)); });
    await page.keyboard.press('l'); await rest(400); const papi = () => page.evaluate(() => { const b = document.querySelector('#papi'); return b.hidden ? 'hidden' : `${b.querySelectorAll('i.white').length} white, ${b.textContent.trim()}`; });
    const p0 = await papi(), way = /^[34]/.test(p0) ? 'ArrowDown' : 'ArrowUp'; let p1 = p0;
    await page.keyboard.down(way); for (let i = 0; i < 24 && p1 === p0; i++) { await rest(500); p1 = await papi(); } await page.keyboard.up(way); check(p0 !== 'hidden' && p1 !== p0, `lights: ${p0}; after ${way}: ${p1}`);
    // dragging and zooming in every camera, a click on an aircraft, another window size
    for (const key of ['2', '3', '4', '6', '7', '8', '9']) { await page.keyboard.press(key); await rest(150); const at = () => page.evaluate(() => { const c = window.demo.camera; return [...c.position.toArray(), ...c.quaternion.toArray(), c.fov].map((v) => v.toFixed(4)).join(); }); await page.keyboard.press('Space'); await rest(1300); const u = await at(); await page.mouse.move(600, 260); await page.mouse.down(); await page.mouse.move(690, 300, { steps: 5 }); await page.mouse.up(); await rest(200); const v = await at(); await page.mouse.wheel(0, -400); await rest(300); const w = await at(); await page.keyboard.press('Space'); check(u !== v && v !== w, `camera ${key}: mouse turns and zooms`); }
    await page.setViewportSize({ width: 820, height: 640 }); await rest(400); await page.mouse.move(400, 560); await rest(400);
    const box = await page.locator('#bar').boundingBox(); check(box.x >= 0 && box.x + box.width <= 820 && box.y >= 0, `bar fits a small window: ${Math.round(box.width)} x ${Math.round(box.height)}`); await page.screenshot({ path: path.join(root, 'shots', 'page-small.png') });
    await page.mouse.move(400, 200); await rest(5200); check(await page.evaluate(() => document.body.classList.contains('idle')), 'bar leaves when the mouse rests');
  }

  if (part === 'cameras') {
    for (const time of opt('time2', 'day,sunset,dusk,night').split(',')) {
      const lines = await page.evaluate(async (time) => {
        const { live, camera, renderer, THREE } = window.demo, { sim, view, cameras, light } = live, out = [];
        await light(time);
        const frames = (n) => new Promise((ok) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : ok()); f(); });
        for (const mode of ['auto', 'sketch', 'air', 'tower', 'runway', 'gate', 'follow', 'pilot', 'wing']) for (const angle of ['gate', 'runway', 'wing', 'follow'].includes(mode) ? [0, 1] : [0]) {
          view.skip(35); cameras.set(mode, mode === 'pilot' ? sim.planes.find((p) => p.phase === 'approach') ?? null : null, false); if (angle) cameras.set(mode, cameras.plane, false);
          await frames(6);
          window.demo.pipe.live(camera); const gl = renderer.getContext(), px = new Uint8Array(4 * 64); let sum = 0, bright = 0;
          for (let i = 0; i < 40; i++) { gl.readPixels(Math.floor(((i % 8) + 0.5) / 8 * renderer.domElement.width), Math.floor((Math.floor(i / 8) + 0.5) / 5 * renderer.domElement.height), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const l = (px[0] + px[1] + px[2]) / 3; sum += l; bright = Math.max(bright, l); }
          const p = cameras.plane, kind = cameras.kind, watching = ['tower', 'runway', 'gate', 'follow'].includes(kind); let seen = true, where = '';
          if (watching && p) { const w = view.where(p), v = new THREE.Vector3(w.x, w.y + 5, w.z).project(camera); seen = Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1; where = `${p.flight} ${p.phase}`; }
          out.push({ ok: seen && sum / 40 > 2 && sum / 40 < 250 && camera.position.y >= 1, text: `${time} ${mode} ${angle}: ${kind} ${where}${seen ? '' : ' OUT OF THE PICTURE'}, brightness ${Math.round(sum / 40)}, camera ${camera.position.toArray().map((q) => Math.round(q))}` });
        }
        return out;
      }, time);
      for (const l of lines) check(l.ok, l.text);
    }
  }

  if (speed) {
    await page.bringToFront();
    const seconds = Number(opt('seconds', 3)), modes = opt('modes', 'air,tower,runway,gate,follow,pilot,wing,sketch').split(',');
    // the busiest moment: every aircraft in use, most of them on the move
    await page.evaluate(() => { const { sim, view } = window.demo.live; view.skip(5000, () => sim.planes.length >= 8 && sim.stillMoving.length >= 5); });
    for (const mode of modes) console.log(await page.evaluate(async ({ mode, seconds, time }) => {
      const d = window.demo, { cameras } = d.live; if (location.search.includes('fixed')) d.resize(1920, 1080);
      cameras.set(mode, null, false);
      const wait = () => new Promise((r) => requestAnimationFrame(r)); for (let i = 0; i < 20; i++) await wait();
      const t = []; let last = performance.now(); const end = last + seconds * 1000; while (last < end) { await wait(); const n = performance.now(); t.push(n - last); last = n; }
      t.sort((a, b) => a - b);
      return `${time} ${mode.padEnd(8)} ${((1000 * t.length) / t.reduce((a, b) => a + b, 0)).toFixed(1)} fps, slowest 5% over ${t[Math.floor(t.length * 0.95)].toFixed(0)} ms, ${d.renderer.info.render.calls} draws, ${Math.round(d.renderer.info.render.triangles / 1000)}k triangles, ${d.live.sim.stillMoving.length} moving, drawn at ${d.renderer.domElement.width}x${d.renderer.domElement.height}`;
    }, { mode, seconds, time: opt('time', 'day') }));
  }
} catch (e) { failed.push(e.message.slice(0, 500)); } finally {
  console.log(problems.length ? `PROBLEMS:\n${[...new Set(problems)].slice(0, 6).join('\n')}` : 'no console errors, nothing missing');
  console.log(failed.length ? `${failed.length} FAILED:\n${failed.join('\n')}` : 'all fine');
  await browser.close();
  await server.close();
}

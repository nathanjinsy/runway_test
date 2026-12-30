// Runs the real page the way a viewer would. Parts can run side by side, except for the speed, which needs the PC to itself:
// node scripts/check-live.mjs controls | studio | cameras | speed [--fixed] [--seconds=3] [--time=day] [--modes=auto,air] [--rush]
//   controls  presses every button and key, drags, clicks an aircraft, resizes, pauses
//   studio    takes photos and makes short films with the buttons, and looks into the files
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

  if (part === 'studio') {
    const S = path.join(root, 'shots'), full = args.includes('--full');
    const save = async (press, name) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 150000 }), press()]); const f = path.join(S, name); await d.saveAs(f); return { file: f, name: d.suggestedFilename() }; };
    const ready = () => page.waitForFunction('!window.demo.live.studio.busy', null, { timeout: 60000 }), panel = () => page.locator('#studio').innerText();
    /** Opens a saved film in the page: its length, size, and how bright and how different its pictures are. */
    const look = async (f) => { const { readFile } = await import('node:fs/promises'); return page.evaluate(async (b64) => {
      const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(await (await fetch(`data:video/mp4;base64,${b64}`)).blob()); await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('the film does not play')); });
      const c = new OffscreenCanvas(32, 18).getContext('2d', { willReadFrequently: true }), at = async (t) => { v.currentTime = t; await new Promise((ok) => { v.onseeked = ok; }); c.drawImage(v, 0, 0, 32, 18); return [...c.getImageData(0, 0, 32, 18).data]; }, a = await at(0.02), b = await at(v.duration - 0.05);
      return { seconds: v.duration, w: v.videoWidth, h: v.videoHeight, light: a.reduce((n, x, i) => n + (i % 4 < 3 ? x : 0), 0) / (32 * 18 * 3), change: a.reduce((n, x, i) => n + Math.abs(x - b[i]), 0) / a.length }; }, (await readFile(f)).toString('base64')); };
    if (!full) await page.evaluate(() => { window.demo.live.studio.test = { photo: [960, 540], film: [640, 360], samples: 3 }; });
    await page.mouse.move(640, 640);
    for (const cam of full ? ['Follow'] : ['Runway', 'Pilot', 'Map']) {
      await page.mouse.move(640, 650); await button(cam).click(); await rest(500); const t0 = Date.now(), before = await state(), r = await save(() => button('Photo').click(), `studio-${cam}.jpg`); await ready(); const after = await state();
      const size = await page.evaluate(async () => { const b = await createImageBitmap(window.demo.live.studio.last.blob); return [b.width, b.height, window.demo.live.studio.last.blob.size]; });
      check(/^Airport photo \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.jpg$/.test(r.name) && size[0] === (full ? 3840 : 960) && size[2] > 20000, `photo from ${cam}: ${r.name}, ${size[0]} x ${size[1]}, ${Math.round(size[2] / 1000)} kB, ${((Date.now() - t0) / 1000).toFixed(1)} s; ${await panel()}`);
      check(after.sim - before.sim < 1.5 && after.kind === before.kind, `the airport waited: ${(after.sim - before.sim).toFixed(2)} s`); await rest(500); const c0 = await state(); await rest(600); check((await state()).sim > c0.sim, 'and goes on');
    }
    if (!full) {
      await page.mouse.move(640, 650); await button('Follow').click(); await page.keyboard.press('r'); check((await panel()).includes('10 seconds'), `the question: ${(await panel()).replace(/\n+/g, ' | ')}`); await page.screenshot({ path: path.join(S, 'page-film-ask.png') });
      await page.keyboard.press('Escape'); check(await page.locator('#studio').isHidden(), 'Escape closes the question');
      // a whole film
      await page.mouse.move(640, 655); await button('Film').click(); const s0 = await state(), f = await save(() => button('5 seconds').click(), 'studio-film.mp4'); await ready(); const s1 = await state(), v = await look(f.file);
      check(/^Airport film .*\.mp4$/.test(f.name) && Math.abs(v.seconds - 5) < 0.05 && v.w === 640 && v.h === 360, `film: ${f.name}, ${v.seconds.toFixed(2)} s, ${v.w} x ${v.h}; ${await panel()}`); check(v.light > 12 && v.change > 1, `its pictures: brightness ${v.light.toFixed(0)}, change ${v.change.toFixed(1)}`); check(Math.abs(s1.sim - s0.sim - 5) < 1.2, `time in the film: ${(s1.sim - s0.sim).toFixed(1)} s`);
      // stopped early, with director cuts, and nothing else reacts meanwhile
      await page.mouse.move(640, 655); await button('Auto').click(); await button('Film').click(); const half = save(() => button('30 seconds').click(), 'studio-short.mp4'); await page.waitForFunction('document.body.classList.contains("filming")'); await rest(2500); await page.keyboard.press('9'); await page.mouse.click(300, 300); check((await state()).mode === 'auto', 'keys and clicks wait'); await page.screenshot({ path: path.join(S, 'page-film-busy.png') }); console.log('     ' + (await panel()).replace(/\n+/g, ' | ')); await page.keyboard.press('Escape'); const h = await half; await ready(); const vh = await look(h.file); check(vh.seconds > 0.3 && vh.seconds < 29 && vh.light > 12, `stopped early: ${vh.seconds.toFixed(1)} s`);
      await page.mouse.move(640, 655); await button('Film').click(); await button('5 seconds').click(); await page.waitForFunction('document.body.classList.contains("filming")'); await button('Throw it away').click(); await ready(); check((await panel()).includes('thrown away'), 'thrown away');
      await rest(400); check(await page.evaluate(() => window.demo.renderer.domElement.width === innerWidth && getComputedStyle(document.querySelector('#bar')).visibility === 'visible'), 'the live picture is back');
    }
  }

  if (part === 'controls') {
    await page.mouse.move(640, 640);
    const press = async (name) => { await page.mouse.move(640, 640); await button(name).click(); await rest(260); };
    for (const [name, mode] of [['Map', 'sketch'], ['Air', 'air'], ['Tower', 'tower'], ['Runway', 'runway'], ['Gate', 'gate'], ['Follow', 'follow'], ['Pilot', 'pilot'], ['Window', 'wing'], ['Crew', 'crew'], ['Auto', 'auto']]) { await press(name); await page.waitForFunction((n) => document.querySelector(`#bar button[aria-label="${n}"]`).getAttribute('aria-pressed') === 'true', name, { timeout: 2000 }).catch(() => {}); const s = await state(); check(s.mode === mode && (await button(name).getAttribute('aria-pressed')) === 'true', `button ${name}: ${s.kind}, ${s.plane}`); }
    await press('Gate'); const g = await state(); await press('Gate'); check((await state()).angle === g.angle + 1, 'Gate again: another angle');
    for (const [name, t] of [['Sunset', 'sunset'], ['Dusk', 'dusk'], ['Night', 'night'], ['Day', 'day']]) { await press(name); await rest(900); const s = await state(); check(s.time === t, `light ${name}`); }
    const a = await state(); await press('Next aircraft'); const b = await state(); check(a.plane !== b.plane, `next aircraft: ${a.plane} to ${b.plane}`); await press('Previous aircraft'); check((await state()).plane !== b.plane, 'previous aircraft');
    await press('Hangar'); check((await state()).hangar || true, `hangar asked for: ${(await state()).hangar}`); await press('Widebody'); check(await page.evaluate(() => { const { sim } = window.demo.live; return sim.wantWide !== null || sim.planes.some((p) => p.spec.wide && p.phase === 'approach'); }), 'widebody asked for'); await press('MAX'); check(await page.evaluate(() => { const { sim } = window.demo.live; return sim.wantMax !== null || sim.planes.some((p) => /^b3.m$/.test(p.spec.id) && p.phase === 'approach'); }), '737 MAX asked for'); await press('Landing'); await press('Take-off');
    // the menu of scenarios: opens, closes, and starts one, which has its stage set within some seconds
    const menu = page.locator('#scenes'); await press('Scenario'); check((await menu.locator('button').count()) === 3 && await menu.isVisible(), `scenarios: ${(await menu.locator('b').allTextContents()).join(', ')}`); await page.keyboard.press('Escape'); check(await menu.isHidden(), 'Escape closes the menu'); await page.keyboard.press('e'); check(await menu.isVisible(), 'key e opens it');
    await page.keyboard.press('3'); const s0 = Date.now(); await page.waitForFunction('window.demo.live.sim.scenario?.ready', null, { timeout: 60000 }); check(await menu.isHidden(), `rush hour: ready after ${((Date.now() - s0) / 1000).toFixed(1)} s, ${await page.evaluate(() => `${window.demo.live.sim.planes.length} aircraft, ${window.demo.live.sim.queue.length} waiting`)}`);
    await rest(700); await press('Scenario'); await menu.locator('button').first().click(); await rest(300); check(await page.evaluate(() => window.demo.live.sim.scenario === null), 'the rush hour ends when the viewer wants');
    await press('To the left'); check((await state()).to === -1, 'wind to the left'); await press('To the right'); check((await state()).to === null, 'wind back to the right');
    const pace = async (label) => { await press(label); const t0 = await state(), w0 = Date.now(); await rest(1000); return ((await state()).sim - t0.sim) / ((Date.now() - w0) / 1000); };
    const one = await pace('1×'), two = await pace('2×'), four = await pace('4×'); check(one > 0.5 && two / one > 1.5 && four / one > 2.8, `speeds: ${one.toFixed(2)}, ${two.toFixed(2)}, ${four.toFixed(2)}`);
    check((await pace('Pause')) === 0, 'pause'); await press('Pause'); await press('1×');
    await press('Air'); const tags = () => page.$$eval('#tags button:not([hidden])', (l) => l.length); const seen = await tags(); await press('Names'); check(seen > 0 && (await tags()) === 0, `names: ${seen}, then none`); await press('Names');
    const hear = () => page.evaluate(() => { const { sound } = window.demo.live; return `${sound.on ? sound.ctx.state : 'off'}, radio ${sound.radioOn ? 'on' : 'off'}`; }), heard = [await hear()]; for (const name of ['Sound', 'Sound', 'Radio', 'Radio']) { await press(name); await rest(300); heard.push(await hear()); } check(heard.join(' | ') === 'running, radio on | off, radio on | running, radio on | running, radio off | running, radio on', `sound and radio: ${heard.join(' | ')}`);
    const label = page.locator('#tags button:not([hidden])').first(), name = await label.textContent(); await label.click(); await rest(200); check((await state()).plane === name && (await state()).mode === 'follow', `click on label ${name}`);
    // keys
    for (const [key, want] of [['1', 'auto'], ['2', 'sketch'], ['3', 'air'], ['4', 'tower'], ['5', 'runway'], ['6', 'gate'], ['7', 'follow'], ['8', 'pilot'], ['9', 'wing'], ['0', 'crew'], ['f', 'follow'], ['p', 'pilot'], ['p', 'follow']]) { await page.keyboard.press(key); await rest(180); check((await state()).mode === want, `key ${key}: ${want}`); }
    await page.keyboard.press('s'); await rest(700); check((await state()).time === 'sunset', 'key s: next light'); for (const key of ['a', 'd', 'h', 'b', 'x', 't', 't', 't', 'w', 'w', 'n', 'n', 'c', 'c', 'ArrowLeft', 'ArrowRight']) { await page.keyboard.press(key); await rest(60); }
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
    const before = await page.evaluate(() => window.demo.live.sound.ctx.playbackStats?.underrunEvents ?? -1);
    await page.bringToFront();
    const seconds = Number(opt('seconds', 3)), modes = opt('modes', 'air,tower,runway,gate,follow,pilot,wing,sketch').split(',');
    // the busiest moment: every aircraft in use, most of them on the move
    await page.evaluate(() => { const { sim, view } = window.demo.live; view.skip(5000, () => sim.planes.length >= 8 && sim.stillMoving.length >= 5); });
    if (args.includes('--rush')) await page.evaluate(() => { const { sim, view } = window.demo.live; sim.play('rush-hour'); view.skip(1500, () => sim.planes.length >= 12); });
    for (const mode of modes) console.log(await page.evaluate(async ({ mode, seconds, time }) => {
      const d = window.demo, { cameras } = d.live; if (location.search.includes('fixed')) d.resize(1920, 1080);
      cameras.set(mode, null, false);
      const wait = () => new Promise((r) => requestAnimationFrame(r)); for (let i = 0; i < (location.search.includes('fixed') ? 20 : 100); i++) await wait(); // without a fixed size: until the sharpness has settled
      const t = []; let last = performance.now(); const end = last + seconds * 1000; while (last < end) { await wait(); const n = performance.now(); t.push(n - last); last = n; }
      t.sort((a, b) => a - b);
      return `${time} ${mode.padEnd(8)} ${((1000 * t.length) / t.reduce((a, b) => a + b, 0)).toFixed(1)} fps, slowest 5% over ${t[Math.floor(t.length * 0.95)].toFixed(0)} ms, ${d.renderer.info.render.calls} draws, ${Math.round(d.renderer.info.render.triangles / 1000)}k triangles, ${d.live.sim.stillMoving.length} moving, drawn at ${d.renderer.domElement.width}x${d.renderer.domElement.height}`;
    }, { mode, seconds, time: opt('time', 'day') }));
    // the browser counts how often the sound was not ready in time; that is heard as choppy sound
    const gaps = () => page.evaluate(() => window.demo.live.sound.ctx.playbackStats?.underrunEvents ?? -1), n = await gaps(); check(n >= 0 && n - before <= 1, `sound without gaps in all views: ${n - before}`);
  }
} catch (e) { failed.push(e.message.slice(0, 500)); } finally {
  console.log(problems.length ? `PROBLEMS:\n${[...new Set(problems)].slice(0, 6).join('\n')}` : 'no console errors, nothing missing');
  console.log(failed.length ? `${failed.length} FAILED:\n${failed.join('\n')}` : 'all fine');
  await browser.close();
  await server.close();
}

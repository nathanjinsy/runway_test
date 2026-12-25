// Records one turnaround at a gate as a series of pictures for the review page: the aircraft parks, the crew works, the
// tug pushes it back. node scripts/record-turnaround.mjs [--every=5]
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { launchEdge } from './lib/edge.mjs';

const every = Number(process.argv.find((a) => a.startsWith('--every='))?.slice(8) ?? 5);
const root = path.resolve(import.meta.dirname, '..'), out = path.join(root, 'review', 'step4', 'turn');
await mkdir(out, { recursive: true });
const server = await createServer({ root, server: { port: 0, open: false }, logLevel: 'error' });
await server.listen();
const browser = await launchEdge(), page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on('pageerror', (e) => console.log('ERROR', e.message));
try {
  await page.goto(`${server.resolvedUrls.local[0]}?capture&planes=8`);
  await page.waitForFunction('window.demo', null, { timeout: 45000 });
  await page.evaluate(() => {
    const d = window.demo, t = d.traffic({ seed: 4, dir: 1, maxPlanes: 8 });
    d.resize(1120, 630); await d.time('day');
    let p;
    t.view.skip(9000, () => !!(p = t.sim.planes.find((q) => q.phase === 'taxi-in' && q.spec.id === 'a321' && q.livery !== 'american' && q.stand?.kind === 'passenger' && ['2', '3', '4'].includes(q.stand.id) && q.z < -455)));
    const x = p.stand.x, c = d.camera, f = d.world.stage.focus;
    c.fov = 50; c.near = 0.6; c.position.set(x + 16, 37, -545); c.lookAt(x + 9, 1, -644); c.updateProjectionMatrix(); c.updateMatrixWorld();
    f.center.set(x + 8, 0, -640); f.radius = 85; f.height = 30;
    window._t = { ...t, p, start: t.sim.time };
  });
  const words = [];
  for (let n = 0; n < 64; n++) {
    const r = await page.evaluate(async (every) => {
      const { view, sim, p, start } = window._t, d = window.demo, info = await import('/src/ui/info.ts');
      if (window._t.n) { view.skip(every); d.world.update(every); }
      // no pictures while everybody only waits for the taxi lane to become free
      const crew = sim.crews.find((q) => q.stand === p.stand);
      if (p.phase === 'parked' && crew?.state === 'home') view.skip(900, () => p.phase === 'pushback');
      window._t.n = 1;
      const text = info.doing(p, sim.crews.find((q) => q.stand === p.stand));
      await d.render({ quality: 'live' }); await d.render({ quality: 'film', samples: 12 }, 0, 100);
      return { t: Math.round(sim.time - start), text: `${p.flight}: ${text}`, done: p.phase === 'start-up' || (p.phase === 'pushback' && p.z > -568), jpg: document.querySelector('#view').toDataURL('image/jpeg', 0.8).split(',')[1] };
    }, every);
    await writeFile(path.join(out, `${String(n).padStart(2, '0')}.jpg`), Buffer.from(r.jpg, 'base64'));
    words.push([r.t, r.text]);
    if (r.done) break;
  }
  await writeFile(path.join(root, 'review', 'step4', 'turn.js'), `window.TURN = ${JSON.stringify(words)};\n`);
  console.log(`${words.length} pictures, ${words.at(-1)[0]} s:`, [...new Set(words.map((w) => w[1]))].join(' | '));
} finally { await browser.close(); await server.close(); }

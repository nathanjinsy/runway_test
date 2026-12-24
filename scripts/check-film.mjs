// Measures how long one film-quality frame takes, several frames in a row, in the installed Edge.
// node scripts/check-film.mjs [view ...] [--samples=64] [--frames=6] [--size=1920x1080]
import path from 'node:path';
import { createServer } from 'vite';
import { launchEdge } from './lib/edge.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const views = args.filter((a) => !a.startsWith('--'));
if (!views.length) views.push('sunset', 'closeup');
const [width, height] = opt('size', '1920x1080').split('x').map(Number);
const samples = Number(opt('samples', 64)), frames = Number(opt('frames', 6));
const server = await createServer({ root: path.resolve(import.meta.dirname, '..'), server: { port: 0, open: false }, logLevel: 'error' });
await server.listen();
const browser = await launchEdge();
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.goto(`${server.resolvedUrls.local[0]}?capture`);
  await page.waitForFunction('window.demo', null, { timeout: 45000 });
  for (const view of views) {
    const start = Date.now();
    const ms = await page.evaluate(async (o) => {
      await window.demo.shoot({ ...o, quality: 'film', samples: 2 });
      const out = [];
      for (let i = 0; i < o.frames; i++) out.push((await window.demo.shoot({ ...o, quality: 'film' })).ms);
      return out;
    }, { view, width, height, samples, frames });
    console.log(`${view}: ${samples} renders per frame, ${ms.map((m) => Math.round(m)).join(', ')} ms (clock on this side: ${Date.now() - start} ms for all)`);
  }
} finally { await browser.close(); await server.close(); }

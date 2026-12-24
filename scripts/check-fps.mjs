// Measures the live frame rate in a visible Edge window on the real graphics chip.
// node scripts/check-fps.mjs [view ...] [--size=1920x1080] [--seconds=6] [--set="js run once before measuring"]
import path from 'node:path';
import { createServer } from 'vite';
import { launchEdge } from './lib/edge.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const views = args.filter((a) => !a.startsWith('--'));
if (!views.length) views.push('closeup', 'sunset', 'overview', 'sketch');
const [W, H] = opt('size', '1920x1080').split('x').map(Number);
const seconds = Number(opt('seconds', 6));
const variants = opt('variants', '').split('|');
const root = path.resolve(import.meta.dirname, '..');
const server = await createServer({ root, server: { port: 0, open: false }, logLevel: 'error' });
await server.listen();
const browser = await launchEdge({ headless: false, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--start-maximized', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
try {
  const page = await browser.newPage({ viewport: null });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto(`${server.resolvedUrls.local[0]}?capture&planes=${opt('planes', 5)}`);
  await page.waitForFunction('window.demo', null, { timeout: 45000 });
  await page.bringToFront();
  console.log(await page.evaluate(() => `${window.demo.gpu}; window ${innerWidth}x${innerHeight}; load ${Math.round(window.demo.loadMs)} ms`));
  for (const v of variants) for (const view of views) {
    const r = await page.evaluate(async ({ view, W, H, seconds, v }) => {
      const d = window.demo;
      await d.shoot({ view, quality: 'live', width: W, height: H });
      if (v) new Function('demo', v)(d);
      const frame = () => new Promise((ok) => requestAnimationFrame(ok));
      const draw = () => { d.world.update(1 / 60); d.renderer.info.reset(); d.pipe.live(d.camera); };
      for (let i = 0; i < 20; i++) { draw(); await frame(); }
      const times = []; let cpu = 0, last = performance.now(); const end = last + seconds * 1000;
      while (last < end) { const c = performance.now(); draw(); cpu += performance.now() - c; await frame(); const n = performance.now(); times.push(n - last); last = n; }
      times.sort((a, b) => a - b);
      const sum = times.reduce((a, b) => a + b, 0);
      return { fps: (1000 * times.length) / sum, p95: times[Math.floor(times.length * 0.95)], cpu: cpu / times.length, calls: d.renderer.info.render.calls, tris: d.renderer.info.render.triangles };
    }, { view, W, H, seconds, v });
    console.log(`${view.padEnd(9)} ${v ? `[${v.slice(0, 60)}] ` : ''}${r.fps.toFixed(1)} fps, slowest 5% over ${r.p95.toFixed(0)} ms, script ${r.cpu.toFixed(1)} ms, ${r.calls} draws, ${Math.round(r.tris / 1000)}k triangles`);
  }
} finally { await browser.close(); await server.close(); }

// Takes pictures of the prepared views in the installed Edge.
// node scripts/check-shots.mjs [view:quality[:colours[:samples[:detail]]]]... [--size=1600x900] [--out=shots]
// `detail` is one of the close-up cameras below.
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { launchEdge } from './lib/edge.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const jobs = args.filter((a) => !a.startsWith('--'));
if (!jobs.length) jobs.push('sketch:live', 'sunset:live', 'closeup:live', 'overview:live');
const [W, H] = opt('size', '1600x900').split('x').map(Number);
const root = path.resolve(import.meta.dirname, '..');
const out = path.resolve(root, opt('out', 'shots'));
const tweak = opt('tweak', '');
const cam = (p, t, fov) => `camera.position.set(${p}); camera.lookAt(${t}); camera.fov=${fov}; camera.updateProjectionMatrix();`;
const DETAILS = {
  nose: cam([200, 5.5, -378], [228, 5.6, -409], 17), engine: cam([214, 3.0, -386], [235, 3.4, -402], 24), gear: cam([247, 1.6, -388], [250, 2.2, -407], 24),
  tail: cam([304, 9, -372], [272, 9, -411], 26), wing: cam([282, 16, -380], [254, 4, -402], 34), side: cam([242, 6.5, -335], [249, 6.5, -411], 24),
  left: cam([-1180, 70, 431], [-880, 0, 431], 24), right: cam([1260, 70, 943], [980, 0, 943], 24), chevron: cam([-1420, 60, 943], [-1200, 0, 943], 26),
};
await mkdir(out, { recursive: true });
const server = await createServer({ root, server: { port: 0, open: false }, logLevel: 'error' });
await server.listen();
const browser = await launchEdge();
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text().slice(0, 1800)); });
page.on('pageerror', (e) => problems.push(e.message));
try {
  await page.goto(`${server.resolvedUrls.local[0]}?capture&planes=${opt('planes', 5)}`);
  // stop at the first sign of trouble instead of waiting for the time limit
  const failed = new Promise((_, no) => { page.once('pageerror', (e) => no(e)); page.on('response', (r) => { if (r.status() >= 500) no(new Error(`${r.status()} ${r.url()}`)); }); });
  await Promise.race([failed, page.waitForFunction('window.demo || document.querySelector("#status")?.textContent.startsWith("Could not")', null, { timeout: 45000 })]);
  failed.catch(() => {});
  const info = await page.evaluate(() => window.demo && { gpu: window.demo.gpu, load: Math.round(window.demo.loadMs), tris: window.demo.planeTriangles });
  console.log(info ?? (await page.textContent('#status')));
  for (const j of info ? jobs : []) {
    const [view, quality = 'live', colours = '0', samples = '32', detail = ''] = j.split(':');
    const h = H, w = view === 'sketch' ? Math.round((H * 2045) / 1600) : W;
    const r = await page.evaluate(async (o) => {
      await window.demo.shoot({ ...o, samples: 2 }); // the first run compiles shaders, which would spoil the timing
      const s = await window.demo.shoot(o);
      return { ...s, png: document.querySelector('#view').toDataURL('image/png').slice(22) };
    }, { view, quality, colours: Number(colours), samples: Number(samples), width: w, height: h, tweak: DETAILS[detail] ?? tweak });
    const name = `${view}-${quality}${colours !== '0' ? `-c${colours}` : ''}${detail && `-${detail}`}${opt('tag', '')}.png`;
    await writeFile(path.join(out, name), Buffer.from(r.png, 'base64'));
    console.log(`${name}: ${w}x${h} ${Math.round(r.ms)} ms, ${r.calls} draws, ${Math.round(r.triangles / 1000)}k triangles`);
  }
} finally {
  if (problems.length) console.log(`PAGE MESSAGES (${problems.length}):\n${[...new Set(problems)].slice(0, 5).join('\n---\n')}`);
  await browser.close();
  await server.close();
}

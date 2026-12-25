// Pictures of the real page, controls included: node scripts/check-views.mjs mode[.time[.angle[.condition]]] ... [--size=1440x810] [--out=shots/views] [--bar] [--seed=4]
// The condition is JavaScript about the simulation, for example "sim.planes.some((p) => p.phase === 'take-off')".
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launchEdge } from './lib/edge.mjs';

const args = process.argv.slice(2), opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const jobs = args.filter((a) => !a.startsWith('--')), [W, H] = opt('size', '1440x810').split('x').map(Number);
const root = path.resolve(import.meta.dirname, '..'), out = path.resolve(root, opt('out', 'shots/views'));
await mkdir(out, { recursive: true });
const server = await createServer({ root, server: { port: 0, open: false }, logLevel: 'error' });
await server.listen();
const browser = await launchEdge(), page = await browser.newPage({ viewport: { width: W, height: H } }), problems = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text().slice(0, 900)); });
page.on('pageerror', (e) => problems.push(e.message));
try {
  await page.goto(`${server.resolvedUrls.local[0]}?fixed&seed=${opt('seed', 4)}&dir=${opt('dir', 'right')}`);
  await page.waitForFunction('window.demo?.live', null, { timeout: 60000 });
  await page.waitForTimeout(600);
  for (const j of jobs) {
    const [mode, time = 'day', angle = '0', ...rest] = j.split('.'), when = rest.join('.');
    const said = await page.evaluate(async ({ mode, time, angle, when }) => {
      const { sim, view, cameras, light } = window.demo.live;
      await light(time);
      if (when && !view.skip(6000, new Function('sim', `return ${when}`).bind(null, sim))) return 'the moment never came';
      cameras.plane = null; cameras.set(mode, null, false); for (let i = 0; i < Number(angle); i++) cameras.set(mode, cameras.plane, false);
      return cameras.plane ? `${cameras.plane.flight} ${cameras.plane.phase}` : 'no aircraft';
    }, { mode, time, angle, when });
    if (args.includes('--bar')) await page.mouse.move(W / 2, H - 60 - Math.random() * 9); 
    await page.waitForTimeout(1500);
    const name = `${mode}-${time}-${angle}`;
    await page.screenshot({ path: path.join(out, `${name}.jpg`), type: 'jpeg', quality: 88 });
    console.log(`${name}: ${said}`);
  }
} finally {
  if (problems.length) console.log(`PROBLEMS:\n${[...new Set(problems)].slice(0, 5).join('\n---\n')}`);
  await browser.close(); await server.close();
}

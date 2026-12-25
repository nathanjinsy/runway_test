// Records simulated traffic for the review page, with positions fitted onto Nathan's hand-drawn lines.
// node scripts/record-traffic.mjs  ->  review/step3/traffic.js
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { MATCH, toX, toY } from './lib/drawing.mjs';

const root = path.resolve(import.meta.dirname, '..');
const server = await createServer({ root, server: { middlewareMode: true, watch: null }, appType: 'custom', logLevel: 'error' });
const { FLEET, Traffic } = await server.ssrLoadModule('/src/sim/traffic.ts');
const { doing } = await server.ssrLoadModule('/src/ui/info.ts');
const MINUTES = 16, EVERY = 1;
const out = {};
for (const [name, dir, seed] of [['right', 1, 4], ['left', -1, 5]]) {
  const sim = new Traffic({ seed, dir, maxPlanes: 8, fleet: FLEET });
  sim.advance(200);
  sim.requestHangar(); // so that the hangars are part of the story
  sim.advance(100);
  const words = [], frames = [];
  for (let t = 0; t < MINUTES * 60; t += EVERY) {
    frames.push(sim.planes.filter((p) => Math.abs(p.x) < 1750).map((p) => {
      const c = Math.cos(p.heading), s = Math.sin(p.heading), mid = p.spec.wheelbase * 0.4;
      const x = toX(p.x + c * mid, p.z + s * mid), y = toY(p.x + c * mid, p.z + s * mid);
      const a = Math.atan2(toY(p.x + c * 60, p.z + s * 60) - toY(p.x - c * 60, p.z - s * 60), toX(p.x + c * 60, p.z + s * 60) - toX(p.x - c * 60, p.z - s * 60));
      const text = `${p.flight} ${doing(p)}`;
      let w = words.indexOf(text); if (w < 0) w = words.push(text) - 1;
      const colour = ['american', 'united', 'delta', 'fedex', 'ups'].indexOf(p.livery);
      return [p.id, Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(a * 1000) / 1000, Math.round(p.y), w, colour, Math.round(p.spec.length / 1.25)];
    }));
    sim.advance(EVERY);
  }
  out[name] = { words, frames };
}
const file = path.join(root, 'review/step3/traffic.js');
await writeFile(file, `window.TRAFFIC = ${JSON.stringify(out)};\n`);
await server.close();
const off = MATCH.map((m) => Math.hypot(toX(m[0], m[1]) - m[2], toY(m[0], m[1]) - m[3]));
console.log(`${out.right.frames.length} seconds each way; matched points are off by ${(off.reduce((a, b) => a + b, 0) / off.length).toFixed(1)} px on average, ${Math.max(...off).toFixed(0)} at most`);

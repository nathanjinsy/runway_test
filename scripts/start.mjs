// Starts the airport: builds it if something has changed since the last time, then opens it in the browser.
// npm start [-- --no-open] [-- --port=5173]
import path from 'node:path';
import { readdir, stat } from 'node:fs/promises';
import { build, preview } from 'vite';

const root = path.resolve(import.meta.dirname, '..'), dist = path.join(root, 'dist'), port = Number(process.argv.find((a) => a.startsWith('--port='))?.slice(7) ?? 5173);
/** Time of the last change in a file or folder; 0 if it does not exist. */
const changed = async (p) => {
  const s = await stat(p).catch(() => null);
  if (!s?.isDirectory()) return s?.mtimeMs ?? 0;
  return Math.max(s.mtimeMs, ...(await Promise.all((await readdir(p)).map((f) => changed(path.join(p, f))))));
};
const [sources, built] = await Promise.all([Promise.all(['src', 'public', 'index.html', 'vite.config.ts', 'package-lock.json'].map((f) => changed(path.join(root, f)))), changed(path.join(dist, 'index.html'))]);
if (Math.max(...sources) > built) { console.log('Preparing the airport ...'); await build({ root, logLevel: 'warn' }); }
const server = await preview({ root, logLevel: 'warn', preview: { port, open: !process.argv.includes('--no-open') } });
console.log(`The airport is open at ${server.resolvedUrls.local[0]}\nKeep this window open while you watch. Ctrl+C ends it.`);

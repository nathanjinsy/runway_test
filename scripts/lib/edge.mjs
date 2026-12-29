// Starts the installed Edge (or Chrome, with BROWSER=chrome) and a small local file server that only this script uses.
import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.gltf': 'model/gltf+json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
export const GPU_ARGS = ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--disable-background-timer-throttling'];

/** Serves `roots` ({ '/prefix/': folder }) and in-memory `blobs`, and collects anything the page POSTs to /save/<name>. */
export async function localServer(roots, blobs = {}, onSave = () => {}) {
  const server = http.createServer(async (req, res) => {
    try {
      const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (req.method === 'POST' && url.startsWith('/save/')) {
        const parts = [];
        for await (const c of req) parts.push(c);
        await onSave(url.slice(6), Buffer.concat(parts));
        res.end('ok');
        return;
      }
      if (blobs[url]) { res.setHeader('Content-Type', url.endsWith('.html') || url === '/' ? 'text/html' : 'application/octet-stream'); res.end(blobs[url]); return; }
      for (const [prefix, dir] of Object.entries(roots)) {
        if (!url.startsWith(prefix)) continue;
        const f = path.resolve(dir, url.slice(prefix.length));
        if (!f.startsWith(path.resolve(dir))) break;
        res.setHeader('Content-Type', TYPES[path.extname(f)] ?? 'application/octet-stream');
        res.end(await readFile(f));
        return;
      }
      res.statusCode = 404; res.end();
    } catch { res.statusCode = 404; res.end(); }
  });
  server.keepAliveTimeout = 120000; // a busy page may ask for the next file much later, on the same line
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

/** The page may make sound without a click, but nothing comes out of the loudspeakers. */
export const launchEdge = (opts = {}) => chromium.launch({ channel: process.env.BROWSER === 'chrome' ? 'chrome' : 'msedge', ...opts, args: [...(opts.args ?? GPU_ARGS), '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });

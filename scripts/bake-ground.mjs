// Shrinks the ground photos once, for good, to the size the airport shows, so that it need not do that at every start.
// Reads what fetch-assets.mjs has downloaded to .cache/ and writes public/assets/mat/<name>_diff.jpg.
import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { MATERIALS } from './fetch-assets.mjs';
import { launchEdge } from './lib/edge.mjs';

const root = path.resolve(import.meta.dirname, '..'), from = path.join(root, '.cache', 'polyhaven', 'mat'), to = path.join(root, 'public', 'assets', 'mat'), SIZE = 1024;
await mkdir(to, { recursive: true });
const browser = await launchEdge(), page = await browser.newPage();
for (const id of MATERIALS) {
  const jpg = await page.evaluate(async ([data, size]) => {
    const b = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob(), { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' });
    const c = new OffscreenCanvas(size, size); c.getContext('2d', { alpha: false }).drawImage(b, 0, 0);
    const r = new FileReader(); r.readAsDataURL(await c.convertToBlob({ type: 'image/jpeg', quality: 0.95 })); await new Promise((ok) => { r.onload = ok; });
    return r.result.split(',')[1];
  }, [await readFile(path.join(from, `${id}_diff_2k.jpg`), 'base64'), SIZE]);
  const b = Buffer.from(jpg, 'base64'); await writeFile(path.join(to, `${id}_diff.jpg`), b); console.log(`${id}: ${Math.round(b.length / 1000)} kB`);
}
await browser.close();

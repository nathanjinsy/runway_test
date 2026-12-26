// One-time download of CC0 skies, materials and tree models from Poly Haven. Afterwards run bake-sky.mjs, bake-trees.mjs and bake-ground.mjs.
// Raw files go to .cache/ (not shipped); finished files go to public/assets/.
import { mkdir, writeFile, copyFile, stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const cache = path.join(root, '.cache', 'polyhaven');
const out = path.join(root, 'public', 'assets');
const headers = { 'User-Agent': 'asset-fetch-script' };

export const SKIES = {
  day: 'kloofendal_48d_partly_cloudy_puresky',
  sunset: 'belfast_sunset_puresky',
  dusk: 'qwantani_dusk_2_puresky',
  night: 'qwantani_moonrise_puresky',
};
export const MATERIALS = [
  'aerial_asphalt_01', 'asphalt_04', 'clean_asphalt', 'granular_concrete', 'concrete_floor_02',
  'leafy_grass', 'rocky_terrain_02',
];
export const TREES = ['tree_small_02', 'island_tree_01', 'island_tree_02'];

const exists = async (f, size) => {
  try { const s = await stat(f); return size ? s.size === size : s.size > 0; } catch { return false; }
};
async function get(url, file, size) {
  if (await exists(file, size)) return 0;
  await mkdir(path.dirname(file), { recursive: true });
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const b = Buffer.from(await r.arrayBuffer());
  await writeFile(file, b);
  return b.length;
}
const files = async (id) => (await fetch(`https://api.polyhaven.com/files/${id}`, { headers })).json();

async function sky(id) {
  const f = (await files(id)).hdri['8k'].hdr;
  return get(f.url, path.join(cache, 'sky', `${id}.hdr`), f.size);
}
async function material(id) {
  const f = await files(id);
  let n = 0;
  for (const [kind, name] of [['Diffuse', 'diff'], ['nor_gl', 'nor'], ['Rough', 'rough']]) {
    const res = kind === 'Diffuse' ? '2k' : '1k';
    const j = f[kind][res].jpg;
    const raw = path.join(cache, 'mat', `${id}_${name}_${res}.jpg`);
    n += await get(j.url, raw, j.size);
    await mkdir(path.join(out, 'mat'), { recursive: true });
    if (kind !== 'Diffuse') await copyFile(raw, path.join(out, 'mat', `${id}_${name}.jpg`)); // bake-ground.mjs shrinks the colour photos
  }
  return n;
}
async function tree(id) {
  const g = (await files(id)).gltf['1k'].gltf;
  const dir = path.join(cache, 'tree', id);
  let n = await get(g.url, path.join(dir, `${id}.gltf`), g.size);
  await Promise.all(Object.entries(g.include).map(async ([p, i]) => {
    const target = path.resolve(dir, p);
    if (!target.startsWith(dir + path.sep)) throw new Error(`unexpected path ${p}`);
    n += await get(i.url, target, i.size);
  }));
  return n;
}

if (import.meta.main) {
  const jobs = [
    ...Object.values(SKIES).map((k) => [k, sky]),
    ...MATERIALS.map((k) => [k, material]),
    ...TREES.map((k) => [k, tree]),
  ];
  const t = Date.now();
  const queue = [...jobs];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let j = queue.shift(); j; j = queue.shift()) {
      const n = await j[1](j[0]);
      console.log(`${j[0]}: ${(n / 1e6).toFixed(1)} MB`);
    }
  }));
  await writeFile(path.join(out, 'SOURCES.md'), [
    '# Asset sources', '',
    'Pictures come from [Poly Haven](https://polyhaven.com) and are CC0 (free for any use, no credit required).', '',
    ...jobs.map(([k, fn]) => `- ${fn === sky ? 'Sky' : fn === tree ? 'Tree (rendered to flat pictures)' : 'Material'}: https://polyhaven.com/a/${k}`),
    // made by bake-sounds.mjs
    '- Birds: https://bigsoundbank.com/countryside-3-s1911.html (CC0)', '- Crickets: https://bigsoundbank.com/campaign-at-night-4-s1880.html (CC0)', '- Voices: spoken by the voice model Kokoro, https://huggingface.co/hexgrad/Kokoro-82M (Apache 2.0)', '',
  ].join('\n'));
  console.log(`done in ${((Date.now() - t) / 1000).toFixed(0)} s`);
}

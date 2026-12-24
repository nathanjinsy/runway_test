// Renders the CC0 tree models from several sides into two flat atlases (colour and surface direction).
import path from 'node:path';
import { writeFile, mkdir } from 'node:fs/promises';
import { TREES } from './fetch-assets.mjs';
import { localServer, launchEdge } from './lib/edge.mjs';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'public', 'assets', 'trees');
await mkdir(out, { recursive: true });
const html = `<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script><script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
window.bake = async (ids, tile, ss) => {
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: false, preserveDrawingBuffer: true });
  r.setSize(tile * ss, tile * ss, false); r.setClearColor(0, 0);
  const sides = 4, W = tile * sides, H = tile * ids.length;
  const col = new OffscreenCanvas(W, H), nor = new OffscreenCanvas(W, H);
  const cc = col.getContext('2d'), nc = nor.getContext('2d');
  nc.fillStyle = 'rgb(128,128,255)'; nc.fillRect(0, 0, W, H);
  cc.imageSmoothingQuality = nc.imageSmoothingQuality = 'high';
  const info = [];
  for (let i = 0; i < ids.length; i++) {
    const g = (await new GLTFLoader().loadAsync('/tree/' + ids[i] + '/' + ids[i] + '.gltf')).scene;
    g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const half = Math.max(size.y, Math.hypot(size.x, size.z) * 0.92) / 2;
    const cam = new THREE.OrthographicCamera(-half, half, half * 2, 0, 0.1, 1000);
    const meshes = []; g.traverse((o) => { if (o.isMesh) meshes.push(o); });
    const flat = meshes.map((m) => new THREE.MeshBasicMaterial({ map: m.material.map, alphaMap: m.material.alphaMap, alphaTest: m.material.transparent || m.material.alphaTest ? 0.35 : 0, side: THREE.DoubleSide }));
    const nm = meshes.map((m, j) => { const n = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
      if (flat[j].alphaTest) n.onBeforeCompile = (s) => { s.uniforms.uMap = { value: m.material.map }; s.vertexShader = 'varying vec2 vU;\\n' + s.vertexShader.replace('#include <uv_vertex>', 'vU = uv;');
        s.fragmentShader = 'varying vec2 vU; uniform sampler2D uMap;\\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\\n if (texture2D(uMap, vU).a < 0.35) discard;'); };
      return n; });
    const scene = new THREE.Scene(); scene.add(g);
    info.push({ id: ids[i], height: size.y, halfWidth: half, tris: meshes.reduce((a, m) => a + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0), mats: meshes.map((m) => m.material.name + (m.material.transparent ? ' T' : '') + ' ' + m.material.alphaTest) });
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      cam.position.set(c.x + Math.sin(a) * 100, box.min.y, c.z + Math.cos(a) * 100); cam.lookAt(c.x, box.min.y, c.z); cam.updateMatrixWorld();
      meshes.forEach((m, j) => { m.material = flat[j]; }); r.render(scene, cam); cc.drawImage(r.domElement, s * tile, i * tile, tile, tile);
      meshes.forEach((m, j) => { m.material = nm[j]; }); r.render(scene, cam); nc.drawImage(r.domElement, s * tile, i * tile, tile, tile);
    }
  }
  for (const [n, c, q] of [['color', col, 0.9], ['normal', nor, 0.85]]) await fetch('/save/' + n + '.webp', { method: 'POST', body: await c.convertToBlob({ type: 'image/webp', quality: q }) });
  return info;
};
window.ready = true;
</script>`;
const server = await localServer({ '/three/': path.join(root, 'node_modules/three'), '/tree/': path.join(root, '.cache/polyhaven/tree') }, { '/': Buffer.from(html) }, async (n, d) => { await writeFile(path.join(out, n), d); console.log(n, (d.length / 1e6).toFixed(2), 'MB'); });
const browser = await launchEdge();
const page = await browser.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('page:', m.text()); });
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.goto(server.url);
await page.waitForFunction('window.ready');
const info = await page.evaluate(([ids]) => window.bake(ids, 512, 4), [TREES]);
console.log(JSON.stringify(info, null, 1));
await writeFile(path.join(out, 'trees.json'), JSON.stringify(info.map(({ id, height, halfWidth }) => ({ id, height, halfWidth })), null, 1));
await browser.close(); server.close();

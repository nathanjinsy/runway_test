import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Pipeline } from './view/pipeline';
import { createWorld, type World } from './world/world';
import { SHOTS, type Shot } from './film/shots';

const q = new URLSearchParams(location.search);
const label = document.querySelector<HTMLDivElement>('#status')!;
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: q.has('capture') });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NoToneMapping;
renderer.info.autoReset = false;

const camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.8, 60000);
let shot: Shot = SHOTS[q.get('view') ?? 'closeup'] ?? SHOTS.closeup!;

function frame(s: Shot, w: World, p: Pipeline, colours: number) {
  shot = s;
  const t = w.setTime(s.time);
  p.exposure = t.exposure;
  p.bloom = t.bloom;
  w.setSketchColours(colours);
  w.setLineWeight(s.lineWeight ?? 1.1, s.position[1] > 2000);
  s.stage(w, 0);
  camera.fov = s.fov;
  camera.position.set(...s.position);
  camera.up.set(0, 1, 0);
  camera.near = s.position[1] > 200 ? 40 : 0.6;
  camera.lookAt(...s.target);
  camera.updateProjectionMatrix();
  w.stage.focus.center.set(...s.shadow.center);
  w.stage.focus.radius = s.shadow.radius;
  w.stage.focus.height = s.shadow.height;
}

async function start() {
  const t0 = performance.now();
  const world = await createWorld(renderer, `${import.meta.env.BASE_URL}assets/`, Number(q.get('planes') ?? 5), (s) => { label.textContent = s; });
  const pipe = new Pipeline(renderer, world.stage);
  const resize = (w: number, h: number) => { renderer.setPixelRatio(1); renderer.setSize(w, h, false); pipe.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  const colours = Number(q.get('colours') ?? 0);
  frame(shot, world, pipe, colours);
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const wait = () => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); };

  /** Used by the check scripts to take pictures and measure speed. */
  const api = {
    loadMs: performance.now() - t0,
    gpu: (() => { const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown'; })(),
    async shoot(o: { view: string; quality: 'live' | 'film'; colours?: number; width: number; height: number; samples?: number; tweak?: string }) {
      cancelAnimationFrame(raf);
      const s = SHOTS[o.view]!;
      resize(o.width, o.height);
      frame(s, world, pipe, o.colours ?? 0);
      if (o.tweak) new Function('camera', 'world', 'pipe', 'THREE', o.tweak)(camera, world, pipe, THREE);
      renderer.info.reset();
      const t = performance.now();
      if (o.quality === 'live') pipe.live(camera);
      else await pipe.film(camera, { samples: o.samples ?? 32, aperture: s.aperture, focusDistance: camera.position.distanceTo(new THREE.Vector3(...s.focusOn)), shutter: (k) => s.stage(world, k) });
      wait();
      return { ms: performance.now() - t, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    },
    planeTriangles: world.planes[0]!.craft.triangles,
    world, pipe, camera, renderer,
  };
  Object.assign(window, { demo: api });

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(...shot.target);
  controls.maxPolarAngle = Math.PI * 0.6; // may look slightly upwards; the loop below keeps the camera above ground
  controls.enableDamping = true;
  let raf = 0, last = performance.now();
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    controls.update();
    camera.position.y = Math.max(1.2, camera.position.y);
    world.update(dt);
    renderer.info.reset();
    pipe.live(camera);
  };
  label.remove();
  if (q.has('capture')) return;
  const fit = () => resize(innerWidth, innerHeight);
  addEventListener('resize', fit);
  fit();
  // number keys switch between the prepared views; C blends towards the sketch colours
  let k = colours;
  addEventListener('keydown', (e) => {
    const names = Object.keys(SHOTS), n = Number(e.key) - 1;
    if (names[n]) { frame(SHOTS[names[n]]!, world, pipe, k); fit(); controls.target.set(...shot.target); }
    if (e.key === 'c') { k = k > 0.5 ? 0 : 1; world.setSketchColours(k); }
  });
  raf = requestAnimationFrame(loop);
}

start().catch((e: unknown) => { label.textContent = `Could not start: ${e instanceof Error ? e.message : String(e)}`; console.error(e); });

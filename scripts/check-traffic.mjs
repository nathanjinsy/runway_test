// Takes pictures of moving traffic at chosen moments, in the installed Edge.
// node scripts/check-traffic.mjs [moment[:quality[:samples]]]... [--size=1600x900] [--out=shots]
// A free viewpoint: name@x,y,z/x,y,z/fov[/light[/radius[/seconds of traffic first]]], from the first point to the second.
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { launchEdge } from './lib/edge.mjs';

/**
 * Each moment: the traffic to simulate, which aircraft to wait for (`find`), seconds to wait after that, and the camera.
 * `cam` is [ahead, up, right] of the aircraft in metres and `look` the point to look at, in the same terms.
 */
/** One more aircraft that the viewer has called. */
const GUEST = { guest: true };
const MOMENTS = {
  'approach-right': { dir: 1, seed: 4, find: "p.phase === 'approach' && p.eta < 9", cam: [120, 4, 62], look: [0, 6, 0], fov: 30 },
  'touchdown-right': { dir: 1, seed: 4, find: "p.phase === 'rollout'", wait: 0.7, cam: [66, 3.4, -58], look: [2, 5, 0], fov: 34 },
  'smoke': { dir: 1, seed: 4, find: "p.phase === 'rollout'", wait: 0.85, cam: [38, 3.2, -52], look: [-22, 5, 0], fov: 46 }, 'smoke2': { dir: 1, seed: 4, find: "p.phase === 'rollout'", wait: 2.1, cam: [-30, 4, 66], look: [-52, 5, 0], fov: 60 },
  'spray': { dir: 1, seed: 4, find: "p.phase === 'rollout'", wait: 4.6, cam: [70, 4, -40], look: [0, 4, 0], fov: 40 }, 'spray2': { dir: -1, seed: 5, find: "p.phase === 'take-off' && p.v > 58", cam: [60, 3, 48], look: [-10, 4, 0], fov: 44 },
  'vapour': { dir: 1, seed: 4, find: "p.phase === 'approach' && p.eta < 4", cam: [-78, -4, 34], look: [0, 6, 0], fov: 40 },
  'touchdown-left': { dir: -1, seed: 5, find: "p.phase === 'rollout'", wait: 0.7, cam: [70, 3, 60], look: [2, 5, 0], fov: 34 },
  'brake-left': { dir: -1, seed: 5, find: "p.phase === 'rollout'", wait: 4, cam: [-64, 14, 44], look: [10, 5, 0], fov: 38 },
  'takeoff-right': { dir: 1, seed: 4, find: "p.phase === 'climb'", wait: 1.6, cam: [88, -4, 74], look: [0, 5, 0], fov: 34 },
  'takeoff-left': { dir: -1, seed: 5, find: "p.phase === 'climb'", wait: 2.4, cam: [96, -8, -80], look: [0, 5, 0], fov: 34 },
  'climb-left': { dir: -1, seed: 5, find: "p.phase === 'climb'", wait: 14, cam: [80, -30, 90], look: [0, 4, 0], fov: 34 },
  pushback: { dir: 1, seed: 4, find: "p.phase === 'pushback' && Math.abs(p.heading + Math.PI / 2) > 0.7", cam: [104, 9, 60], look: [4, 6, 0], fov: 34 },
  'taxi-near': { dir: 1, seed: 4, limit: 6000, find: "p.phase === 'taxi-in' && p.z < -380 && p.x > 380 && p.x < 600 && p.v > 5", cam: [58, 5, 40], look: [2, 5, 0], fov: 36 },
  circle: { dir: -1, seed: 5, limit: 9000, find: "p.pad && p.phase === 'taxi-in' && p.z > -330 && p.z < -300 && Math.abs(p.x - 214) < 180", cam: [60, 46, 88], look: [0, 0, 0], fov: 40 },
  exit: { dir: -1, seed: 5, find: "p.phase === 'taxi-in' && p.way === 'W2' && p.steer > 0.1", wait: 5, cam: [70, 20, 60], look: [0, 4, 0], fov: 40 },
  hold: { dir: 1, seed: 4, find: "p.phase === 'taxi-in' && p.waited > 4 && p.route.stops[p.nextStop]?.runway === 1", cam: [-80, 12, 40], look: [60, 0, 0], fov: 40 },
  'pilot-right': { dir: 1, seed: 4, find: "p.phase === 'approach' && p.way === 'E2' && p.eta < 19", pilot: true },
  'pilot-left': { dir: -1, seed: 5, find: "p.phase === 'approach' && p.way === 'W3' && p.eta < 19", pilot: true },
  // the larger types and moving parts
  'wide-land': { dir: -1, seed: 5, limit: 9000, find: "p.phase === 'rollout' && p.spec.id === 'b763'", wait: 0.55, cam: [84, 3.2, 66], look: [6, 6, 0], fov: 36 },
  'wide-brake': { dir: -1, seed: 5, limit: 9000, find: "p.phase === 'rollout' && p.spec.id === 'b763' && p.v < 50", cam: [-52, 15, -58], look: [4, 5, -8], fov: 40 },
  'wide-off': { dir: 1, seed: 4, limit: 9000, find: "p.phase === 'climb' && p.spec.id === 'b763'", wait: 2.2, cam: [104, -6, 78], look: [2, 6, 0], fov: 36 },
  'gear-up': { dir: 1, seed: 4, limit: 9000, find: "p.phase === 'climb' && p.gear < 0.62", cam: [46, -26, 44], look: [2, 2, 0], fov: 40 },
  'cargo-off': { dir: 1, seed: 4, limit: 9000, find: "p.phase === 'climb' && p.spec.id === 'b763f'", wait: 1.6, cam: [92, -5, -84], look: [2, 6, 0], fov: 38 },
  'cargo-stand': { dir: 1, seed: 4, limit: 9000, find: "p.phase === 'parked' && p.spec.id === 'b763f'", cam: [84, 7, 62], look: [0, 6, 0], fov: 42 },
  'hangar-door': { dir: 1, seed: 6, limit: 20000, hangar: true, find: "p.phase === 'tow-in' && p.hooked && p.v > 0.5 && p.phaseTime > 14", cam: [-58, 9, 74], look: [18, 7, 0], fov: 44 },
  'hangar-wait': { dir: -1, seed: 6, limit: 20000, hangar: true, find: "p.phase === 'tow-in' && !p.hooked && p.phaseTime > 6", cam: [-44, 16, -66], look: [30, 5, 0], fov: 46 },
  'hangar-in': { dir: 1, seed: 6, limit: 20000, hangar: true, find: "p.phase === 'parked' && p.stand.id === 'H1' && p.phaseTime > 20", cam: [-96, 7, 26], look: [0, 8, 0], fov: 42 },
  'hangar-out': { dir: 1, seed: 6, limit: 20000, find: "p.phase === 'pushback' && p.stand.kind === 'hangar' && p.v > 1.5 && p.phaseTime > 30", cam: [-84, 12, 52], look: [22, 4, -4], fov: 44 },
  tug: { dir: 1, seed: 4, limit: 6000, find: "p.phase === 'pushback' && p.v > 2 && p.stand.kind === 'passenger'", cam: [44, 3.2, 15], look: [22, 2.6, 0], fov: 34 },
  'wide-sunset': { dir: 1, seed: 9, limit: 12000, light: 'sunset', find: "p.phase === 'flare' && p.spec.id === 'b763' && p.y < 3", cam: [104, 1.6, -34], look: [0, 7, 0], fov: 32 },
  'united-final': { dir: 1, seed: 4, limit: 9000, find: "p.phase === 'approach' && p.livery === 'united' && p.eta < 5", cam: [96, 2, -52], look: [2, 5, 0], fov: 32 },
  family: { family: [['b738', 'american', 158, -446, 2.3], ['b763', 'united', 222, -478, 2.3], ['b763f', 'fedex', 306, -478, 2.3], ['a321', 'delta', 372, -446, 2.3]], from: [196, 30, -96], to: [264, 9, -470], fov: 22 },
  'family-777': { family: [['b77w', 'cathay', 120, -452, 2.5], ['b77w', 'united', 232, -478, 2.5], ['b77w', 'american', 344, -504, 2.5]], from: [2, 15, -322], to: [214, 7, -474], fov: 36 },
  'family-max': { family: [['b37m', 'southwest', 150, -446, 2.45], ['b38m', 'american', 222, -462, 2.45], ['b39m', 'united', 300, -478, 2.45]], from: [118, 17, -318], to: [212, 6, -462], fov: 40 },
  queue: { dir: 1, seed: 4, limit: 12000, find: "p.phase === 'taxi-out' && p.waited > 4 && sim.planes.some((q) => q !== p && q.phase === 'taxi-out' && Math.hypot(q.x - p.x, q.z - p.z) < 170)", cam: [74, 15, -60], look: [-24, 2, 0], fov: 42 },
  // the loop beside runway 09C: rolling back along the runway, waiting on the loop while somebody lands, and turning round after a long landing
  'loop-back': { dir: 1, seed: 7, limit: 9000, find: "p.way === 'E2-off' && p.phase === 'taxi-out' && p.x < -560 && Math.abs(p.z - 431) < 2", cam: [-120, 34, 70], look: [70, 0, -10], fov: 44 },
  'loop-wait': { dir: 1, seed: 7, limit: 12000, find: "p.way === 'E2-off' && p.v < 0.05 && p.x < -1200 && sim.planes.some((q) => q.way === 'E2' && q.phase === 'approach' && q.eta < 4)", cam: [-70, 20, 46], look: [70, 6, 0], fov: 52 },
  'loop-left': { dir: -1, seed: 7, limit: 12000, find: "p.way === 'W2-loop' && p.z < 200 && p.x < -1000 && p.x > -1120", cam: [90, 60, -130], look: [-10, 0, 40], fov: 52 },
  // the ground crews at work, at a gate and at a cargo stand
  'gate-work': { dir: 1, seed: 4, limit: 6000, find: "p.phase === 'parked' && p.spec.id === 'a321' && p.phaseTime > 52 && p.stand.kind === 'passenger' && p.turnaround - p.phaseTime > 5", cam: [66, 24, 74], look: [-2, 3, 8], fov: 44 },
  'gate-wide': { dir: 1, seed: 4, limit: 9000, find: "p.phase === 'parked' && p.spec.id === 'b763' && p.phaseTime > 58 && p.turnaround - p.phaseTime > 5", cam: [70, 28, 82], look: [-2, 3, 10], fov: 46 },
  // Cathay Pacific's 777: landing on the rear wheels of its six-wheel legs, at the gate, and in a tight corner
  'cathay-land': { dir: 1, seed: 21, limit: 9000, ...GUEST, find: "p.phase === 'flare' && p.livery === 'cathay' && p.y < 2.2", cam: [70, 3.4, -78], look: [-2, 7, 0], fov: 46 },
  'cathay-wheels': { dir: 1, seed: 21, limit: 9000, ...GUEST, find: "p.phase === 'flare' && p.livery === 'cathay' && p.y < 1", cam: [6, 2.2, -34], look: [-1, 3, -7], fov: 34 },
  'cathay-off': { dir: 1, seed: 21, limit: 12000, ...GUEST, find: "p.phase === 'climb' && p.livery === 'cathay'", wait: 1.8, cam: [112, -5, 92], look: [2, 7, 0], fov: 40 },
  'cathay-gate': { dir: 1, seed: 21, limit: 9000, ...GUEST, find: "p.phase === 'parked' && p.livery === 'cathay' && p.phaseTime > 62 && p.turnaround - p.phaseTime > 5", cam: [88, 30, 92], look: [2, 4, 8], fov: 50 },
  'cathay-front': { dir: 1, seed: 21, limit: 9000, ...GUEST, find: "p.phase === 'parked' && p.livery === 'cathay' && p.phaseTime > 62 && p.turnaround - p.phaseTime > 5", cam: [-56, 24, -84], look: [24, 5, -4], fov: 46 },
  'cathay-corner': { dir: 1, seed: 21, limit: 9000, ...GUEST, find: "p.phase === 'taxi-in' && p.livery === 'cathay' && Math.abs(p.x - 836) < 12 && p.z < -262 && p.z > -300", cam: [70, 60, 60], look: [0, 0, 0], fov: 46 },
  'cathay-push': { dir: 1, seed: 21, limit: 12000, ...GUEST, find: "p.phase === 'pushback' && p.livery === 'cathay' && Math.abs(p.heading + Math.PI / 2) > 0.7", cam: [118, 12, 78], look: [4, 7, 0], fov: 38 },
  'gate-american': { dir: 1, seed: 4, limit: 30000, find: "p.phase === 'parked' && p.spec.id === 'b788' && p.phaseTime > 58 && p.turnaround - p.phaseTime > 5", cam: [78, 26, 78], look: [0, 4, 8], fov: 46 },
  'gate-front': { dir: 1, seed: 4, limit: 9000, find: "p.phase === 'parked' && p.livery === 'united' && p.stand.kind === 'passenger' && p.stand.id !== '5' && p.phaseTime > 56 && p.turnaround - p.phaseTime > 5", cam: [-50, 11, 66], look: [14, 6, 2], fov: 46 },
  'cargo-front': { dir: 1, seed: 4, limit: 9000, find: "p.phase === 'parked' && p.stand.kind === 'cargo' && p.phaseTime > 64 && p.turnaround - p.phaseTime > 5", cam: [-30, 12, -74], look: [22, 6, 0], fov: 48 },
  'bridge-in': { dir: 1, seed: 4, limit: 6000, find: "p.phase === 'parked' && p.stand.kind === 'passenger' && p.phaseTime > 14", cam: [52, 13, -44], look: [18, 5, -8], fov: 42 },
  'bridge-door': { dir: 1, seed: 4, limit: 6000, find: "p.phase === 'parked' && p.spec.id === 'a321' && p.stand.kind === 'passenger' && p.phaseTime > 40", cam: [4, 4.4, -26], look: [23, 5.2, -5], fov: 44 },
  'cargo-work': { dir: 1, seed: 4, limit: 9000, find: "p.phase === 'parked' && p.stand.kind === 'cargo' && p.phaseTime > 62 && p.turnaround - p.phaseTime > 5", cam: [62, 20, -72], look: [14, 4, -6], fov: 44 },
  'cargo-right': { dir: 1, seed: 4, limit: 9000, find: "p.phase === 'parked' && p.stand.kind === 'cargo' && p.phaseTime > 62 && p.turnaround - p.phaseTime > 5", cam: [50, 14, 70], look: [4, 4, 8], fov: 44 },
  // a pilot's eyes near runway 3: [degrees above the lights, distance]. The colours come from the lamps themselves
  'papi-low': { dir: -1, seed: 5, papi: [2.1, 1500] }, 'papi-right': { dir: -1, seed: 5, papi: [3, 1500] }, 'papi-high': { dir: -1, seed: 5, papi: [4.1, 1500] },
  'papi-day-far': { dir: -1, seed: 5, papi: [3, 6000], fov: 3 }, 'papi-dusk': { dir: -1, seed: 5, papi: [3, 1500], light: 'dusk' }, 'papi-sunset': { dir: -1, seed: 5, papi: [3.4, 1500], light: 'sunset' },
  // one row seen from the ground in front of it, from the side, and one unit close up
  'papi-row': { dir: -1, seed: 5, spot: [[660, 4.1, 1003], [586, 0.6, 1003], 28] }, 'papi-side': { dir: -1, seed: 5, spot: [[600, 2.5, 1040], [586, 0.4, 1002], 40] },
  'papi-unit': { dir: -1, seed: 5, spot: [[592.5, 1.25, 990.1], [586, 0.5, 989.5], 20] },
};
// model studies on the apron: type.livery.view, for example b763.united.side; add a pose from POSES as a fourth word
const VIEWS = {
  // side-on through a long lens, from the left and from the right, for comparing with photographs
  left: { cam: [5, 7, -330], look: [5, 7.4, 0], fov: 7.6 }, right: { cam: [5, 7, 205], look: [5, 7.4, 0], fov: 12.2 },
  // the same for the 777, which is longer
  'long-left': { cam: [0, 9, -330], look: [0, 10.5, 0], fov: 9.6 }, 'long-right': { cam: [0, 9, 330], look: [0, 10.5, 0], fov: 9.6 }, 'long-tail': { end: true, cam: [-46, 10, -46], look: [9, 12.5, 0], fov: 30 }, 'long-quarter': { cam: [98, 7, -74], look: [2, 8, 0], fov: 32 }, 'long-nose': { cam: [84, 8, -36], look: [38, 7.5, 0], fov: 26 },
  'long-apu': { end: true, cam: [-6, 9, -10], look: [0.9, 8.6, 0], fov: 22 }, 'long-apu-right': { end: true, cam: [-6, 9, 10], look: [0.9, 8.6, 0], fov: 22 }, 'long-name': { cam: [30, 9.5, -40], look: [30, 8.2, 0], fov: 30 }, 'long-fin': { end: true, cam: [6, 14, -60], look: [6, 14.5, 0], fov: 17 },
  side: { cam: [6, 7, -112], look: [2, 7, 0], fov: 32 }, quarter: { cam: [76, 6, -62], look: [4, 6.5, 0], fov: 32 }, nose: { cam: [58, 6.5, -24], look: [25, 6, 0], fov: 26 },
  wing: { cam: [-34, 13, -44], look: [0, 5, -14], fov: 34 }, gear: { cam: [16, 1.7, -24], look: [0, 3, -4], fov: 26 }, tail: { cam: [-74, 9, -44], look: [-22, 10, 0], fov: 30 },
  // the outlet of the small engine in the tail; distances count from the end of the body
  apu: { end: true, cam: [-7.5, 1.7, -3.2], look: [0.6, 5.6, 0], fov: 30 }, 'apu-side': { end: true, cam: [1.5, 5.4, -15], look: [1.5, 5.4, 0], fov: 30 }, 'apu-back': { end: true, cam: [-11, 6.5, -5], look: [2, 5.6, 0], fov: 36 },
  tip: { cam: [2.5, 4.4, -31], look: [-6.2, 5.3, -21], fov: 26 }, chevrons: { cam: [-9, 3.6, -16], look: [3.5, 2.4, -6], fov: 32 },
  under: { cam: [4, 1.6, -21], look: [3, 4.6, -9], fov: 34 }, front: { cam: [40, 5, -17], look: [0, 4.6, -11], fov: 24 }, card: { cam: [66, 5, -60], look: [4, 6.2, 0], fov: 32 }, engine: { cam: [26, 3.4, -28], look: [6, 3.6, -9], fov: 26 }, top: { cam: [4, 95, -34], look: [0, 0, 0], fov: 42 }, below: { cam: [40, -26, -30], look: [0, 4, 0], fov: 42 }, behind: { cam: [-46, 6, -26], look: [0, 5, -8], fov: 34 },
};
const AIR = { squat: 0, noseUp: 1, lift: 1, fan: 0.8, lights: 1 };
const POSES = {
  land: { flaps: 1, spoilers: 1, reverse: 1, landing: 1, fan: 0.7, lift: 0.2, lights: 1 }, flaps: { flaps: 1, lights: 1 }, half: { ...AIR, gear: 0.5, flaps: 0.4 }, up: { ...AIR, gear: 0 }, final: { ...AIR, gear: 1, flaps: 1, landing: 1 },
};
const args = process.argv.slice(2);
const opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const jobs = args.filter((a) => !a.startsWith('--'));
if (!jobs.length) jobs.push(...Object.keys(MOMENTS));
const still = (name) => { const [type, livery, view, pose, level] = name.split('.'); return VIEWS[view] && { type, livery, level, pose: POSES[pose] ?? {}, high: pose && 'lift' in POSES[pose] && POSES[pose].lift === 1 ? 40 : 0, ...VIEWS[view] }; };
const free = (name) => { const [, at] = name.split('@'), p = at?.split('/'); return p?.length > 2 && { dir: 1, seed: 4, spot: [p[0].split(',').map(Number), p[1].split(',').map(Number), Number(p[2])], light: p[3] || undefined, radius: Number(p[4] ?? 90), before: Number(p[5] ?? 240) }; };
const JPG = args.includes('--jpg');
// --light=sunset draws every moment in that light
const LIGHT = opt('light');
const [W, H] = opt('size', '1600x900').split('x').map(Number);
const root = path.resolve(import.meta.dirname, '..'), out = path.resolve(root, opt('out', 'shots'));
await mkdir(out, { recursive: true });
const server = await createServer({ root, server: { port: 0, open: false }, logLevel: 'error' });
await server.listen();
const browser = await launchEdge();
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text().slice(0, 1500)); });
page.on('pageerror', (e) => problems.push(e.message));
try {
  await page.goto(`${server.resolvedUrls.local[0]}?capture&planes=8`);
  const failed = new Promise((_, no) => page.once('pageerror', no));
  await Promise.race([failed, page.waitForFunction('window.demo || document.querySelector("#status")?.textContent.startsWith("Could not")', null, { timeout: 45000 })]);
  failed.catch(() => {});
  console.log(`loaded in ${await page.evaluate(() => Math.round(window.demo.loadMs))} ms`);
  for (const j of jobs) {
    // papi@3.1 is the pilot's view 1500 m before the lights, at 3.1 degrees
    const [name, quality = 'live', samples = '32'] = j.split(':'), m0 = MOMENTS[name] ?? still(name) ?? free(name) ?? (name.startsWith('papi@') ? { dir: -1, seed: 5, papi: [Number(name.split('@')[1]), 1500] } : null);
    const m = m0 && { ...m0, all: LIGHT };
    if (!m) { console.log(`${name}: no such picture`); continue; }
    const r = await page.evaluate(async ({ m, quality, samples, W, H, jpg }) => {
      const d = window.demo, { THREE, camera } = d;
      d.resize(W, H);
      if (m.type) {
        const s = d.stills ??= d.traffic({ seed: 1, dir: 1, maxPlanes: 0 });
        await d.time('day');
        const w = d.world;
        w.parkSpares(); w.setModel(0, m.type, m.livery);
        w.place(0, 250, -411, Math.PI, m.high, m.high ? 0.06 : 0, 0, { gear: 1, flaps: 0, spoilers: 0, fan: 0.2, steer: 0, lights: 1, landing: 0.2, elevator: 0, aileron: 0, rudder: 0, reverse: 0, squat: 0.6, noseUp: 0, lift: 0, strobe: 0, ...m.pose });
        const def = w.planes[0].craft.def, back = m.end ? (def.body.length - def.main) * 1.25 : 0, at = ([f, up, r]) => new THREE.Vector3(250 - f + back, Math.max(1.2, m.high + up), -411 - r);
        camera.up.set(0, 1, 0); camera.fov = m.fov; camera.near = 0.6; camera.position.copy(at(m.cam)); camera.lookAt(at(m.look)); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        if (m.level) { const c = w.planes[0].craft; const keep = w.stage.chooseDetail; w.stage.chooseDetail = () => c.setDetail(Number(m.level)); d.restore = () => { w.stage.chooseDetail = keep; }; }
        const f = w.stage.focus; f.center.set(250, m.high * 0.5, -411); f.radius = m.high ? 80 : 62; f.height = 34 + m.high;
        await d.render({ quality: 'live' });
        const res = await d.render({ quality, samples: Number(samples) }, 0.02, camera.position.distanceTo(at(m.look)));
        d.restore?.();
        return { ...res, text: d.world.planes[0].craft.triangles.map(Math.round).join('/') + ' triangles by level', png: document.querySelector('#view').toDataURL(jpg ? 'image/jpeg' : 'image/png', 0.88).split(',')[1] };
      }
      if (m.family) {
        const s = d.stills ??= d.traffic({ seed: 1, dir: 1, maxPlanes: 0 }), w = d.world;
        await d.time('day');
        w.parkSpares(); for (let i = 1; i < 8; i++) w.hide(i);
        m.family.forEach(([type, livery, x, z, h], i) => { w.setModel(i, type, livery); w.place(i, x, z, h, 0, 0, 0, { gear: 1, flaps: 0, spoilers: 0, fan: 0.1, steer: 0, lights: 1, landing: 0.15, elevator: 0, aileron: 0, rudder: 0, reverse: 0, squat: 0.6, noseUp: 0, lift: 0, strobe: 0 }); });
        camera.up.set(0, 1, 0); camera.fov = m.fov; camera.near = 0.6; camera.position.set(...m.from); camera.lookAt(...m.to); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        const f = w.stage.focus; f.center.set(...m.to); f.center.y = 0; f.radius = 175; f.height = 34;
        await d.render({ quality: 'live' });
        const res = await d.render({ quality, samples: Number(samples) }, 0.01, camera.position.distanceTo(new THREE.Vector3(...m.to)));
        return { ...res, text: 'all types', png: document.querySelector('#view').toDataURL(jpg ? 'image/jpeg' : 'image/png', 0.88).split(',')[1] };
      }
      const { view, sim, cameras } = d.traffic({ seed: m.seed, dir: m.dir, maxPlanes: 8 });
      await d.time(m.light ?? m.all ?? 'day');
      const focus = d.world.stage.focus;
      let text = '', aim = 100;
      if (m.papi) {
        view.skip(240);
        const [deg, dist] = m.papi, lights = { x: 586, z: 943 };
        camera.fov = m.fov ?? 4.8; camera.near = 1; camera.up.set(0, 1, 0);
        camera.position.set(lights.x + dist, 0.6 + dist * Math.tan((deg * Math.PI) / 180), lights.z);
        camera.lookAt(lights.x - 60, 0, lights.z);
        focus.center.set(lights.x, 0, lights.z); focus.radius = 200; focus.height = 40; aim = dist;
      } else if (m.spot) {
        view.skip(m.before ?? 240);
        const [from, to, fov] = m.spot;
        camera.fov = fov; camera.near = from[1] > 150 ? 20 : 0.2; camera.up.set(0, 1, 0); camera.position.set(...from); camera.lookAt(...to);
        focus.center.set(...to); focus.radius = m.radius ?? 90; focus.height = 30; aim = camera.position.distanceTo(new THREE.Vector3(...to));
      } else {
        if (m.hangar) sim.requestHangar(); if (m.guest) sim.requestWide();
        const test = new Function('p', 'sim', `return ${m.find}`);
        let p;
        if (!view.skip(m.limit ?? 4000, () => !!(p = sim.planes.find((q) => test(q, sim))))) return { text: 'moment never came' };
        if (m.wait) view.skip(m.wait);
        d.world.update(0.4);
        const w = view.where(p), c = Math.cos(w.heading), s = Math.sin(w.heading);
        const at = ([f, up, r]) => new THREE.Vector3(w.x + c * f - s * r, Math.max(1.4, w.y + up), w.z + s * f + c * r);
        if (m.pilot) { camera.fov = 40; camera.near = 1; view.setVisible(p, false); cameras.aimFromCockpit(p); aim = 1500; } else {
          camera.up.set(0, 1, 0); camera.fov = m.fov; camera.near = 0.6; camera.position.copy(at(m.cam)); camera.lookAt(at(m.look));
          focus.center.set(w.x, Math.min(w.y * 0.4, 30), w.z); focus.radius = 66 + Math.min(w.y, 60); focus.height = 34 + Math.min(w.y, 60);
          aim = camera.position.distanceTo(at([0, 5, 0]));
        }
        text = `${p.flight} ${p.way} ${p.phase} ${Math.round(p.v * 1.944)} kt, ${p.y.toFixed(1)} m high, pitch ${((p.pitch * 180) / Math.PI).toFixed(1)}, at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`;
      }
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      await d.render({ quality: 'live' });
      const res = await d.render({ quality, samples: Number(samples) }, m.papi || m.pilot ? 0 : m.spot ? 0.006 : 0.03, aim);
      return { ...res, text, png: document.querySelector('#view').toDataURL(jpg ? 'image/jpeg' : 'image/png', 0.88).split(',')[1] };
    }, { m, quality, samples, W, H, jpg: JPG });
    if (r.png) await writeFile(path.join(out, `${name.startsWith('papi@') ? name : name.split('@')[0]}-${quality}.${JPG ? 'jpg' : 'png'}`), Buffer.from(r.png, 'base64'));
    console.log(`${name}: ${r.text}${r.png ? `; ${Math.round(r.ms)} ms, ${r.calls} draws, ${Math.round(r.triangles / 1000)}k triangles, ${r.light}` : ''}`);
  }
} catch (e) { console.log('stopped:', e.message.slice(0, 800)); } finally {
  if (problems.length) console.log(`PAGE MESSAGES (${problems.length}):\n${[...new Set(problems)].slice(0, 5).join('\n---\n')}`);
  await browser.close();
  await server.close();
}

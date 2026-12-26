import * as THREE from 'three';
import { HOLDS, RUNWAYS, TAXI_WIDTH } from '../sim/layout';
import { MASTS, MAST_HEIGHT, MAST_Z } from './flood';
import { Shape, bar, box, partsMaterial } from './parts';
import type { Signs } from './signs';

/** Things that stand on the airfield: guidance signs, light masts, windsocks, landing aids, radar and fence. */
const PAINT = { rough: 0.45, metal: 0.1 }, METAL = { rough: 0.42, metal: 0.6 }, MATT = { rough: 0.85 };
const ORANGE = '#e2561b', WHITE = '#eceeec', STEEL = '#a9aeb2', DARK = '#26292d';

/** Letters of the taxiways, by the line a hold point lies on. */
const LETTERS: Record<string, string> = { 'A-loop': 'A1', 'A1-r': 'A2', 'A2-r': 'A3', 'M-1': 'M', 'M-2': 'M', 'M-3l': 'M', N: 'N', 'P-top': 'P', 'P-bottom': 'P', 'R-1t': 'R', 'R-1b': 'R', 'R-2t': 'R', 'R-2b': 'R', R: 'R', C: 'C', L: 'L', 'B-e2f': 'B' };
const plain = (n: string) => n;

export interface Airfield { group: THREE.Group; /** Seconds since the last picture, and the way traffic moves: 1 = left to right. */ update(dt: number, dir: number): void }

export function airfield(s: Shape, signs: Signs): Airfield {
  // --- hold signs: white on red for the runway, yellow on black for the taxiway one is on
  for (const h of HOLDS) {
    const r = [...RUNWAYS].sort((a, b) => Math.abs(a.z - h.z) - Math.abs(b.z - h.z))[0]!, away = Math.sign(h.z - r.z), z = h.z + away * 2.5, face = (away * Math.PI) / 2;
    const text = `${plain(r.nameL)}-${plain(r.nameR)}`, letter = LETTERS[h.line] ?? 'A';
    for (const e of [-1, 1]) {
      const x = h.x + e * ((h.half ?? TAXI_WIDTH / 2) + 7), w = 4.6, l = 1.5;
      // whoever comes towards the runway reads the letter on the outer side
      const lx = x + e * (w / 2 + l / 2 + 0.06);
      s.add(box(x, 1.12, z - away * 0.17, w, 1.25, 0.3, 0.04), DARK, PAINT); s.add(box(lx, 1.12, z - away * 0.17, l, 1.25, 0.3, 0.04), DARK, PAINT);
      signs.text(text, { back: '#b3121b', ink: '#ffffff', size: 0.62, lit: 1.2, weight: 800, font: 'Arial, sans-serif' }, [x, 1.12, z], w - 0.1, 1.15, face, 64);
      signs.text(letter, { back: '#0f0f10', ink: '#ffcc12', size: 0.62, lit: 1.2, weight: 800, font: 'Arial, sans-serif', border: '#ffcc12' }, [lx, 1.12, z], l - 0.1, 1.15, face, 64);
      for (const k of [-1.7, 0, 1.7]) s.add(bar([x + k, 0, z - away * 0.17], [x + k, 0.52, z - away * 0.17], 0.05, 6), ORANGE, PAINT);
      s.add(box(x, 0.05, z - away * 0.17, w + 3.4, 0.1, 1.5, 0.03), '#b9b6ac', MATT);
    }
  }

  // --- light masts between the stands, on the building side of the service road
  for (const x of MASTS) {
    const z = MAST_Z, h = MAST_HEIGHT;
    s.add(bar([x, 0, z], [x, h, z], 0.42, 12, 0.2), '#c3c8ca', METAL); s.add(new THREE.CylinderGeometry(0.8, 0.9, 1.0, 14).translate(x, 0.5, z), '#dba51d', PAINT);
    s.add(new THREE.TorusGeometry(1.5, 0.07, 6, 20).rotateX(Math.PI / 2).translate(x, h - 0.6, z), STEEL, METAL); s.add(box(x, h - 0.2, z, 5.2, 0.25, 0.3), STEEL, METAL);
    for (let i = 0; i < 8; i++) { const px = x - 2.3 + (i % 4) * 1.53, y = h - 0.55 + Math.floor(i / 4) * 0.75; s.add(new THREE.BoxGeometry(1.15, 0.5, 0.5).rotateX(-0.55).translate(px, y, z + 0.45), DARK, PAINT); s.add(new THREE.BoxGeometry(1.0, 0.04, 0.42).rotateX(-0.55 - 0.0).translate(px, y - 0.24, z + 0.6), '#fff1d6', { rough: 0.3, glow: 5 }); }
  }

  // --- landing aids: a row of aerials beyond each runway end, and the mast beside the touchdown zone
  for (const r of RUNWAYS) for (const [end, d] of [[r.x0, -1], [r.x1, 1]] as const) {
    const x = end + d * 432;
    if (Math.abs(x) > 1770) continue;
    for (let k = -7; k <= 7; k++) { s.add(bar([x, 0, r.z + k * 1.9], [x, 2.5, r.z + k * 1.9], 0.05, 5), ORANGE, PAINT); s.add(box(x, 2.45, r.z + k * 1.9, 2.4, 0.08, 0.08, 0), WHITE, PAINT); s.add(box(x - 0.5, 2.45, r.z + k * 1.9, 0.05, 0.05, 1.3, 0), ORANGE, PAINT); }
    s.add(box(x, 1.5, r.z + 24, 4, 3, 5, 0.06), WHITE, PAINT); s.add(box(x, 3.1, r.z + 24, 4.4, 0.25, 5.4, 0.05), ORANGE, PAINT);
  }
  for (const [x, z] of [[-395, 128], [860, 122], [-585, 560], [640, 557], [-600, 1080], [640, 818]] as const) {
    for (let k = 0; k < 7; k++) s.add(box(x, 1 + k * 2, z, 0.55, 2, 0.55, 0.03), k % 2 ? WHITE : ORANGE, PAINT);
    for (const y of [5, 9, 13]) s.add(box(x, y, z, 0.35, 0.7, 2.2, 0.04), WHITE, PAINT);
    s.add(box(x + 5, 1.4, z + 2, 3.4, 2.8, 2.6, 0.06), WHITE, PAINT); s.add(box(x, 14.2, z, 0.3, 0.4, 0.3, 0.05), '#ff2414', { rough: 0.3, glow: 3 });
  }

  // --- radar tower near the hangars
  const [rx, rz] = [-1010, -820];
  for (const [a, b] of [[-3, -3], [3, -3], [3, 3], [-3, 3]] as const) s.add(bar([rx + a * 1.35, 0, rz + b * 1.35], [rx + a, 21, rz + b], 0.22, 7), '#b9bec0', METAL);
  for (let k = 0; k < 5; k++) for (const [a, b, c, d] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]] as const) { const w0 = 4 - k * 0.2, w1 = 4 - (k + 1) * 0.2; s.add(bar([rx + a * w0, k * 4.2, rz + b * w0], [rx + c * w1, (k + 1) * 4.2, rz + d * w1], 0.08, 5), '#b9bec0', METAL); s.add(bar([rx + a * w1, (k + 1) * 4.2, rz + b * w1], [rx + c * w1, (k + 1) * 4.2, rz + d * w1], 0.09, 5), '#b9bec0', METAL); }
  s.add(box(rx, 21.2, rz, 8, 0.4, 8), STEEL, METAL); s.add(box(rx, 22.4, rz, 2.6, 2.2, 2.6), WHITE, PAINT); s.add(box(rx + 9, 1.6, rz, 7, 3.2, 5, 0.06), WHITE, PAINT);
  const group = new THREE.Group(), mat = partsMaterial(), dish = new Shape();
  dish.add(bar([0, 0, 0], [0, 1.6, 0], 0.3, 10), DARK, METAL);
  for (let k = -9; k <= 9; k++) { const z = k * 0.42, bow = 0.018 * z * z; dish.add(bar([bow - 0.6, 1.0, z], [bow, 3.6, z], 0.03, 4), ORANGE, PAINT); }
  for (let j = 0; j <= 7; j++) for (let k = -9; k < 9; k++) { const t = j / 7, at = (q: number): [number, number, number] => { const z = q * 0.42; return [0.018 * z * z - 0.6 * (1 - t) - 0.5 * t * (1 - t), 1.0 + 2.6 * t, z]; }; dish.add(bar(at(k), at(k + 1), 0.025, 4), ORANGE, PAINT); }
  dish.add(bar([0, 1.4, 0], [2.4, 2.0, 0], 0.06, 5), DARK, METAL); dish.add(box(2.4, 2.1, 0, 0.4, 0.5, 0.8), DARK, PAINT); dish.add(box(0, 4.0, 0, 0.3, 0.5, 6.4), WHITE, PAINT);
  const radar = new THREE.Mesh(dish.build(), mat); radar.position.set(rx, 23.4, rz); radar.castShadow = true; group.add(radar);

  // --- windsocks: orange and white, on tilting masts; they show where the wind blows to
  const sock = new Shape(), rings = 5;
  for (let i = 0; i < rings; i++) { const x0 = 0.25 + i * 0.95, r0 = 0.62 - i * 0.075, r1 = 0.62 - (i + 1) * 0.075; sock.add(new THREE.CylinderGeometry(r1, r0, 0.95, 16, 1, true).rotateZ(-Math.PI / 2).translate(x0 + 0.475, 0, 0), i % 2 ? WHITE : ORANGE, { rough: 0.7, glow: 0.15 }); sock.add(new THREE.CylinderGeometry(r1 * 0.985, r0 * 0.985, 0.95, 16, 1, true).rotateZ(-Math.PI / 2).scale(1, 1, 1).translate(x0 + 0.475, 0, 0), i % 2 ? '#d5d6d3' : '#b8420f', { rough: 0.8 }); }
  sock.add(new THREE.TorusGeometry(0.62, 0.04, 6, 20).rotateY(Math.PI / 2).translate(0.25, 0, 0), DARK, METAL); sock.add(bar([0, 0, 0], [0.25, 0, 0], 0.05, 6), DARK, METAL);
  const sockMat = partsMaterial(undefined, 'parts', { side: THREE.DoubleSide }), geo = sock.build(), socks: THREE.Mesh[] = [];
  for (const [x, z] of [[-640, 104], [935, 104], [-610, 335], [845, 332], [-560, 848], [560, 1046]] as const) {
    s.add(bar([x, 0, z], [x, 7.4, z], 0.12, 10, 0.07), WHITE, PAINT); s.add(new THREE.CylinderGeometry(5.2, 5.2, 0.05, 40).translate(x, 0.03, z), '#d9d9d3', MATT); s.add(new THREE.CylinderGeometry(4.3, 4.3, 0.06, 40).translate(x, 0.035, z), '#7f8f4a', MATT);
    const m = new THREE.Mesh(geo, sockMat); m.position.set(x, 7.3, z); m.scale.setScalar(1.25); m.castShadow = true; group.add(m); socks.push(m);
  }

  let clock = 0, turned = NaN;
  return {
    group,
    update(dt, dir) {
      clock += dt; radar.rotation.y = -clock * 1.35;
      // aircraft land and take off against the wind, so it blows towards the oncoming ones
      const want = dir > 0 ? Math.PI : 0;
      turned = Number.isNaN(turned) ? want : turned + Math.max(-0.12 * dt, Math.min(0.12 * dt, want - turned));
      socks.forEach((m, i) => { const w = Math.sin(clock * 0.9 + i * 1.7) * 0.10 + Math.sin(clock * 2.3 + i) * 0.05; m.rotation.set(0, turned + w, -0.16 + 0.05 * Math.sin(clock * 1.7 + i * 2.1)); });
    },
  };
}

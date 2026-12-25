import * as THREE from 'three';
import { merge, range, rod, surface, type V3 } from '../aircraft/shape';
import { STANDS, type Building } from '../sim/layout';
import { ROTUNDA } from './crews';
import { cladding, roomGlass } from './facades';
import { Shape, bar, box, prism } from './parts';
import type { Signs } from './signs';

const smooth01 = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
export function mesh(g: THREE.BufferGeometry, m: THREE.Material, cast = true): THREE.Mesh { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; return o; }

const WHITE = '#e9e9e6', STONE = '#cfcac0', DARK = '#26292d', STEEL = '#a9aeb2', GREY = '#8c9195', GLASS = '#101a20', WARM = '#ffdda8';
const PAINT = { rough: 0.45, metal: 0.1 }, METAL = { rough: 0.42, metal: 0.6 }, MATT = { rough: 0.85 }, PANE = { rough: 0.05 };
const SOUTH = Math.PI / 2;

/** The passenger terminal: a long glazed hall under a wave roof, with a walkway to every jet bridge and the road side behind. */
export function terminal(b: Building, s: Shape, signs: Signs): THREE.Group {
  const g = new THREE.Group(), hw = b.w / 2, hd = b.d / 2, front = b.z + hd, X = (x: number) => b.x + x;
  const glass = roomGlass([9, 5.8, 16], '#0e1417');
  g.position.set(b.x, 0, b.z);
  // two glazed floors
  const glazing = merge([new THREE.PlaneGeometry(b.w - 2, 11.6).translate(0, 5.8, hd - 0.5), new THREE.PlaneGeometry(b.d - 6, 11.6).rotateY(Math.PI / 2).translate(hw - 1, 5.8, -2), new THREE.PlaneGeometry(b.d - 6, 11.6).rotateY(-Math.PI / 2).translate(-hw + 1, 5.8, -2), new THREE.PlaneGeometry(b.w - 2, 11.6).rotateY(Math.PI).translate(0, 5.8, -hd + 0.6)]);
  const gm = mesh(glazing, glass, false); gm.position.y = 6.2; g.add(gm);
  g.add(mesh(new THREE.BoxGeometry(b.w, 6, b.d - 6).translate(0, 3, -1), cladding(STONE, 6, 0.06, 0.75, 0, 3)));
  s.add(box(b.x, 6.1, b.z, b.w + 1, 0.5, b.d, 0.08), WHITE, PAINT); s.add(box(b.x, 12, b.z, b.w - 4, 11, b.d - 4, 0), '#d9d5cc', MATT);

  // long wave roof with standing seams
  const roofY = (x: number, z: number) => 21.4 + 2.6 * Math.cos((x / b.w) * Math.PI * 2 * 5.45) * smooth01((z + hd) / b.d) - 0.0011 * (z - 14) ** 2;
  const xs = range(-hw - 7, hw + 7, 170), zs = range(-hd - 4, hd + 13, 16), uv = (x: number, z: number): [number, number] => [x / 6, z / 6];
  const under = cladding('#cdb893', 1.2, 0.16, 0.6, 0, 12), top = cladding('#dfe1e0', 0.75, 0.07, 0.36, 0.4, 17);
  g.add(mesh(surface(xs, zs, (x, z): V3 => [x, roofY(x, z), z], uv, true), top), mesh(surface(xs, zs, (x, z): V3 => [x, roofY(x, z) - 0.9 - 0.7 * smooth01((hd + 13 - z) / 10), z], uv), under));
  const edge = cladding('#eceeec', 50, 0, 0.4, 0.2, 50);
  g.add(mesh(surface(xs, [0, 1], (x, k): V3 => [x, roofY(x, hd + 13) - k * 0.9, hd + 13], uv), edge));
  for (const e of [-1, 1]) g.add(mesh(surface(zs, [0, 1], (z, k): V3 => [e * (hw + 7), roofY(e * (hw + 7), z) - k * (0.9 + 0.7 * smooth01((hd + 13 - z) / 10)), z], uv, e > 0), edge));
  g.add(mesh(surface(xs, [0, 1], (x, k): V3 => [x, roofY(x, -hd - 4) - k * 1.6, -hd - 4], uv, true), edge));
  const onRoof = (x: number, z: number) => roofY(x, z);

  // front: slanted columns, fins between the panes, sun shades
  for (let x = -hw + 8; x <= hw - 8; x += 23) { s.add(rod([X(x), 0, front + 1.5], [X(x), onRoof(x, hd + 5.5) - 1.4, front + 5.5], 0.42, 0.34, 10), WHITE, PAINT); s.add(new THREE.CylinderGeometry(0.75, 0.85, 0.5, 12).translate(X(x), 0.25, front + 1.5), GREY, MATT); }
  for (let x = -hw + 3; x < hw - 1; x += 3) s.add(box(X(x), 12, front - 0.28, 0.09, 11.3, 0.4, 0), '#dcdedd', PAINT);
  for (const y of [9.0, 10.6, 14.8, 16.4]) s.add(box(b.x, y, front + 0.12, b.w - 3, 0.07, 0.75, 0), '#e4e6e5', PAINT);
  // ground floor, facing the apron: doors, baggage halls, louvres and pipes in turn
  let n = 0;
  for (let x = -hw + 11.5; x < hw - 10; x += 11.5) {
    const c = X(x), z = front - 3.9;
    switch (n++ % 6) {
      case 0: case 3: // open baggage hall: deep, lit from inside
        s.add(box(c, 2.4, z + 0.02, 8.2, 4.8, 0.12, 0), '#17150f', { rough: 0.9 }); s.add(box(c, 4.4, z + 0.12, 7.6, 0.18, 0.05, 0), WARM, { rough: 0.4, glow: 1.3 });
        s.add(box(c - 1.2, 1.05, z + 0.12, 5.4, 0.5, 0.05, 0), '#4c4a42', MATT); for (const k of [-3.4, -2.1, -0.7, 0.9]) s.add(box(c + k, 1.5, z + 0.13, 0.8, 0.45, 0.05, 0), ['#38465a', '#5a2a2c', '#3e3a35', '#2c4a40'][(n + Math.round(k * 3)) & 3]!, MATT);
        s.add(box(c, 4.95, z + 0.4, 9.2, 0.25, 1.1), WHITE, PAINT); for (const e of [-4.4, 4.4]) { s.add(box(c + e, 2.4, z + 0.25, 0.35, 4.8, 0.6), '#d6d8d7', PAINT); s.add(box(c + e, 0.6, z + 1.2, 0.26, 1.2, 0.26), '#e0a81c', PAINT); }
        break;
      case 1: // roller door
        s.add(box(c, 2.2, z + 0.06, 5, 4.4, 0.14, 0), '#aab0b3', METAL); for (let y = 0.3; y < 4.3; y += 0.42) s.add(box(c, y, z + 0.15, 4.9, 0.05, 0.04, 0), '#8e9498', METAL); s.add(box(c, 4.6, z + 0.2, 5.6, 0.5, 0.5), DARK, MATT); break;
      case 2: // staff doors and a strip of windows
        s.add(box(c - 2.4, 1.15, z + 0.06, 1.8, 2.3, 0.1, 0), '#3a5a78', PAINT); s.add(box(c - 2.4, 2.75, z + 0.5, 2.6, 0.12, 1.2), WHITE, PAINT); s.add(box(c + 1.8, 2.4, z + 0.05, 4.4, 1.3, 0.1, 0), GLASS, { rough: 0.05, glow: 0.0 }); s.add(box(c - 2.4, 2.45, z + 0.35, 0.5, 0.14, 0.2), WARM, { rough: 0.4, glow: 2 }); break;
      case 4: // louvres of the plant room
        for (let y = 0.7; y < 4.4; y += 0.22) s.add(box(c, y, z + 0.1, 5.2, 0.1, 0.2, 0), '#989da0', METAL); s.add(box(c, 2.5, z + 0.04, 5.4, 4.0, 0.08, 0), DARK, MATT); break;
      default: s.add(box(c, 1.1, z + 1.0, 2.2, 2.2, 1.6), '#c3c7c8', PAINT); s.add(bar([c + 2.4, 0, z + 0.4], [c + 2.4, 6, z + 0.4], 0.12), STEEL, METAL); s.add(bar([c + 2.9, 0, z + 0.4], [c + 2.9, 6, z + 0.4], 0.08), '#c23a2a', PAINT); break;
    }
  }
  // roof: skylights, air handling units with fans and ducts, and a safety rail
  for (let i = 0; i < 32; i++) {
    const x = -hw + 14 + i * 23.4;
    for (let k = 0; k < 6; k++) {
      const z = -25 + k * 4.4, y = onRoof(x, z) + 0.05; // short pieces that follow the slope
      s.add(prism([[-2.0, -0.3], [2.0, -0.3], [2.0, 0.1], [1.4, 0.9], [-1.4, 0.9], [-2.0, 0.1]], 4.4).translate(X(x), y, b.z + z), '#e4e6e5', PAINT); s.add(prism([[-1.75, 0.45], [1.75, 0.45], [1.46, 0.93], [-1.46, 0.93]], 4.1).translate(X(x), y, b.z + z), '#8fb0bf', { rough: 0.08, glow: 0.35 });
    }
  }
  for (let i = 0; i < 16; i++) {
    const x = -hw + 25 + i * 46.8, z = -41, y = onRoof(x, z) - 0.2;
    s.add(box(X(x), y + 1.5, b.z + z, 9.5, 2.6, 5, 0.08), '#c7cbcc', PAINT); s.add(box(X(x) + 7.6, y + 1.1, b.z + z, 4.6, 1.8, 3.6, 0.08), '#b7bcbe', PAINT); s.add(box(X(x) + 13, y + 0.8, b.z + z + 0.4, 7.5, 0.9, 1.1), STEEL, METAL);
    for (const k of [-3, 0, 3]) { s.add(new THREE.CylinderGeometry(1.15, 1.15, 0.4, 16).translate(X(x) + k, y + 2.95, b.z + z), '#a0a5a8', METAL); s.add(new THREE.CylinderGeometry(0.98, 0.98, 0.06, 16).translate(X(x) + k, y + 3.16, b.z + z), DARK, MATT); }
    for (let k = 0; k < 6; k++) s.add(box(X(x) - 4 + k * 1.6, y + 1.5, b.z + z + 2.52, 1.2, 1.9, 0.04, 0), '#9aa0a3', METAL);
  }

  // walkways over the service road to the jet bridges, with the gate number on top
  for (const st of STANDS) {
    if (st.kind !== 'passenger') continue;
    const x = st.x + ROTUNDA.dx, z0 = front - 2.5, z1 = ROTUNDA.z, y = ROTUNDA.floor, m = (z0 + z1) / 2, long = z1 - z0, w = 3.7, h = 3.4;
    s.add(box(x, y - 0.25, m, w + 0.2, 0.5, long, 0.05), WHITE, PAINT); s.add(box(x, y + h + 0.1, m, w + 0.4, 0.4, long, 0.06), WHITE, PAINT);
    for (const k of [-1, 1]) {
      s.add(box(x + (k * w) / 2, y + 0.45, m, 0.12, 0.9, long, 0), WHITE, PAINT); s.add(box(x + k * (w / 2 - 0.04), y + 1.9, m, 0.06, 2.3, long, 0), GLASS, PANE); s.add(box(x + k * (w / 2 + 0.005), y + 2.95, m, 0.04, 0.18, long - 0.3, 0), WARM, { rough: 0.4, glow: 0.8 });
      for (let i = 0; i <= 10; i++) s.add(box(x + (k * w) / 2, y + h / 2, z0 + (long * i) / 10, 0.16, h, 0.14, 0), WHITE, PAINT);
    }
    for (const z of [front + 1.8, front + 19]) { s.add(box(x, (y - 0.5) / 2, z, 0.8, y - 0.5, 0.8, 0.08), '#d7d9d8', PAINT); s.add(box(x, y - 0.75, z, 3.6, 0.6, 0.9, 0.08), '#d7d9d8', PAINT); s.add(box(x, 0.7, z, 1.1, 1.4, 1.1, 0.08), '#dba51d', PAINT); }
    s.add(new THREE.CylinderGeometry(0.85, 1.0, y - 0.3, 20).translate(x, (y - 0.3) / 2, z1), WHITE, PAINT); s.add(new THREE.CylinderGeometry(1.5, 1.5, 0.9, 20).translate(x, 0.45, z1), '#dba51d', PAINT);
    s.add(new THREE.CylinderGeometry(3.1, 2.6, 0.6, 32).translate(x, y - 0.3, z1), WHITE, PAINT).add(new THREE.CylinderGeometry(3.0, 3.0, 1.0, 32).translate(x, y + 0.45, z1), WHITE, PAINT).add(new THREE.CylinderGeometry(2.92, 2.92, 2.0, 32).translate(x, y + 1.95, z1), GLASS, PANE).add(new THREE.CylinderGeometry(3.15, 3.15, 0.75, 32).translate(x, y + 3.3, z1), WHITE, PAINT).add(new THREE.CylinderGeometry(1.2, 3.1, 0.35, 32).translate(x, y + 3.85, z1), GREY, PAINT);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; s.add(box(x + Math.cos(a) * 2.98, y + 1.95, z1 + Math.sin(a) * 2.98, 0.14, 2.0, 0.14, 0), WHITE, PAINT); }
    // the gate number, readable from the taxi lane
    s.add(box(x, y + 6.4, z1, 0.4, 2.2, 0.4), GREY, METAL); s.add(box(x, y + 7.9, z1, 4.2, 3.0, 0.7, 0.08), DARK, PAINT);
    for (const k of [1, -1]) signs.text(st.id, { back: '#111316', ink: '#ffc71f', size: 0.78, lit: 1.1, font: 'Arial, sans-serif', weight: 800 }, [x, y + 7.9, z1 + k * 0.36], 3.9, 2.8, k * SOUTH, 128);
    // docking display for the pilot, straight ahead of the stand
    s.add(box(st.x, 9.7, front + 0.75, 3.7, 2.5, 0.5, 0.08), DARK, PAINT);
    signs.picture(`dock ${st.id}`, 200, 130, (c, pw, ph) => {
      c.fillStyle = '#0a0a0a'; c.fillRect(0, 0, pw, ph); c.fillStyle = '#ffb312'; c.font = '800 44px "Courier New", monospace'; c.textAlign = 'center'; c.fillText(`GATE ${st.id}`, pw / 2, 48);
      c.fillRect(pw / 2 - 5, 64, 10, 54); for (const k of [-1, 1]) { c.beginPath(); c.moveTo(pw / 2 + k * 30, 92); c.lineTo(pw / 2 + k * 56, 74); c.lineTo(pw / 2 + k * 56, 110); c.fill(); }
    }, [st.x, 9.7, front + 1.02], 3.4, 2.2, SOUTH, 1.6);
  }
  return g;
}

/** The road side: check-in hall, raised road, car parks. Seen from the air and from the tower. */
export function landside(b: Building, s: Shape, signs: Signs): THREE.Group {
  const g = new THREE.Group(), back = b.z - b.d / 2, x0 = 150, x1 = 430, w = x1 - x0, cx = (x0 + x1) / 2, d = 64, far = back - d;
  const glass = roomGlass([12, 8.4, 26], '#10181c'), roof = cladding('#dfe1e0', 0.75, 0.07, 0.36, 0.4, 17);
  const hall = merge([new THREE.PlaneGeometry(w, 16.8).rotateY(Math.PI).translate(0, 8.4, -d + 0.5), new THREE.PlaneGeometry(d, 16.8).rotateY(Math.PI / 2).translate(w / 2 - 0.5, 8.4, -d / 2), new THREE.PlaneGeometry(d, 16.8).rotateY(-Math.PI / 2).translate(-w / 2 + 0.5, 8.4, -d / 2)]);
  const hm = mesh(hall, glass, false); hm.position.set(cx, 7, back); g.add(hm);
  s.add(box(cx, 3.5, back - d / 2, w, 7, d, 0), '#cfcac0', MATT); s.add(box(cx, 14, back - d / 2, w - 3, 19, d - 3, 0), '#d9d5cc', MATT); s.add(box(cx, 7.1, back - d / 2, w + 0.8, 0.5, d + 0.8, 0.06), WHITE, PAINT);
  // swept roof that reaches over the road
  const y = (x: number, z: number) => 25.6 + 5.5 * Math.sin(Math.min(1, Math.max(0, (z + d + 26) / (d + 26))) * Math.PI) + 0.9 * Math.cos(x / 14.5), xs = range(-w / 2 - 8, w / 2 + 8, 90), zs = range(-d - 26, 3, 24), uv = (p: number, q: number): [number, number] => [p, q];
  const up = mesh(surface(xs, zs, (x, z): V3 => [x, y(x, z), z], uv, true), roof), low = mesh(surface(xs, zs, (x, z): V3 => [x, y(x, z) - 0.9, z], uv), cladding('#cdb893', 1.2, 0.16, 0.6, 0, 12));
  const rim = mesh(merge([surface(xs, [0, 1], (x, k): V3 => [x, y(x, -d - 26) - k * 0.9, -d - 26], uv, true), ...[-1, 1].map((e) => surface(zs, [0, 1], (z, k): V3 => [e * (w / 2 + 8), y(e * (w / 2 + 8), z) - k * 0.9, z], uv, e > 0))]), cladding('#eceeec', 50, 0, 0.4, 0.2, 50));
  for (const m of [up, low, rim]) { m.position.set(cx, 0, back); g.add(m); }
  for (let x = x0 + 10; x < x1; x += 20) { s.add(rod([x, 7, far - 21.5], [x, 25, far - 21.5], 0.4, 0.3, 10), WHITE, PAINT); }
  for (let x = x0 + 4; x < x1; x += 4) s.add(box(x, 15.5, far + 0.2, 0.14, 16.6, 0.5, 0), '#dcdedd', PAINT);
  signs.text('DEPARTURES', { back: '#20344d', ink: '#ffffff', size: 0.6, lit: 0.8, spacing: 0.06 }, [cx, 13.2, far - 0.3], 44, 3.4, -SOUTH, 96);
  // raised road in front of the hall, with ramps down at both ends
  const z = far - 12, half = 9, ry = 6.6, solid = (ax: number, ay: number, bx: number, by: number) => {
    const long = bx - ax; s.add(prism([[ax, ay - 0.9], [bx, by - 0.9], [bx, by], [ax, ay]], half * 2, z), '#75777a', MATT);
    for (const k of [-1, 1]) s.add(prism([[ax, ay], [bx, by], [bx, by + 1], [ax, ay + 1]], 0.35, z + k * half), '#c9c8c3', MATT);
    for (let q = 0; q < long; q += 9) for (const k of [-half + 5.8, half - 5.8]) { const t = q / long, yy = ay + (by - ay) * t + 0.03; s.add(prism([[ax + q, yy], [Math.min(bx, ax + q + 3), yy], [Math.min(bx, ax + q + 3), yy + 0.02], [ax + q, yy + 0.02]], 0.15, z + k), '#e8e8e2', MATT); }
  };
  solid(20, 0.4, 100, ry); solid(100, ry, 480, ry); solid(480, ry, 560, 0.4);
  for (let x = 104; x <= 476; x += 18.6) for (const k of [-6, 6]) s.add(box(x, 2.9, z + k, 0.9, 5.8, 0.9), '#bdbbb5', MATT);
  // two car parks on four levels
  for (const px of [95, 330]) {
    const pw = 160, pd = 78, pz = -978;
    for (let k = 1; k <= 4; k++) { s.add(box(px + pw / 2, k * 3.3, pz, pw, 0.4, pd, 0), '#a9a8a3', MATT); for (const e of [-1, 1]) { s.add(box(px + pw / 2, k * 3.3 + 0.62, pz + (e * pd) / 2, pw, 1.0, 0.25, 0), '#d4d3cd', PAINT); s.add(box(px + pw / 2 + (e * pw) / 2, k * 3.3 + 0.62, pz, 0.25, 1.0, pd, 0), '#d4d3cd', PAINT); } }
    for (let x = 5; x < pw; x += 15) for (const e of [-1, -0.33, 0.33, 1]) s.add(box(px + x, 6.6, pz + e * (pd / 2 - 1), 0.6, 13.2, 0.6, 0), '#9c9b96', MATT);
    for (const [ex, ez] of [[0, 1], [pw, -1]] as const) { s.add(box(px + ex, 8.4, pz + ez * (pd / 2 - 5), 6, 16.8, 9, 0.1), '#8fa3ae', PAINT); s.add(box(px + ex + (ex ? 3.03 : -3.03), 8.4, pz + ez * (pd / 2 - 5), 0.06, 13, 4, 0), GLASS, { rough: 0.05 }); }
    for (let x = 12; x < pw; x += 24) for (const e of [-16, 16]) { s.add(bar([px + x, 13.4, pz + e], [px + x, 19.4, pz + e], 0.1, 6), STEEL, METAL); s.add(box(px + x, 19.4, pz + e, 1.8, 0.14, 0.5), WARM, { rough: 0.4, glow: 2.4 }); }
    signs.text('P', { back: '#1d5fa8', ink: '#ffffff', size: 0.8, lit: 0.7, font: 'Arial, sans-serif', weight: 800 }, [px + (px < 200 ? -3.1 : pw + 3.1), 14.4, pz + (px < 200 ? 1 : -1) * (pd / 2 - 5)], 3.6, 3.6, px < 200 ? Math.PI : 0, 96);
  }
  return g;
}

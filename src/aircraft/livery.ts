import * as THREE from 'three';

/** Paints the aircraft skin: colours, windows, doors, panel lines, and how shiny each spot is. */
export interface Livery { name: string; body: string; tail: string[]; belly: string; text: string; registration: string; engine: string }
export const LIVERIES: Record<string, Livery> = {
  aerosketch: { name: 'aerosketch', body: '#f3f4f5', tail: ['#f07a1a', '#f7b21f', '#2f9a5a'], belly: '#c9cdd2', text: '#30343c', registration: 'AS-N26', engine: '#f07a1a' },
};

export interface BodyShape { length: number; top(s: number): number; bottom(s: number): number; half(s: number): number; mid(s: number): number }
type Pt = readonly [s: number, y: number];

const W = 8192, H = 2048;

export interface BodyMaps { color: THREE.CanvasTexture; orm: THREE.CanvasTexture; bump: THREE.CanvasTexture }

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}
const texture = (c: HTMLCanvasElement, srgb: boolean, aniso = 8) => {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  t.wrapT = THREE.RepeatWrapping;
  return t;
};

export function paintBody(b: BodyShape, l: Livery, windows = true): BodyMaps {
  const [cc, g] = canvas(W, H), [oc, o] = canvas(W / 2, H / 2), [bc, k] = canvas(W / 2, H / 2);
  o.scale(0.5, 0.5); k.scale(0.5, 0.5);
  const L = b.length;
  /** Angle from the top of the body to a point at height y. */
  const phi = (s: number, y: number) => {
    const m = b.mid(s);
    const r = y > m ? (y - m) / (b.top(s) - m) : (y - m) / (m - b.bottom(s));
    return Math.acos(Math.max(-1, Math.min(1, r)));
  };
  const X = (s: number) => (s / L) * W;
  /** side -1 = left of the aircraft, 1 = right. */
  const Y = (a: number, side: number) => (0.5 + (side * a) / (2 * Math.PI)) * H;
  const XY = (s: number, y: number, side: number): [number, number] => [X(s), Y(phi(s, y), side)];
  const path = (c: CanvasRenderingContext2D, pts: readonly Pt[], side: number, close = true) => {
    c.beginPath();
    pts.forEach((p, i) => { const q = XY(p[0], p[1], side); if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); });
    if (close) c.closePath();
  };
  const round = (s: number, y: number, w: number, h: number, r: number): Pt[] => {
    const out: Pt[] = [];
    for (const [cx, cy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]] as const) for (let i = 0; i <= 5; i++) {
      const a = (a0 + i / 5) * Math.PI / 2;
      out.push([s + cx * (w / 2 - r) + Math.cos(a) * r, y + cy * (h / 2 - r) + Math.sin(a) * r]);
    }
    return out;
  };

  // paint
  g.fillStyle = l.body; g.fillRect(0, 0, W, H);
  o.fillStyle = 'rgb(0,72,0)'; o.fillRect(0, 0, W, H); // G = roughness, B = metal, R = lit window
  k.fillStyle = 'rgb(128,128,128)'; k.fillRect(0, 0, W, H);
  for (const side of [-1, 1]) {
    // light grey belly with a soft edge line
    const belly: Pt[] = [];
    for (let s = 0.05; s <= L; s += s < 2 ? 0.05 : 0.25) belly.push([s, -1.02 + (s > 24 ? (s - 24) ** 1.55 * 0.075 : 0)]);
    g.fillStyle = l.belly;
    g.beginPath();
    g.moveTo(X(0.05), Y(Math.PI, side));
    for (const p of belly) { const q = XY(p[0], Math.max(b.bottom(p[0]), Math.min(p[1], b.top(p[0]) - 0.02)), side); g.lineTo(q[0], q[1]); }
    g.lineTo(X(L), Y(Math.PI, side)); g.fill();
    // coloured ribbons sweeping up into the tail
    const ribbon = (color: string, s0: number, lift0: number, lift1: number, power: number) => {
      const lo: Pt[] = [], hi: Pt[] = [];
      for (let s = s0; s <= L; s += 0.12) {
        const t = (s - s0) / (L - s0);
        lo.push([s, -1.35 + lift0 * t ** power]); hi.push([s, -1.35 + lift1 * t ** power + 0.02]);
      }
      g.fillStyle = color;
      g.beginPath();
      [...lo, ...hi.reverse()].forEach((p, i) => {
        const y = Math.min(p[1], b.top(p[0]));
        const q = XY(p[0], Math.max(y, b.bottom(p[0])), side);
        if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]);
      });
      g.fill();
    };
    ribbon(l.tail[2]!, 17.0, 4.6, 6.3, 2.7);
    ribbon(l.tail[1]!, 17.6, 6.0, 8.2, 2.6);
    ribbon(l.tail[0]!, 18.2, 7.9, 15.5, 2.55);
  }
  // soft dirt running back along the belly
  const seeded = (() => { let s = 77; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
  for (let i = 0; i < 260; i++) {
    const s = 6 + seeded() * 27, a = Math.PI + (seeded() - 0.5) * 1.5, len = 0.5 + seeded() * 3.4;
    const y = (((0.5 + a / (2 * Math.PI)) % 1) + 1) % 1 * H;
    const gr = g.createLinearGradient(X(s), 0, X(s + len), 0);
    gr.addColorStop(0, `rgba(60,54,46,${0.05 + seeded() * 0.09})`); gr.addColorStop(1, 'rgba(60,54,46,0)');
    g.fillStyle = gr; g.fillRect(X(s), y, X(len), 2 + seeded() * 9);
  }

  // panel lines
  const line = (draw: (c: CanvasRenderingContext2D) => void, w = 1.6, alpha = 0.34) => {
    g.strokeStyle = `rgba(52,56,62,${alpha})`; g.lineWidth = w; draw(g);
    k.strokeStyle = 'rgb(70,70,70)'; k.lineWidth = w * 1.9; draw(k);
  };
  const rings = [2.05, 4.25, 6.05, 8.0, 10.6, 13.4, 16.0, 18.6, 21.2, 23.7, 26.2, 28.6, 30.6, 33.0, 35.1, 36.55];
  for (const s of rings) line((c) => { c.beginPath(); c.moveTo(X(s), 0); c.lineTo(X(s), H); c.stroke(); });
  for (const side of [-1, 1]) for (const a of [0.42, 0.98, 1.86, 2.32, 2.78]) {
    for (let i = 0; i < rings.length - 1; i++) if ((i + Math.round(a * 10)) % 5 !== 0) line((c) => { c.beginPath(); c.moveTo(X(rings[i]!), Y(a, side)); c.lineTo(X(rings[i + 1]!), Y(a, side)); c.stroke(); }, 1.3, 0.22);
  }
  // rivet rows, faint
  k.fillStyle = 'rgb(112,112,112)';
  for (const s of rings) for (let y = 0; y < H; y += 9) { k.fillRect(X(s) - 9, y, 2, 2); k.fillRect(X(s) + 7, y, 2, 2); }

  // cabin windows
  const W0 = 6.62, PITCH = 0.533, WY = 0.40;
  if (windows) for (const side of [-1, 1]) for (let i = 0; i < 45; i++) {
    const s = W0 + i * PITCH;
    if (s > 30.4) break;
    path(g, round(s, WY, 0.33, 0.45, 0.13), side); g.fillStyle = 'rgba(150,154,160,0.55)'; g.fill();
    path(g, round(s, WY, 0.255, 0.365, 0.105), side); g.fillStyle = '#7d8187'; g.fill();
    path(g, round(s, WY, 0.225, 0.335, 0.095), side); g.fillStyle = '#0d1015'; g.fill();
    const shade = seeded();
    if (shade > 0.62) { const h = 0.335 * (shade - 0.45); path(g, round(s, WY + 0.335 / 2 - h / 2, 0.2, h, 0.05), side); g.fillStyle = 'rgba(214,212,204,0.8)'; g.fill(); }
    path(o, round(s, WY, 0.225, 0.335, 0.095), side); o.fillStyle = `rgb(${shade > 0.86 ? 40 : 150 + Math.round(seeded() * 100)},14,0)`; o.fill();
    path(k, round(s, WY, 0.25, 0.36, 0.1), side); k.fillStyle = 'rgb(96,96,96)'; k.fill();
  }
  // doors
  const door = (s: number, y0: number, y1: number, w: number, side: number, pane: boolean) => {
    const d = round(s, (y0 + y1) / 2, w, y1 - y0, 0.13);
    line((c) => { path(c, d, side); c.stroke(); }, 3.2, 0.72);
    g.strokeStyle = 'rgba(120,124,130,0.6)'; g.lineWidth = 7; path(g, round(s, (y0 + y1) / 2, w + 0.12, y1 - y0 + 0.12, 0.17), side); g.stroke();
    if (pane) {
      path(g, round(s, y0 + (y1 - y0) * 0.68, 0.17, 0.25, 0.07), side); g.fillStyle = '#0d1015'; g.fill();
      path(o, round(s, y0 + (y1 - y0) * 0.68, 0.17, 0.25, 0.07), side); o.fillStyle = 'rgb(150,14,0)'; o.fill();
      path(g, round(s, y0 + (y1 - y0) * 0.45, 0.3, 0.075, 0.03), side); g.fillStyle = 'rgba(40,42,46,0.75)'; g.fill();
    }
  };
  for (const side of [-1, 1]) { door(5.05, -0.62, 1.24, 0.84, side, true); door(31.6, -0.62, 1.24, 0.84, side, true); }
  for (const side of [-1, 1]) for (const s of [15.15, 16.22]) line((c) => { path(c, round(s, 0.2, 0.56, 1.05, 0.12), side); c.stroke(); }, 2, 0.45);
  door(8.9, -1.72, -0.72, 1.85, 1, false); door(24.0, -1.62, -0.66, 1.85, 1, false); door(27.0, -1.35, -0.66, 0.95, 1, false);

  // flight deck windows: front, side and rear panes on each side
  const panes: Pt[][] = [];
  const frame = (pts: Pt[], side: number) => {
    path(g, pts, side); g.fillStyle = '#090b0f'; g.fill();
    g.strokeStyle = '#33373d'; g.lineWidth = 7; g.lineJoin = 'round'; g.stroke();
    path(o, pts, side); o.fillStyle = 'rgb(18,8,0)'; o.fill();
    path(k, pts, side); k.fillStyle = 'rgb(104,104,104)'; k.fill(); k.strokeStyle = 'rgb(84,84,84)'; k.lineWidth = 6; k.stroke();
  };
  void panes;
  const byAngle = (pts: readonly (readonly [number, number])[]): Pt[] => pts.map(([s, a]) => {
    const m = b.mid(s), r = Math.cos(a);
    return [s, r > 0 ? m + r * (b.top(s) - m) : m + r * (m - b.bottom(s))] as const;
  });
  for (const side of [-1, 1]) {
    frame(byAngle([[1.70, 0.035], [2.58, 0.028], [2.62, 0.30], [2.60, 0.52], [2.52, 0.70], [2.20, 0.86], [1.96, 0.92], [1.84, 0.62], [1.74, 0.30]]), side);
    frame(byAngle([[2.05, 0.975], [2.30, 0.91], [2.62, 0.755], [2.98, 0.735], [3.03, 0.80], [3.03, 1.115], [2.60, 1.115], [2.12, 1.105]]), side);
    frame(byAngle([[3.10, 0.735], [3.42, 0.765], [3.72, 0.90], [3.86, 1.03], [3.84, 1.10], [3.10, 1.115]]), side);
  }
  // nose cone joint, small vents and probes' plates
  line((c) => { c.beginPath(); c.moveTo(X(1.28), 0); c.lineTo(X(1.28), H); c.stroke(); }, 2.2, 0.4);
  for (const side of [-1, 1]) for (const [s, y] of [[7.3, -0.9], [12.1, -1.0], [20.9, -1.1]] as const) { path(g, round(s, y, 0.16, 0.16, 0.079), side); g.fillStyle = 'rgba(90,94,100,0.8)'; g.fill(); }

  // name on both sides; letters are laid out in metres, then wrapped onto the skin
  const text = (str: string, s: number, y: number, size: number, side: number, font: string, color: string, spacing = 0) => {
    const [tc, t] = canvas(3072, 512);
    t.font = font; t.fillStyle = color; t.textBaseline = 'alphabetic';
    (t as unknown as { letterSpacing: string }).letterSpacing = `${spacing}px`;
    t.fillText(str, 20, 360);
    const w = t.measureText(str).width + 40;
    const m = size / 360; // metres per pixel
    const y0 = Y(phi(s, y), side), y1 = Y(phi(s, y + size), side);
    const ky = (y1 - y0) / size; // pixels per metre, signed
    g.save();
    // viewer's left is the nose on the left side, the tail on the right side
    g.setTransform(side < 0 ? (m * W) / L : (-m * W) / L, 0, 0, -ky * m, X(side < 0 ? s : s + w * m), y0 + ky * m * 360);
    g.drawImage(tc, 0, 0);
    g.restore();
  };
  for (const side of [-1, 1]) {
    text(l.name, 7.4, 0.86, 0.96, side, 'italic 700 400px "Segoe UI", Arial, sans-serif', l.text, 2);
    text(l.registration, 28.0, -0.42, 0.42, side, '700 360px "Bahnschrift", Arial, sans-serif', '#ffffff', 12);
  }
  // bare metal at the very end of the tail
  g.fillStyle = '#8d8a86'; g.fillRect(X(36.75), 0, W, H);
  o.fillStyle = 'rgb(0,92,235)'; o.fillRect(X(36.75), 0, W, H);

  return { color: texture(cc, true, 16), orm: texture(oc, false), bump: texture(bc, false) };
}

/** Wing, tail and fin skins. One canvas pixel grid per surface, in metres. */
export interface FlatMaps { color: THREE.CanvasTexture; orm: THREE.CanvasTexture }
export function paintFlat(size: number, w: number, h: number, draw: (g: CanvasRenderingContext2D, o: CanvasRenderingContext2D) => void): FlatMaps {
  const [cc, g] = canvas(size, size), [oc, o] = canvas(size / 2, size / 2);
  g.scale(size / w, size / h); o.scale(size / 2 / w, size / 2 / h);
  draw(g, o);
  return { color: texture(cc, true), orm: texture(oc, false) };
}

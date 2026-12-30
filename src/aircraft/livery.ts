import type { LiveryId } from '../sim/specs';
import { profile } from './shape';
import type { AirlinerDef, TypeId } from './types';

/**
 * Paints the aircraft skin: colours, lettering, windows, doors, panel lines, and how shiny each spot is.
 * The paint schemes are drawn from scratch after photographs of the real aircraft; no image files are used.
 */
export type { LiveryId };

type Pt = readonly [s: number, y: number];

/** Drawing units along and around the body. */
const W = 8192, H = 2048;
/** Texture pixels per drawing unit: enough for the live view; pictures and films set it higher before the aircraft are built. */
let sharpness = 0.5;
export const setPaintSharpness = (s: number) => { sharpness = s; };

/** Colour; roughness, metal and lit windows in one; and relief. */
export interface BodyMaps { color: OffscreenCanvas; orm: OffscreenCanvas; bump: OffscreenCanvas }

type Pen = OffscreenCanvasRenderingContext2D;
function canvas(w: number, h: number, alpha = false): [OffscreenCanvas, Pen] {
  const c = new OffscreenCanvas(w, h);
  // kept in ordinary memory: drawing there and sending it over once is much faster than going through the graphics chip twice
  return [c, c.getContext('2d', { willReadFrequently: true, alpha })!];
}

/** `relief` = false skips the roughness and relief textures, which are the same for all airlines. */
export function paintBody(d: AirlinerDef, l: Livery, relief = true): BodyMaps {
  const b = d.body, layout = d.paint, K = layout.k, U = sharpness;
  const [cc, g] = canvas(W * U, H * U), [oc, o] = relief ? canvas((W * U) / 2, (H * U) / 2) : canvas(1, 1), [bc, k] = relief ? canvas((W * U) / 2, (H * U) / 2) : canvas(1, 1);
  g.scale(U, U); o.scale(U / 2, U / 2); k.scale(U / 2, U / 2);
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
  const path = (c: Pen, pts: readonly Pt[], side: number, close = true) => {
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
  g.fillStyle = l.base; g.fillRect(0, 0, W, H); // in the second texture: G = roughness, B = metal, R = lit window
  k.fillStyle = 'rgb(128,128,128)'; k.fillRect(0, 0, W, H);
  o.fillStyle = `rgb(0,${l.shine},0)`; o.fillRect(0, 0, W, H);
  const on = (s: number, y: number, side: number) => XY(s, Math.max(b.bottom(s), Math.min(y, b.top(s))), side);
  const art: BodyArt = {
    d, K, L,
    area(color, pts, only) {
      g.fillStyle = color;
      for (const side of only ? [only] : [-1, 1]) {
        g.beginPath();
        pts.forEach((p, i) => { const n = pts[(i + 1) % pts.length]!; for (let q = 0; q < 12; q++) { const c = on(p[0] + ((n[0] - p[0]) * q) / 12, p[1] + ((n[1] - p[1]) * q) / 12, side); if (i || q) g.lineTo(c[0], c[1]); else g.moveTo(c[0], c[1]); } });
        g.fill();
      }
    },
    below(color, edge) {
      const at = profile(edge); // a smooth curve through the given points
      g.fillStyle = color;
      for (const side of [-1, 1]) {
        g.beginPath(); g.moveTo(X(edge[0]![0]), Y(Math.PI, side));
        for (let s = edge[0]![0]; s <= edge[edge.length - 1]![0]; s += 0.12) { const c = on(s, at(s), side); g.lineTo(c[0], c[1]); }
        g.lineTo(X(edge[edge.length - 1]![0]), Y(Math.PI, side)); g.fill();
      }
    },
    stripe(color, edge, width) {
      const at = profile(edge);
      g.strokeStyle = color; g.lineWidth = (width / L) * W; g.lineCap = 'round';
      for (const side of [-1, 1]) { g.beginPath(); for (let s = edge[0]![0]; s <= edge[edge.length - 1]![0]; s += 0.12) { const c = on(s, at(s), side); if (s > edge[0]![0]) g.lineTo(c[0], c[1]); else g.moveTo(c[0], c[1]); } g.stroke(); }
    },
    aft(color, edge) {
      const at = profile(edge);
      g.fillStyle = color;
      for (const side of [-1, 1]) { g.beginPath(); g.moveTo(W, Y(0, side)); for (let t = 0; t <= 1.0001; t += 0.02) g.lineTo(X(at(t)), Y(t * Math.PI, side)); g.lineTo(W, Y(Math.PI, side)); g.fill(); }
    },
    text(str, t) {
      const px = 420, [tc, c] = canvas(4096, 640, true), font = `${t.italic ? 'italic ' : ''}${t.weight ?? 700} ${px}px ${t.font ?? '"Segoe UI", Arial, sans-serif'}`;
      c.font = font; (c as unknown as { letterSpacing: string }).letterSpacing = `${(t.spacing ?? 0) * px}px`; c.textBaseline = 'alphabetic';
      const cap = c.measureText('H').actualBoundingBoxAscent, base = 500;
      let x = 30;
      for (const [part, color] of typeof str === 'string' ? [[str, t.color] as const] : str) { c.fillStyle = color; c.fillText(part, x, base); x += c.measureText(part).width; }
      const m = t.cap / cap, mx = t.width ? t.width / (x - 30) : m; // metres per pixel, up and along
      for (const side of t.side ? [t.side] : [-1, 1]) {
        const rows = 40, h = 640 / rows;
        for (let i = 0; i < rows; i++) {
          // each strip is laid on the round body at its own height
          const y0 = t.y + (base - i * h) * m, y1 = t.y + (base - (i + 1) * h) * m, a0 = Y(phi(t.s, y0), side), a1 = Y(phi(t.s, y1), side);
          if (Math.abs(a1 - a0) < 0.01) continue;
          const sx = (mx * W) / L;
          g.save();
          // the viewer's left is the nose on the left side of the aircraft and the tail on the right side
          g.transform(side < 0 ? sx : -sx, 0, 0, (a1 - a0) / h, X(side < 0 ? t.s - 30 * mx : t.s + (x + 0) * mx), a0);
          g.drawImage(tc, 0, i * h, 4096, h, 0, 0, 4096, h * 1.04);
          g.restore();
        }
      }
      return (x - 30) * mx;
    },
    flag(s, y, w) {
      const h = w * 0.53;
      for (const side of [-1, 1]) {
        const box = (s0: number, y0: number, s1: number, y1: number, c: string) => { const p = on(s0, y1, side), q = on(s1, y0, side); g.fillStyle = c; g.fillRect(p[0], Math.min(p[1], q[1]), q[0] - p[0], Math.abs(q[1] - p[1])); };
        for (let i = 0; i < 13; i++) box(s, y + (h * i) / 13, s + w, y + (h * (i + 1)) / 13, i % 2 ? '#f4f4f4' : '#b22234');
        box(s, y + (h * 6) / 13, s + w * 0.4, y + h, '#3c3b6e');
      }
    },
  };
  l.body(art);
  // soft dirt running back along the belly
  const seeded = (() => { let s = 77; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
  for (let i = 0; i < 260; i++) {
    const s = (6 + seeded() * 27) * (L / 37.57), a = Math.PI + (seeded() - 0.5) * 1.5, len = 0.5 + seeded() * 3.4;
    const y = (((0.5 + a / (2 * Math.PI)) % 1) + 1) % 1 * H;
    const gr = g.createLinearGradient(X(s), 0, X(s + len), 0);
    gr.addColorStop(0, `rgba(60,54,46,${0.05 + seeded() * 0.09})`); gr.addColorStop(1, 'rgba(60,54,46,0)');
    g.fillStyle = gr; g.fillRect(X(s), y, X(len), 2 + seeded() * 9);
  }

  // panel lines
  const line = (draw: (c: Pen) => void, w = 1.6, alpha = 0.34) => {
    g.strokeStyle = `rgba(52,56,62,${alpha})`; g.lineWidth = w; draw(g);
    k.strokeStyle = 'rgb(70,70,70)'; k.lineWidth = w * 1.9; draw(k);
  };
  const rings = layout.rings;
  for (const s of rings) line((c) => { c.beginPath(); c.moveTo(X(s), 0); c.lineTo(X(s), H); c.stroke(); });
  for (const side of [-1, 1]) for (const a of [0.42, 0.98, 1.86, 2.32, 2.78]) {
    for (let i = 0; i < rings.length - 1; i++) if ((i + Math.round(a * 10)) % 5 !== 0) line((c) => { c.beginPath(); c.moveTo(X(rings[i]!), Y(a, side)); c.lineTo(X(rings[i + 1]!), Y(a, side)); c.stroke(); }, 1.3, 0.22);
  }
  // rivet rows, faint
  k.fillStyle = 'rgb(112,112,112)';
  for (const s of rings) for (let y = 0; y < H; y += 9) { k.fillRect(X(s) - 9, y, 2, 2); k.fillRect(X(s) + 7, y, 2, 2); }

  // cabin windows, left out where there is a door
  const w = layout.windows, PITCH = 0.533;
  if (w) for (const side of [-1, 1]) for (let s = w.from; s <= w.to; s += PITCH) {
    if (layout.doors.some((q) => Math.abs(q.s - s) < q.w / 2 + 0.3)) continue;
    path(g, round(s, w.y, w.w + 0.105, w.h + 0.115, 0.13), side); g.fillStyle = 'rgba(150,154,160,0.55)'; g.fill();
    path(g, round(s, w.y, w.w + 0.03, w.h + 0.03, 0.105), side); g.fillStyle = '#7d8187'; g.fill();
    path(g, round(s, w.y, w.w, w.h, 0.095), side); g.fillStyle = '#0d1015'; g.fill();
    const shade = seeded();
    if (shade > 0.62) { const h = w.h * (shade - 0.45); path(g, round(s, w.y + w.h / 2 - h / 2, w.w - 0.025, h, 0.05), side); g.fillStyle = 'rgba(214,212,204,0.8)'; g.fill(); }
    path(o, round(s, w.y, w.w, w.h, 0.095), side); o.fillStyle = `rgb(${shade > 0.86 ? 40 : 150 + Math.round(seeded() * 100)},14,0)`; o.fill();
    path(k, round(s, w.y, w.w + 0.025, w.h + 0.025, 0.1), side); k.fillStyle = 'rgb(96,96,96)'; k.fill();
  }
  // doors
  const door = (s: number, y0: number, y1: number, w: number, side: number, pane: boolean) => {
    const d = round(s, (y0 + y1) / 2, w, y1 - y0, 0.13);
    line((c) => { path(c, d, side); c.stroke(); }, 3.2, 0.72);
    g.strokeStyle = l.outline ?? 'rgba(120,124,130,0.6)'; g.lineWidth = l.outline ? 11 : 7; path(g, round(s, (y0 + y1) / 2, w + 0.12, y1 - y0 + 0.12, 0.17), side); g.stroke();
    if (pane) {
      path(g, round(s, y0 + (y1 - y0) * 0.68, 0.17, 0.25, 0.07), side); g.fillStyle = '#0d1015'; g.fill();
      path(o, round(s, y0 + (y1 - y0) * 0.68, 0.17, 0.25, 0.07), side); o.fillStyle = 'rgb(150,14,0)'; o.fill();
      path(g, round(s, y0 + (y1 - y0) * 0.45, 0.3, 0.075, 0.03), side); g.fillStyle = 'rgba(40,42,46,0.75)'; g.fill();
    }
  };
  for (const side of [-1, 1]) {
    for (const q of layout.doors) door(q.s, q.y0, q.y1, q.w, side, true);
    for (const e of layout.exits) line((c) => { path(c, round(e, 0.2 * K, 0.56, 1.05, 0.12), side); c.stroke(); }, 2, 0.45);
  }
  for (const q of layout.hatches) door(q.s, q.y0, q.y1, q.w, q.side, false);

  // flight deck windows: front, side and rear panes on each side
  const frame = (pts: Pt[], side: number) => {
    path(g, pts, side); g.fillStyle = '#090b0f'; g.fill();
    g.strokeStyle = '#33373d'; g.lineWidth = 7; g.lineJoin = 'round'; g.stroke();
    path(o, pts, side); o.fillStyle = 'rgb(3,8,0)'; o.fill(); // pilots keep it dark at night, to see out
    path(k, pts, side); k.fillStyle = 'rgb(104,104,104)'; k.fill(); k.strokeStyle = 'rgb(84,84,84)'; k.lineWidth = 6; k.stroke();
  };
  const byAngle = (pts: readonly (readonly [number, number])[]): Pt[] => pts.map(([s, a]) => {
    const m = b.mid(s), r = Math.cos(a);
    return [s, r > 0 ? m + r * (b.top(s) - m) : m + r * (m - b.bottom(s))] as const;
  });
  for (const side of [-1, 1]) for (const pane of layout.panes) frame(byAngle(pane), side);
  // nose cone joint, small vents and probes' plates
  line((c) => { c.beginPath(); c.moveTo(X(layout.cone ?? 1.28 * K), 0); c.lineTo(X(layout.cone ?? 1.28 * K), H); c.stroke(); }, 2.2, 0.4);
  for (const side of [-1, 1]) for (const [s, y] of [[7.3, -0.9], [12.1, -1.0], [20.9, -1.1]] as const) { path(g, round((s * L) / 37.57, y * K, 0.16, 0.16, 0.079), side); g.fillStyle = 'rgba(90,94,100,0.8)'; g.fill(); }

  // bare metal at the very end of the tail
  if (d.tail.metal < L) { g.fillStyle = '#8d8a86'; g.fillRect(X(d.tail.metal), 0, W, H); o.fillStyle = 'rgb(0,92,235)'; o.fillRect(X(d.tail.metal), 0, W, H); }

  return { color: cc, orm: oc, bump: bc };
}

/** Wing, tail and fin skins. One canvas pixel grid per surface, in metres. */
export interface FlatMaps { color: OffscreenCanvas; orm: OffscreenCanvas }
export function paintFlat(size: number, w: number, h: number, draw: (g: Pen, o: Pen) => void): FlatMaps {
  const [cc, g] = canvas(size, size), [oc, o] = canvas(size / 2, size / 2);
  g.scale(size / w, size / h); o.scale(size / 2 / w, size / 2 / h);
  draw(g, o);
  return { color: cc, orm: oc };
}

// ---------------------------------------------------------------- the airlines

interface Lettering { s: number; /** Height of the base line and of a capital letter. */ y: number; cap: number; color: string; weight?: number; font?: string; italic?: boolean; /** Extra space between letters, in letter heights. */ spacing?: number; /** Total length, if it must fit. */ width?: number; side?: 1 | -1 }
/** Tools for painting the body. Places are metres from the nose tip and metres above the centre line. */
export interface BodyArt {
  d: AirlinerDef; K: number; L: number;
  area(color: string, corners: readonly Pt[], side?: 1 | -1): void;
  /** Everything below a line, a line along the body, and everything behind an edge given from the top (0) to the belly (1). */
  below(color: string, edge: readonly Pt[]): void;
  stripe(color: string, edge: readonly Pt[], width: number): void;
  aft(color: string, edge: readonly Pt[]): void;
  /** Returns the length of the text. */
  text(str: string | readonly (readonly [string, string])[], t: Lettering): number;
  flag(s: number, y: number, w: number): void;
}
/** Tools for painting one side of the fin: `at` takes the way from front to rear edge and from root to tip, 0 to 1. */
export interface FinArt {
  g: Pen;
  fill(color: string | CanvasGradient): void;
  area(color: string, corners: readonly (readonly [number, number])[]): void;
  /** A shape in metres from the nose tip and above the centre line, the same on both sides. `along` gives the drawing's own sideways place for such a distance. */
  shape(color: string, pts: readonly Pt[]): void;
  along(s: number): number;
  /** Runs `draw` in metres around a point of the fin, readable from outside, cut off at the fin's edges. */
  local(along: number, up: number, draw: (g: Pen) => void): void;
}
export interface Livery {
  base: string;
  /** Roughness of the paint, 0 to 255. */
  shine: number;
  body(a: BodyArt): void;
  fin(f: FinArt): void;
  /** Colours of the engine covers and of the raised wing tips. */
  engine: string; tip: string;
  /** Colour of the second, lower blade, if it differs from the raised tip. */
  blade?: string;
  /** Writing on the engines, in pieces with their colours. */
  engineText?: readonly (readonly [string, string])[];
  /** Colours across the raised tip: along the chord and from root to end, 0 to 1. */
  tipBands?: (chord: number, up: number) => string;
  /** Colour of the edge that is painted round the doors. */
  outline?: string;
  /** Colour of the low ridge in front of a 737's fin, or several colours with the place where each begins, 0 to 1. */
  ridge?: string | readonly (readonly [number, string])[];
  /** Registrations of real aircraft of each type. */
  registration: Partial<Record<TypeId, string>>;
  /** The 737s of United have a second, downward blade at the wing tips. */
  split?: boolean;
}
const reg = (a: BodyArt, l: Livery) => l.registration[a.d.id] ?? '';
const wave = (L: number, k: number, table: readonly Pt[]): Pt[] => table.map(([t, y]) => [t * L, y * k] as const);

const RED = '#b00c25';
const american: Livery = {
  base: '#bcc1c5', shine: 84, engine: '#b6bbbf', tip: '#dfe1e3', ridge: '#c6cacd', registration: { a321: 'N448AN', b738: 'N807NN', b38m: 'N343RY', b788: 'N802AN', b77w: 'N736AT' },
  body(a) {
    const wide = a.K > 1.2;
    if (wide) return americanWide(a);
    const { K } = a, f = a.d.fin[0]![0];
    a.area('#e2e4e6', [[f - 1.1, -0.9], [f - 0.1, -0.2], [f + 1.1, 0.95], [f + 1.5, 1.6], [f + 1.7, 2.2], [f - 0.1, 2.2], [f - 0.9, 0.9], [f - 1.9, -0.9]]);
    a.area(RED, [[f + 1.1, 0.97], [f + 1.5, 1.6], [f + 6.9, 1.8], [f + 6.7, 1.12]]);
    a.area(RED, [[f - 0.1, -0.2], [f + 0.6, 0.48], [f + 6.5, 0.7], [f + 6.2, -0.5], [f + 1.2, -0.45]]);
    // the eagle: a blue and a red wing with a pale head between them
    const s = a.d.paint.doors[0]!.s + 1.15;
    a.area('#0a5c9e', [[s + 0.95, 0.86], [s + 1.32, 1.38], [s + 1.82, 1.38], [s + 1.45, 0.86]]);
    a.area(RED, [[s, -0.2], [s + 0.42, 0.68], [s + 1.08, 0.68], [s + 0.66, -0.12]]);
    a.area('#f1f2f3', [[s + 0.5, 0.74], [s + 0.86, 0.86], [s + 1.4, 0.86], [s + 1.08, 0.68]]);
    a.text('American', { s: s + 1.85, y: -0.34 * K, cap: 1.42 * K, color: '#36495a', weight: 600, width: 8.9 * K });
    // on the 737 it stands further forward and lower, clear of the red
    const small = a.d.id !== 'a321', e = a.d.paint.windows!.to - (small ? 2.75 : 0), y = small ? -0.72 : -0.34;
    a.flag(e - 2.2, y, 0.62); a.text(reg(a, american), { s: e - 1.45, y: y + 0.01, cap: 0.34, color: '#36495a', weight: 600 });
  },
  fin(f) {
    f.fill('#c9cccf');
    const pale = '#eceef0', split = (v: number) => 0.55 - 0.07 * v;
    f.area(pale, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    for (const [v0, v1] of [[0.02, 0.10], [0.25, 0.36], [0.51, 0.63], [0.77, 0.90]] as const) f.area('#c3c6c9', [[split(v0), v0 + 0.03], [1, v0 + 0.03], [1, v1], [split(v1), v1]]);
    for (const [v0, v1] of [[0.10, 0.24], [0.367, 0.506], [0.633, 0.766], [0.90, 1]] as const) f.area(RED, [[split(v0), v0], [1, v0], [1, v1], [split(v1), v1]]);
    for (const [v0, v1] of [[0.12, 0.222], [0.253, 0.354], [0.392, 0.487], [0.519, 0.614], [0.646, 0.74], [0.772, 0.867], [0.911, 1]] as const) {
      // each blue bar fades from light at the front to dark at the back
      for (let i = 0; i < 8; i++) { const u0 = (split(v0) * i) / 8, u1 = (split(v0) * (i + 1)) / 8 + 0.004; f.area(['#1f70ac', '#1a649d', '#14568c', '#10487a', '#0c3c6c', '#093361', '#082c57', '#072750'][i]!, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]); }
    }
  },
};

/** The same scheme on the 787 and the 777, whose tail and lettering have other proportions. */
function americanWide(a: BodyArt) {
  const f = a.d.fin[0]![0];
  a.area('#e2e4e6', [[f - 0.6, -1.3], [f + 0.8, 0.32], [f + 2.4, 1.75], [f + 3.0, 2.9], [f + 1.2, 2.9], [f + 0.2, 1.3], [f - 1.4, -1.3]]);
  a.area(RED, [[f + 1.5, 1.42], [f + 2.4, 2.4], [f + 8.9, 1.9], [f + 8.4, 1.16]]);
  a.area(RED, [[f - 0.4, -1.05], [f + 0.8, 0.32], [f + 1.4, 0.42], [f + 8.2, 0.46], [f + 7.0, -1.0]]);
  const long = a.d.id === 'b77w', s = long ? 9.4 : 8.55, q = long ? 1.62 : 1.42;
  a.area('#0a5c9e', [[s + 0.95 * q, 1.52], [s + 1.40 * q, 2.24], [s + 1.90 * q, 2.24], [s + 1.45 * q, 1.52]]);
  a.area(RED, [[s, -0.12], [s + 0.42 * q, 1.18], [s + 1.08 * q, 1.18], [s + 0.70 * q, 0.0]]);
  a.area('#f1f2f3', [[s + 0.5 * q, 1.26], [s + 0.86 * q, 1.46], [s + 1.4 * q, 1.46], [s + 1.08 * q, 1.18]]);
  a.text('American', long ? { s: s + 3.05, y: -0.20, cap: 1.98, color: '#36495a', weight: 600, width: 14.4 } : { s: s + 2.65, y: -0.02, cap: 1.78, color: '#36495a', weight: 600, width: 12.6 });
  const e = long ? 54.4 : 39.9; a.flag(e, -0.62, 0.62); a.text(reg(a, american), { s: e + 0.85, y: -0.60, cap: 0.32, color: '#36495a', weight: 600 });
}

const UNITED_BLUE = '#0b2f96';
const united: Livery = {
  base: '#f5f6f7', shine: 72, engine: '#0a2a8a', tip: '#0b2981', ridge: '#f1f2f4', split: true, registration: { a321: 'N14502', b738: 'N87512', b38m: 'N27366', b39m: 'N27539', b763: 'N643UA', b77w: 'N2749U' },
  body(a) {
    const { K, L } = a, edge = wave(L, K, [[0.045, -1.6], [0.10, -1.16], [0.22, -0.80], [0.36, -0.86], [0.50, -1.18], [0.60, -1.40], [0.74, -1.12], [0.87, -0.40], [0.955, 0.45], [1, 0.95]]);
    a.below('#a2a8ae', edge); a.stripe('#14246e', edge, 0.085 * K);
    const wide = a.d.id === 'b77w'; // the letters are hardly taller than on the 767, although the body is
    a.text('UNITED', { s: a.d.paint.doors[0]!.s + 2.15 * K, y: wide ? -0.12 : -0.30 * K, cap: wide ? 1.6 : 1.36 * K, color: UNITED_BLUE, weight: 700, spacing: 0.3, width: wide ? 14.4 : 10.1 * K });
    const e = a.d.paint.windows!.to;
    a.text(reg(a, united), { s: e - 2.9 * K, y: 0.76 * K, cap: 0.32 * K, color: '#14246e', weight: 700 }); a.flag(e - 1.0 * K, 0.76 * K, 0.6 * K);
  },
  fin(f) {
    const w = f.g.createLinearGradient(0, 0, 0, 9.5);
    w.addColorStop(0, '#1c5fae'); w.addColorStop(0.2, '#0d3290'); w.addColorStop(0.55, '#0b2472'); w.addColorStop(1, '#0f3c9c');
    f.fill(w);
    // part of a globe: bright fields between curved lines that spread out from the pole
    f.local(0.30, 0.0, (g) => {
      const R = 5.15, px = 0.1, py = 3.9;
      g.beginPath(); g.arc(0.35, 0.1, R, 0, 7); g.strokeStyle = '#ffffff'; g.lineWidth = 0.16; g.stroke();
      g.save(); g.beginPath(); g.arc(0.35, 0.1, R - 0.1, 0, 7); g.clip();
      g.fillStyle = '#0f3796'; g.fillRect(-9, -9, 18, 18);
      const radii = [0.35, 0.95, 1.7, 2.65, 3.8, 5.2, 6.9, 8.9];
      for (let i = 0; i < radii.length - 1; i++) for (let k = 0; k < 40; k++) {
        const a0 = (k / 40) * 2 * Math.PI, a1 = a0 + ((2 * Math.PI) / 40) * 0.56, r0 = radii[i]! + 0.09 + i * 0.04, r1 = radii[i + 1]! - 0.09 - i * 0.04;
        g.beginPath(); g.arc(px, -py + 0, r0, a0, a1); g.arc(px, -py + 0, r1, a1, a0, true); g.closePath(); g.fillStyle = i < 2 ? '#8cc8ea' : '#62aedd'; g.fill();
      }
      g.restore();
    });
  },
};

const NAVY = '#0a1838', DELTA_RED = '#bd1026', DEEP_RED = '#7e0e22';
const delta: Livery = {
  base: '#eeede9', shine: 70, engine: '#0b1a42', tip: '#0b1a40', ridge: NAVY, registration: { a321: 'N572DT', b738: 'N372DA', b763: 'N1604R' },
  body(a) {
    const { K, L } = a;
    a.below(NAVY, wave(L, K, [[0.055, -2.1], [0.10, -1.66], [0.45, -1.56], [0.62, -1.42], [0.70, -1.46], [0.785, -2.1]]));
    const s = a.d.paint.doors[0]!.s + 1.15 * K, y = 0.80 * K, h = 0.60 * K;
    // the widget: a triangle folded from four pieces
    a.area(DELTA_RED, [[s, y], [s + 0.55 * K, y + h], [s + 0.55 * K, y + h * 0.42]]); a.area(DEEP_RED, [[s + 0.55 * K, y + h], [s + 1.1 * K, y], [s + 0.55 * K, y + h * 0.42]]);
    a.area(DEEP_RED, [[s + 0.12 * K, y], [s + 0.55 * K, y + h * 0.34], [s + 0.98 * K, y], [s + 0.55 * K, y + h * 0.12]]);
    a.text('DELTA', { s: s + 1.6 * K, y, cap: h, color: '#15295b', weight: 600, spacing: 0.4, width: 4.35 * K });
    const e = a.d.paint.windows!.to;
    a.flag(e - 3.0 * K, 0.80 * K, 0.72 * K); a.text(reg(a, delta), { s: e - 2.0 * K, y: 0.80 * K, cap: 0.30 * K, color: '#15295b', weight: 700 });
  },
  fin(f) {
    f.fill(NAVY);
    f.area(DELTA_RED, [[0.03, 0.72], [1, 0.72], [1, 0.57], [0.62, 0.40], [0.05, 0.56]]);
    f.area(DEEP_RED, [[0.05, 0.56], [0.62, 0.40], [0.76, 0], [0.60, 0], [0.08, 0.42]]);
    f.area(DELTA_RED, [[1, 0.47], [0.80, 0.34], [0.93, 0.2], [1, 0.24]]);
    f.area(DEEP_RED, [[0.80, 0.34], [0.93, 0.2], [1, 0.24], [1, 0], [0.86, 0]]);
  },
};

const HEART_BLUE = '#0b2bb4', HEART_RED = '#d5101d', HEART_YELLOW = '#ffb20a', HEART_WHITE = '#eef0f2';
/** Southwest's paint since 2014. The bands sweep up from the belly into the fin; measured on photographs of N7201S and N8989L. */
const southwest: Livery = {
  base: HEART_BLUE, shine: 70, engine: HEART_BLUE, tip: HEART_YELLOW, blade: '#c9cdd2', outline: 'rgba(238,240,242,0.92)', ridge: [[0, HEART_BLUE], [0.44, HEART_WHITE], [0.51, HEART_YELLOW]],
  registration: { b37m: 'N7203U', b38m: 'N8989L' }, engineText: [['Southwest', HEART_WHITE], ['♥', '#e8412c'], ['com', HEART_WHITE]],
  tipBands: (c, up) => { const a = up - 0.1 - 0.78 * c, b = up - 0.52 * c; return Math.abs(a) < 0.018 || Math.abs(b) < 0.018 || c < 0.035 ? HEART_WHITE : a > 0 ? HEART_YELLOW : b > 0 ? HEART_RED : HEART_BLUE; },
  body(a) {
    const f = a.d.fin[0]![0], { top, bottom, mid } = a.d.body;
    // each edge as metres from the root of the fin and height; the painter wants the angle from the top
    const edge = (pts: readonly Pt[], back: number): Pt[] => {
      const out: Pt[] = pts.map(([q, y]) => { const s = f + q + back, m = mid(s), r = y > m ? (y - m) / (top(s) - m) : (y - m) / (m - bottom(s)); return [Math.acos(Math.max(-1, Math.min(1, r))) / Math.PI, s] as const; });
      return [[0, out[0]![1] + (out[0]![1] - out[1]![1]) * 0.6], ...out.filter(([t]) => t > 0.01 && t < 0.985), [1, out[out.length - 1]![1]]];
    };
    const A: Pt[] = [[0.35, 1.72], [-0.35, 1.05], [-1.05, 0.38], [-2.2, -0.70], [-3.5, -1.50], [-5.2, -1.97]], B: Pt[] = [[2.5, 1.72], [1.95, 0.95], [1.05, 0.05], [-0.3, -0.85], [-1.7, -1.55], [-3.1, -1.97]], C: Pt[] = [[5.45, 1.55], [4.85, 0.95], [3.75, -0.05], [2.95, -0.60], [2.0, -1.15], [1.2, -1.6]];
    for (const [pts, color] of [[A, HEART_YELLOW], [B, HEART_RED], [C, HEART_BLUE]] as const) { a.aft(HEART_WHITE, edge(pts, -0.1)); a.aft(color, edge(pts, 0.12)); }
    a.text('Southwest', { s: a.d.paint.doors[0]!.s + 1.55, y: 0.0, cap: 1.3, color: HEART_WHITE, weight: 900, spacing: -0.02, width: a.L > 37 ? 10.0 : 8.9 });
    a.text(reg(a, southwest), { s: f - 0.42, y: -0.12, cap: 0.25, color: '#0a1f6e', weight: 700 }); a.flag(f + 0.5, 0.62, 0.6);
  },
  fin(f) {
    f.fill(HEART_RED);
    f.area(HEART_WHITE, [[-0.1, -0.1], [0.25, -0.1], [0.29, 0.25], [0.47, 0.51], [0.80, 1.02], [-0.1, 1.1]]);
    f.area(HEART_YELLOW, [[-0.1, -0.1], [0.17, -0.1], [0.22, 0.25], [0.385, 0.51], [0.60, 1.02], [-0.1, 1.1]]);
    f.area(HEART_WHITE, [[0.80, -0.1], [1.1, 0.36], [1.1, -0.1]]); f.area(HEART_BLUE, [[0.875, -0.1], [1.1, 0.26], [1.1, -0.1]]);
  },
};

const CATHAY = '#04605e', CATHAY_BAND = '#c3d5d4', CATHAY_WHITE = '#f5f6f4';
/** The brushwing: a bird's wing drawn with one stroke of a brush. Measured on a photograph of B-KQI, in hundredths of its size from the tip of the beak, backwards and up. */
const BRUSHWING: readonly Pt[] = [
  [0, 0], [1.2, 0.6], [7, 1.3], [15, 3.5], [23, 7], [31, 11.8], [36, 17.2], [40.5, 22.8], [44, 27.2], [47.2, 33.2], [49.2, 36], [50.8, 38.7], [52.6, 43.2], [54.1, 46], [55.1, 44.4], [55, 39],
  [54.5, 35], [52.5, 28], [49.2, 19.2], [44, 10], [38.2, 2], [33, -3.3], [27.5, -7], [35, -12], [43.2, -17.1], [42.8, -19.2], [32, -15.2], [22, -11.6], [12, -7.2], [5, -3.6], [0.8, -1.2],
];
/** The gaps between the hairs of the brush: beginning, middle and end of each. */
const HAIRS: readonly (readonly [Pt, Pt, Pt])[] = [
  [[32, 11.8], [35.5, 15.5], [38.4, 20.4]], [[34.2, 12.8], [38.8, 19], [42.4, 25.4]], [[36.2, 14], [42, 22.5], [45.8, 30.6]], [[38.2, 15.2], [44.8, 25.5], [48.4, 35]], [[40.2, 16.5], [47, 28.5], [50.1, 37.7]],
  [[42.3, 17.7], [49.2, 31.5], [51.8, 41.4]], [[44.4, 18.8], [51.3, 34], [53.4, 45]], [[46.5, 19.5], [53.2, 35], [54.7, 45.6]], [[47.8, 16.5], [52.6, 26], [55, 38]],
];
/** Draws it with its beak at `s`, `y`; `k` is metres per hundredth. */
function brushwing(shape: (color: string, pts: readonly Pt[]) => void, s: number, y: number, k: number, ink: string, ground: string) {
  const at = ([a, b]: Pt): Pt => [s + a * k, y + b * k];
  shape(ink, BRUSHWING.map(at));
  for (const [a, b, c] of HAIRS) {
    // a gap that opens towards the ends of the hairs
    const line = Array.from({ length: 9 }, (_, i): Pt => { const t = i / 8, p = (1 - t) ** 2, q = 2 * t * (1 - t), r = t * t; return [a[0] * p + b[0] * q + c[0] * r, a[1] * p + b[1] * q + c[1] * r]; });
    const side = (w: number) => line.map(([x, z], i): Pt => { const n = line[Math.min(8, i + 1)]!, m = line[Math.max(0, i - 1)]!, l = Math.hypot(n[0] - m[0], n[1] - m[1]), g = w * (0.17 + 0.2 * (i / 8)); return [x - ((n[1] - m[1]) / l) * g, z + ((n[0] - m[0]) / l) * g]; });
    shape(ground, [...side(1), ...side(-1).reverse()].map(at));
  }
}
/** Cathay Pacific's paint since November 2015: white above, a pale grey-green band, and the brushwing on nose and tail. */
const cathay: Livery = {
  base: CATHAY_WHITE, shine: 68, engine: CATHAY_BAND, tip: '#d7dbdd', outline: 'rgba(96,104,108,0.75)', registration: { b77w: 'B-KPZ' },
  body(a) {
    a.below(CATHAY_BAND, [[0, 0], [a.L, 0]]); a.below('#e9ebe8', [[0, -1.72], [a.L, -1.72]]);
    brushwing((c, p) => a.area(c, p), 3.72, -0.60, 0.0326, CATHAY, '#eaf0ee');
    a.text('CATHAY PACIFIC', { s: 8.2, y: 0.84, cap: 0.98, color: '#034f4e', weight: 700, font: '"Palatino Linotype", "Book Antiqua", Palatino, Optima, serif', spacing: 0.04, width: 12.75 });
    // the house flag and name of Swire, the owner, above the last windows, and the registration below them
    for (const side of [-1, 1] as const) {
      const from = 56.35, s = side < 0 ? from : from + 1.55, y = 0.93, h = 0.36, w = 0.62, box = (c: string, p: readonly Pt[]) => a.area(c, p, side);
      box('#c8102e', [[s, y], [s, y + h], [s + w * 0.5, y + h / 2]]); box('#c8102e', [[s + w, y], [s + w, y + h], [s + w * 0.5, y + h / 2]]); box('#1b2a55', [[s + w * 0.44, y - 0.02], [s + w * 0.56, y - 0.02], [s + w * 0.56, y + h + 0.02], [s + w * 0.44, y + h + 0.02]]);
      a.text([['S', '#4a4f55'], ['WIRE', '#4a4f55']], { s: side < 0 ? from + 0.78 : from, y: y + 0.03, cap: 0.27, color: '#4a4f55', weight: 400, font: 'Georgia, serif', width: 1.38, side });
    }
    a.text(reg(a, cathay), { s: 56.75, y: -0.62, cap: 0.33, color: '#20262b', weight: 600, spacing: 0.08 });
  },
  fin(f) {
    // a little lighter in front, darker towards the rudder
    const w = f.g.createLinearGradient(f.along(61), 0, f.along(72.5), 0); w.addColorStop(0, '#066a66'); w.addColorStop(0.55, CATHAY); w.addColorStop(1, '#063f47');
    f.fill(w);
    brushwing((c, p) => f.shape(c, p), 64.06, 5.52, 0.125, '#f7f8f6', '#05545a');
  },
};

const PURPLE = '#2f1258', ORANGE = '#f04a00', FEDEX_FONT = '"Arial Black", Arial, sans-serif';
const fedex: Livery = {
  base: '#f3f3f4', shine: 72, engine: '#e6e7e9', tip: '#c4c8cc', registration: { b763f: 'N110FE' },
  body(a) {
    a.aft(PURPLE, [[0, 45.6], [0.36, 44.8], [0.57, 43.5], [0.85, 41.4], [1, 40.8]]);
    a.text([['Fed', PURPLE], ['Ex', ORANGE]], { s: 7.7, y: -0.5, cap: 2.6, color: PURPLE, weight: 900, font: FEDEX_FONT, spacing: -0.075, width: 9.6 });
    a.text('Express', { s: 13.4, y: -1.42, cap: 0.66, color: '#3a3648', weight: 400, width: 4.2 });
    a.text('The World On Time', { s: 1.9, y: -0.95, cap: 0.2, color: '#5b5966', weight: 400, italic: true });
    a.text(reg(a, fedex), { s: 40.2, y: 0.95, cap: 0.36, color: '#3a3a40', weight: 700 });
  },
  fin(f) {
    f.fill(PURPLE);
    f.local(0.5, 0.36, (g) => {
      g.font = `900 100px ${FEDEX_FONT}`; (g as unknown as { letterSpacing: string }).letterSpacing = '-7.5px'; g.textBaseline = 'middle';
      const a = g.measureText('Fed').width, w = a + g.measureText('Ex').width, k = 3.9 / w;
      g.scale(k, k); g.fillStyle = '#ffffff'; g.fillText('Fed', -w / 2, 0); g.fillStyle = ORANGE; g.fillText('Ex', -w / 2 + a, 0);
    });
  },
};

const BROWN = '#271710', GOLD = '#e8930c';
const ups: Livery = {
  base: '#f4f4f2', shine: 72, engine: '#dedfdf', tip: '#eeeeec', registration: { b763fw: 'N354UP' },
  body(a) {
    const edge: Pt[] = [[0, 28.5], [0.25, 32], [0.37, 37.4], [0.5, 40.8], [0.65, 43.2], [0.82, 44.3], [1, 44.7]];
    a.aft(GOLD, edge.map(([t, s], i) => [t, s - [0.1, 0.35, 0.65, 0.95, 1.25, 1.6, 1.7][i]!] as const));
    a.aft(BROWN, edge);
    a.text('Worldwide Services', { s: 12.6, y: 0.95, cap: 0.86, color: BROWN, weight: 600, width: 10.2 });
    a.text(reg(a, ups), { s: 45.2, y: 0.95, cap: 0.36, color: '#e9e4df', weight: 700 });
  },
  fin(f) {
    f.fill(BROWN);
    f.local(0.45, 0.33, (g) => {
      // the shield, with a sweep across its top
      const shield = () => { g.beginPath(); g.moveTo(-1.6, -1.55); g.bezierCurveTo(-0.7, -2.1, 0.7, -2.1, 1.6, -1.55); g.lineTo(1.6, 0.35); g.bezierCurveTo(1.55, 1.35, 0.7, 1.75, 0, 2.15); g.bezierCurveTo(-0.7, 1.75, -1.55, 1.35, -1.6, 0.35); g.closePath(); };
      shield(); g.fillStyle = GOLD; g.fill();
      g.save(); g.scale(0.87, 0.87); shield(); g.fillStyle = BROWN; g.fill(); g.clip();
      g.beginPath(); g.moveTo(-1.7, -0.75); g.bezierCurveTo(-0.6, -1.55, 0.9, -1.55, 1.7, -1.2); g.lineTo(1.7, -2.4); g.lineTo(-1.7, -2.4); g.closePath(); g.fillStyle = GOLD; g.fill(); g.restore();
      g.scale(0.0195, 0.0195); g.font = '800 100px "Trebuchet MS", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; (g as unknown as { letterSpacing: string }).letterSpacing = '-6px'; g.fillStyle = GOLD; g.fillText('ups', -3, 38);
    });
  },
};

export const LIVERIES: Record<LiveryId, Livery> = { american, united, delta, fedex, ups, southwest, cathay };

import * as THREE from 'three';
import type { Plane } from '../sim/plane';
import type { LiveryId } from '../sim/specs';

/** Colour by which each airline is known, for the card and the labels. */
export const BRAND: Record<LiveryId, string> = { american: '#3f9de0', united: '#4a78e0', delta: '#e0314a', fedex: '#ff7a1a', ups: '#ffb81c', southwest: '#ffd966', cathay: '#35b8a6' };

/** Labels with flight numbers above the aircraft, for views in which they are small. A click chooses the aircraft. */
export class Tags {
  private readonly list: { el: HTMLButtonElement; plane: Plane | null }[] = [];
  constructor(root: HTMLElement, count: number, choose: (p: Plane) => void) {
    for (let i = 0; i < count; i++) {
      const el = document.createElement('button'), item = { el, plane: null as Plane | null };
      el.type = 'button'; el.tabIndex = -1; el.hidden = true; el.addEventListener('click', () => { if (item.plane) choose(item.plane); }); root.append(el); this.list.push(item);
    }
  }
  update(on: boolean, planes: readonly Plane[], cam: THREE.PerspectiveCamera, where: (p: Plane) => { x: number; y: number; z: number }, wide: number, high: number) {
    this.list.forEach((t, i) => {
      const p = on ? planes[i] : undefined; let show = false;
      if (p && p.phase !== 'gone') {
        const w = where(p); V.set(w.x, w.y + 15, w.z).project(cam);
        show = V.z < 1 && Math.abs(V.x) < 0.98 && Math.abs(V.y) < 0.96;
        if (show) {
          if (t.plane !== p || t.el.textContent !== p.flight) { t.plane = p; t.el.textContent = p.flight; t.el.style.setProperty('--airline', BRAND[p.livery]); t.el.setAttribute('aria-label', `Follow ${p.flight}`); }
          t.el.style.transform = `translate(${Math.round((V.x * 0.5 + 0.5) * wide)}px, ${Math.round((0.5 - V.y * 0.5) * high - 32)}px)`;
        }
      }
      if (t.el.hidden === show) t.el.hidden = !show;
    });
  }
}
const V = new THREE.Vector3();
/** The aircraft under the mouse, if any. */
export function planeAt(x: number, y: number, planes: readonly Plane[], cam: THREE.PerspectiveCamera, where: (p: Plane) => { x: number; y: number; z: number }, wide: number, high: number): Plane | null {
  let best: Plane | null = null, least = Infinity;
  const pixel = (2 * Math.tan((cam.fov * Math.PI) / 360)) / high;
  for (const p of planes) {
    const w = where(p); V.set(w.x, w.y + 6, w.z); const far = V.distanceTo(cam.position); V.project(cam); if (V.z > 1) continue;
    const d = Math.hypot((V.x * 0.5 + 0.5) * wide - x, (0.5 - V.y * 0.5) * high - y), reach = Math.max(26, (p.spec.length * 0.42) / (far * pixel));
    if (d < reach && d < least) { best = p; least = d; }
  }
  return best;
}

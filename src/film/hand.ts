/**
 * The hand at the control panel in the film with sound: it moves the mouse, presses the real buttons, holds keys and turns the wheel,
 * all at given moments. The page reacts exactly as it does to a viewer.
 */
export interface Act {
  /** Seconds since the scene began. */
  at: number;
  /** Name of a button in the bar, or of an entry in the scenario menu. */
  press?: string;
  /** A key, held for some seconds. */
  key?: string; hold?: number;
  /** The mouse wheel over the picture: below 0 zooms in. Spread over `hold` seconds. */
  wheel?: number;
}
export interface Pointer { x: number; y: number; /** Seconds since the last press of the mouse button. */ pressed: number; /** The key held down now. */ key: string | null }

const ease = (k: number) => { const t = Math.min(1, Math.max(0, k)); return t * t * t * (t * (t * 6 - 15) + 10); };
/** Seconds the mouse takes to a button, how long it rests there before the press, and after it. */
const WAY = 0.75, BEFORE = 0.16, AFTER = 0.3;

export class Hand {
  private done = 0; private from: [number, number]; private free = 0; private pressedAt = -Infinity;
  private held: { key: string; until: number } | null = null; private turning: { per: number; until: number } | null = null; private t = 0;
  private readonly acts: readonly Act[];
  constructor(acts: readonly Act[], start: readonly [number, number] = [0.6, 0.52]) { this.acts = acts; this.from = [innerWidth * start[0], innerHeight * start[1]]; }

  private find(name: string): HTMLElement | undefined {
    const visible = (e: HTMLElement) => e.getClientRects().length > 0;
    return [...document.querySelectorAll<HTMLElement>('#scenes button')].find((b) => visible(b) && b.querySelector('b')?.textContent === name) ?? [...document.querySelectorAll<HTMLElement>('#bar button')].find((b) => b.getAttribute('aria-label') === name);
  }
  private centre(name: string): [number, number] | null { const r = this.find(name)?.getBoundingClientRect(); return r ? [r.left + Math.min(r.width / 2, 120), r.top + r.height * 0.55] : null; }

  /** Does what is due at `t`. To be called once for every picture, before time moves on. */
  act(t: number) {
    const passed = t - this.t; this.t = t;
    const key = (type: 'keydown' | 'keyup', k: string) => dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true }));
    if (this.held && t >= this.held.until) { key('keyup', this.held.key); this.held = null; }
    if (this.turning) { document.querySelector('#view')!.dispatchEvent(new WheelEvent('wheel', { deltaY: this.turning.per * passed, cancelable: true })); if (t >= this.turning.until) this.turning = null; }
    for (let a = this.acts[this.done]; a && t >= a.at - 1e-6; a = this.acts[++this.done]) {
      if (a.key) { key('keydown', a.key); this.held = { key: a.key, until: t + (a.hold ?? 0.1) }; }
      if (a.wheel) this.turning = { per: a.wheel / (a.hold ?? 1), until: t + (a.hold ?? 1) };
      if (!a.press) continue;
      const b = this.find(a.press); if (!b) throw new Error(`there is no button "${a.press}"`);
      this.from = this.centre(a.press)!; this.free = t + AFTER; this.pressedAt = t; b.click();
    }
    if (this.moving(t)) dispatchEvent(new PointerEvent('pointermove'));
  }
  private get next() { return this.acts.slice(this.done).find((a) => a.press); }
  private begin(a: Act) { return Math.max(this.free, a.at - BEFORE - WAY); }
  private moving(t: number) { const a = this.next; return (!!a && t >= this.begin(a) - 0.25) || t - this.pressedAt < 0.4; }
  /** Where the mouse is. */
  pointer(t: number): Pointer {
    const a = this.next, to = a && this.centre(a.press!), rest = { pressed: t - this.pressedAt, key: this.held?.key ?? null };
    if (!a || !to) return { x: this.from[0], y: this.from[1], ...rest };
    const b = this.begin(a), k = ease((t - b) / Math.max(0.2, a.at - BEFORE - b)), dx = to[0] - this.from[0], dy = to[1] - this.from[1], bow = Math.sin(k * Math.PI) * 0.05; // nobody moves in a straight line
    return { x: this.from[0] + dx * k - dy * bow, y: this.from[1] + dy * k + dx * bow, ...rest };
  }
}

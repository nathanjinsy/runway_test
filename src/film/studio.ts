import type * as THREE from 'three';
import type { Cameras } from '../view/cameras';
import type { Pipeline } from '../view/pipeline';
import type { TrafficView } from '../view/traffic';
import type { World } from '../world/world';
import { FPS, Recorder, download, fileName, videoFile, type Lens } from './recorder';

/** The parts of the live demo the studio borrows while it works. */
export interface Borrowed {
  world: World; pipe: Pipeline; camera: THREE.PerspectiveCamera; canvas: HTMLCanvasElement; view: TrafficView; cameras: Cameras;
  /** Changes the size of the picture, not of the window. */
  resize(w: number, h: number): void;
  /** Leaves the present picture on the screen while the canvas is used for something else. */
  freeze(): void;
  /** The live picture stops, and goes on. */
  begin(): void; end(): void;
}
const LENGTHS = [5, 10, 20, 30] as const;
/** Largest photo, and the size of a film. */
const PHOTO = [3840, 2160] as const, FILM = [1920, 1080] as const;

/** "about 6 minutes" */
export const roughly = (seconds: number) => (seconds < 50 ? `about ${Math.max(5, Math.ceil(seconds / 10) * 10)} seconds` : seconds < 90 ? 'about a minute' : `about ${Math.round(seconds / 60)} minutes`);

/** Takes photos and makes films of what the viewer sees, in full quality. Both are saved in the Downloads folder. */
export class Studio {
  /** Nothing else may touch the airport meanwhile. */
  busy = false;
  /** For checks: other sizes and fewer renders than usual. */
  test: { photo?: readonly [number, number]; film?: readonly [number, number]; samples?: number } = {};
  /** The last file, for checks. */
  last: { name: string; blob: Blob } | null = null;
  private stopped: 'keep' | 'drop' | null = null;
  /** Seconds one frame of film takes on this PC; a first guess until it has been measured. */
  private pace = 1.2;
  private readonly recorder: Recorder;
  private timer = 0;

  constructor(private readonly s: Borrowed, private readonly panel: HTMLElement) { this.recorder = new Recorder(s.world, s.pipe, s.camera); }

  /** What a photographer would set: the aircraft sharp, things far in front of it and behind it a little soft. */
  private lens(): Lens {
    const { cameras: c, camera, view } = this.s, p = c.plane, close = c.kind === 'follow' || c.kind === 'runway' || c.kind === 'gate' || c.kind === 'tower';
    if (!p || !close) return { aperture: 0, distance: 100 };
    const w = view.where(p), f = p.spec.wheelbase * 0.45;
    return { aperture: c.kind === 'tower' ? 0.05 : c.kind === 'runway' ? 0.03 : 0.02, distance: Math.max(8, Math.hypot(w.x + Math.cos(w.heading) * f - camera.position.x, w.y + 6 - camera.position.y, w.z + Math.sin(w.heading) * f - camera.position.z)) };
  }

  async photo() {
    if (this.busy) return;
    this.start(); this.say('Taking the photo'); const { s } = this;
    s.freeze();
    try {
      const [most, high] = this.test.photo ?? PHOTO, shape = s.canvas.clientWidth / s.canvas.clientHeight, h = Math.min(high, Math.round(most / shape)) & ~1, w = Math.round(h * shape) & ~1;
      s.resize(w, h);
      s.pipe.progress = (k) => this.bar(k);
      await this.recorder.photo(this.lens(), this.test.samples ?? 48);
      const blob = await new Promise<Blob | null>((ok) => s.canvas.toBlob(ok, 'image/jpeg', 0.95));
      if (!blob) throw new Error('the picture could not be saved');
      this.keep(blob, fileName('Airport photo', 'jpg')); this.done(`Photo saved in Downloads, ${w} × ${h} pixels`);
    } catch (e) { this.done(`No photo: ${why(e)}`); } finally { this.finish(); }
  }

  /** Asks how long the film should be. */
  ask() {
    if (this.busy) return;
    if (!this.panel.hidden && this.panel.dataset.asks) { this.close(); return; }
    this.say('Film what this camera sees'); this.panel.dataset.asks = '1';
    this.note(`Every picture is drawn in full quality, which takes time: 10 seconds of film need ${roughly(10 * FPS * this.pace)}.`);
    this.buttons(...LENGTHS.map((n) => [`${n} seconds`, () => { void this.film(n); }] as const), ['Not now', () => this.close()]);
    this.panel.querySelector('button')!.focus();
  }

  async film(seconds: number) {
    if (this.busy) return;
    this.start(); const { s } = this, total = Math.round(seconds * FPS), quiet = s.cameras.onCut;
    let awake: { release(): Promise<void> } | null = null;
    try {
      this.say('Making the film'); this.buttons(['Stop and keep it', () => { this.stopped = 'keep'; }], ['Throw it away', () => { this.stopped = 'drop'; }]);
      s.freeze(); s.resize(...(this.test.film ?? FILM));
      s.cameras.onCut = () => this.recorder.cut();
      this.recorder.cut();
      awake = await (navigator as { wakeLock?: { request(k: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen').catch(() => null) ?? null;
      const file = await videoFile(s.canvas, 14e6); let n = 0; const t0 = performance.now();
      s.pipe.progress = null;
      while (n < total && !this.stopped) {
        await this.recorder.frame(s.view, (dt) => s.cameras.update(dt), () => this.lens(), this.test.samples ?? 32);
        await file.add(); n++;
        if (n === 1) document.body.classList.add('filming'); // from now on the canvas shows the film itself
        this.pace = (performance.now() - t0) / 1000 / n;
        this.bar(n / total); this.note(`${(n / FPS).toFixed(1)} of ${seconds} seconds. ${n > 3 ? `Ready in ${roughly((total - n) * this.pace)}` : 'Measuring how long it takes'}.`);
      }
      if (this.stopped === 'drop' || !n) { await file.cancel(); this.done('Film thrown away'); } else { const blob = await file.finish(); this.keep(blob, fileName('Airport film', 'mp4')); this.done(`Film saved in Downloads: ${file.seconds.toFixed(0)} seconds, ${(blob.size / 1e6).toFixed(0)} MB`); }
    } catch (e) { this.done(`No film: ${why(e)}`); } finally { s.cameras.onCut = quiet; await awake?.release().catch(() => {}); this.finish(); }
  }
  /** The Escape key: closes the question, or ends the film and keeps it. */
  escape() { if (this.busy) this.stopped ??= 'keep'; else this.close(); }

  private keep(blob: Blob, name: string) { this.last = { name, blob }; download(blob, name); }
  private start() { this.busy = true; this.stopped = null; clearTimeout(this.timer); document.body.classList.add('studio'); this.s.begin(); }
  private finish() { this.s.pipe.progress = null; this.busy = false; this.s.end(); document.body.classList.remove('studio', 'filming'); }

  // ---- the panel
  private row(name: string) { return this.panel.querySelector<HTMLElement>(`.${name}`)!; }
  private say(text: string) { clearTimeout(this.timer); this.panel.hidden = false; delete this.panel.dataset.asks; this.row('head').textContent = text; this.note(''); this.bar(null); this.buttons(); }
  private note(text: string) { const n = this.row('note'); if (n.textContent !== text) n.textContent = text; n.hidden = !text; }
  private bar(k: number | null) { const b = this.panel.querySelector('progress')!; b.hidden = k === null; if (k !== null) b.value = k; }
  private buttons(...list: (readonly [string, () => void])[]) { const r = this.row('choices'); r.hidden = !list.length; r.replaceChildren(...list.map(([label, run]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.addEventListener('click', run); return b; })); }
  private done(text: string) { this.say(text); this.timer = window.setTimeout(() => this.close(), 7000); }
  private close() { this.panel.hidden = true; delete this.panel.dataset.asks; }
}
const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

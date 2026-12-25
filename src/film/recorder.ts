import * as THREE from 'three';
import { DT } from '../sim/traffic';
import type { Pipeline } from '../view/pipeline';
import type { TrafficView } from '../view/traffic';
import type { World } from '../world/world';

/** How the lens is set: its opening in metres (0 keeps everything sharp) and the distance that is sharp. */
export interface Lens { aperture: number; distance: number }
/** One film frame is two simulation steps: during the first the shutter is closed, during the second it is open, as in a film camera. */
export const FPS = 30;
const OPEN = DT;

interface Pose { p: THREE.Vector3; q: THREE.Quaternion; fov: number; near: number }
const pose = (): Pose => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 30, near: 1 });

/** Makes film frames and photos in the best quality the airport can be drawn in. Slow: each picture is many renders. */
export class Recorder {
  private readonly a = pose(); private readonly b = pose();
  private cutNow = false;
  constructor(private readonly world: World, private readonly pipe: Pipeline, private readonly camera: THREE.PerspectiveCamera) {}

  /** The camera has jumped to another place: no blur from the old one to the new one, and the brightness adapts at once. */
  cut() { this.cutNow = true; this.pipe.cut(); }

  private grab(to: Pose) { const c = this.camera; to.p.copy(c.position); to.q.copy(c.quaternion); to.fov = c.fov; to.near = c.near; }
  private set(k: number) {
    const c = this.camera, { a, b } = this;
    c.position.lerpVectors(a.p, b.p, k); c.quaternion.slerpQuaternions(a.q, b.q, k); c.fov = a.fov + (b.fov - a.fov) * k; c.near = b.near;
    c.updateProjectionMatrix();
  }

  /** Moves everything on by one frame without drawing. `move` moves the camera by the given seconds. */
  step(view: TrafficView, move: (dt: number) => void) {
    view.tick(); move(DT); this.world.update(DT); this.grab(this.a);
    this.cutNow = false;
    view.tick(); move(DT); this.grab(this.b);
    if (this.cutNow) this.grab(this.a);
  }
  /** Draws the next frame of the film: 1/30 s, half of it exposed, or a share `open` of that half. */
  async frame(view: TrafficView, move: (dt: number) => void, lens: () => Lens, samples: number, open = 1) {
    this.step(view, move);
    const l = lens();
    await this.pipe.film(this.camera, { samples, aperture: l.aperture, focusDistance: l.distance, seconds: 1 / FPS, shutter: (t) => { view.glide(t * open); this.set(t * open); this.world.update(OPEN / samples); } });
    view.glide(1); this.set(1);
  }
  /** A single picture of the moment as it is; only fans and lamps move during the short exposure. */
  async photo(lens: Lens, samples: number) {
    this.pipe.cut();
    await this.pipe.film(this.camera, { samples, aperture: lens.aperture, focusDistance: lens.distance, seconds: 1 / FPS, shutter: () => this.world.update(1 / 160 / samples) });
  }
}

/** Collects frames from the canvas into an MP4 file, with the encoder built into the browser. */
export async function videoFile(canvas: HTMLCanvasElement, bitrate: number) {
  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality, getFirstEncodableVideoCodec } = await import('mediabunny');
  const quality = new Quality({ bitrate, bitrateMode: 'variable' }), size = { width: canvas.width, height: canvas.height };
  const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'av1', 'vp9'], { ...size, quality, frameRate: FPS });
  if (!codec) throw new Error('this browser cannot make videos');
  const target = new BufferTarget(), out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target }), source = new CanvasSource(canvas, { codec, quality, keyFrameInterval: 2, latencyMode: 'quality' });
  out.addVideoTrack(source, { frameRate: FPS });
  await out.start();
  let n = 0;
  return {
    codec,
    get seconds() { return n / FPS; },
    /** Takes what the canvas shows now; call it in the same moment the picture was drawn. */
    add: () => source.add(n++ / FPS, 1 / FPS),
    async finish() { await out.finalize(); return new Blob([target.buffer!], { type: 'video/mp4' }); },
    cancel: () => out.cancel(),
  };
}

/** Puts a file into the viewer's Downloads folder. */
export function download(file: Blob, name: string) {
  const a = document.createElement('a'), url = URL.createObjectURL(file);
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
/** Airport 2026-12-24 20.41.07.jpg */
export const fileName = (kind: string, end: string, now = new Date()) => { const two = (n: number) => String(n).padStart(2, '0'); return `${kind} ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}.${two(now.getMinutes())}.${two(now.getSeconds())}.${end}`; };

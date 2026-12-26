import * as THREE from 'three';

/**
 * Keeps the airport going when the graphics chip was reset, which its driver does now and then. Everything on the chip is lost then, so the page
 * starts again. Chrome and Edge refuse 3D for up to two minutes to a page that lost it twice in short order, so the new page may have to wait.
 */
const KEY = 'graphics lost', WINDOW = 10 * 60_000, LIMIT = 3, PATIENCE = 150_000;
/** When the graphics were lost during the last ten minutes. Kept for this tab only. */
const losses = (): number[] => { try { return (JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as number[]).filter((t) => Date.now() - t < WINDOW); } catch { return []; } };
const remember = (list: number[]) => { try { sessionStorage.setItem(KEY, JSON.stringify(list)); } catch { /* without a memory it starts again every time */ } };
const works = () => { const gl = document.createElement('canvas').getContext('webgl2'); return !!gl && !gl.isContextLost(); };
const never = () => new Promise<never>(() => {});

/** Makes the renderer. If the browser gives no 3D yet, says so and goes on as soon as it does. */
export async function createRenderer(options: THREE.WebGLRendererParameters & { canvas: HTMLCanvasElement }, tell: (s: string) => void): Promise<THREE.WebGLRenderer> {
  const lost = losses();
  if (lost.length >= LIMIT) { remember([]); tell('The graphics chip was reset several times. Close other programs that use it, then press F5.'); return never(); }
  options.canvas.addEventListener('webglcontextlost', () => { remember([...losses(), Date.now()]); location.reload(); });
  try { return new THREE.WebGLRenderer(options); } catch (e) { console.warn('No 3D yet:', e); }
  const since = performance.now(), why = lost.length ? 'The graphics chip was reset.' : 'The browser has no 3D graphics right now.';
  while (!works()) {
    tell(performance.now() - since < PATIENCE ? `${why} The airport starts by itself, in two minutes at most.` : `${why} Please close all windows of this browser, then open the airport again.`);
    await new Promise((r) => setTimeout(r, 2000));
  }
  location.reload(); // a clean start
  return never();
}

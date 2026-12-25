import { buildShapes, pack, paintFin, paintGrey, type PackedShapes } from './build';
import { LIVERIES, paintBody, setPaintSharpness, type LiveryId } from './livery';
import type { Picture } from './paint';
import { TYPES, type TypeId } from './types';

/** Builds and paints aircraft beside the page. Several of these run at once. */
export type Job =
  | { what: 'shapes'; type: TypeId; split: boolean }
  /** `relief` = false leaves out the pictures that are the same for all airlines. */
  | { what: 'body'; type: TypeId; livery: LiveryId; relief: boolean; sharpness: number }
  | { what: 'fin'; type: TypeId; livery: LiveryId }
  | { what: 'grey'; type: TypeId };
export type Pictures = Record<string, Picture>;
export type Done = { id: number; shapes?: PackedShapes; pictures?: Pictures; failed?: string };

/** The graphics chip counts rows from below, so they are put in that order here already. */
function pixels(c: OffscreenCanvas): Picture {
  const { width, height } = c, rows = c.getContext('2d')!.getImageData(0, 0, width, height).data, data = new Uint8Array(rows.length), one = width * 4;
  for (let y = 0; y < height; y++) data.set(rows.subarray(y * one, (y + 1) * one), (height - 1 - y) * one);
  return { data, width, height };
}

self.onmessage = ({ data: { id, job } }: MessageEvent<{ id: number; job: Job }>) => {
  const send = (m: Omit<Done, 'id'>, transfer: Transferable[] = []) => self.postMessage({ id, ...m }, { transfer });
  try {
    if (job.what === 'shapes') { const { packed, give } = pack(buildShapes(job.type, job.split)); send({ shapes: packed }, give); return; }
    const d = TYPES[job.type], canvases: Record<string, OffscreenCanvas> = {};
    if (job.what === 'body') { setPaintSharpness(job.sharpness); const m = paintBody(d, LIVERIES[job.livery], job.relief); canvases.color = m.color; if (job.relief) { canvases.orm = m.orm; canvases.bump = m.bump; } }
    else if (job.what === 'fin') Object.assign(canvases, paintFin(d, LIVERIES[job.livery]));
    else { const { wing, tail } = paintGrey(d); Object.assign(canvases, { wing: wing.color, wingOrm: wing.orm, tail: tail.color, tailOrm: tail.orm }); }
    const pictures = Object.fromEntries(Object.entries(canvases).map(([k, c]) => [k, pixels(c)] as const));
    send({ pictures }, Object.values(pictures).map((p) => p.data.buffer));
  } catch (e) { send({ failed: e instanceof Error ? e.message : String(e) }); }
};

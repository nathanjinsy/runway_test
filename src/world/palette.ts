import { Color } from 'three';

/** Ground and building colours. `sketch` leans on Nathan's pencils, `real` on photographs of airports. */
export interface Palette {
  grass: Color; grassDry: Color; island: Color; loopIsland: Color;
  runway: Color; shoulder: Color; concrete: Color; apron: Color; dark: Color; runup: Color;
  taxiLine: Color; standLine: Color; white: Color; chevron: Color;
  field: Color;
}
const c = (hex: string) => new Color().setStyle(hex);
export const PALETTES: Record<'real' | 'sketch', Palette> = {
  real: {
    grass: c('#55643f'), grassDry: c('#847d55'), island: c('#667a45'), loopIsland: c('#8a8b69'),
    runway: c('#67666a'), shoulder: c('#55555a'), concrete: c('#aca38a'), apron: c('#a59f8c'), dark: c('#4f4e53'), runup: c('#bdb295'),
    taxiLine: c('#ee8a1c'), standLine: c('#f2b92e'), white: c('#e6e6e2'), chevron: c('#e2b62a'),
    field: c('#5e6a42'),
  },
  sketch: {
    grass: c('#47805a'), grassDry: c('#719c70'), island: c('#9bb972'), loopIsland: c('#dcdcc8'),
    runway: c('#8f898f'), shoulder: c('#7d777f'), concrete: c('#ecdc98'), apron: c('#eee2b0'), dark: c('#6f6a74'), runup: c('#eedd8e'),
    taxiLine: c('#f5820f'), standLine: c('#f0c81e'), white: c('#f2f0ec'), chevron: c('#c9a800'),
    field: c('#628d66'),
  },
};

export function mixPalette(k: number): Palette {
  const out = {} as Palette;
  for (const key of Object.keys(PALETTES.real) as (keyof Palette)[]) out[key] = PALETTES.real[key].clone().lerp(PALETTES.sketch[key], k);
  return out;
}

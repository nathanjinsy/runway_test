/** What page and helper agree on; kept apart so that the helper does not have to load the 3D library. */
/** Layers of the photographed materials, in shader order. */
export const LAYERS = ['aerial_asphalt_01', 'asphalt_04', 'clean_asphalt', 'granular_concrete', 'concrete_floor_02', 'leafy_grass', 'rocky_terrain_02'] as const;
export const LAYER_SIZE = 1024, NOISE_SIZE = 512;
/** What the helper sends back. */
export type FromHelper = { noise: Uint8Array<ArrayBuffer> } | { col: Uint8Array<ArrayBuffer>; nor: Uint8Array<ArrayBuffer>; means: number[][] } | { failed: string };

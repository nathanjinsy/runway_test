import * as THREE from 'three';
import { atmospheric } from '../world/atmosphere';
import { lampMaterial } from '../world/lights';
import { COAT, COWL, foilsOf, unpack, type Detail, type MaterialName, type PackedShapes, type Shapes } from './build';
import type { Done, Job, Pictures } from './build.worker';
import { LIVERIES, type LiveryId } from './livery';
import { Paint, type Picture } from './paint';
import { TYPES, type AirlinerDef, type TypeId } from './types';

const rad = THREE.MathUtils.degToRad;

export interface AircraftPose {
  gear: number; flaps: number; spoilers: number; fan: number; steer: number; lights: number; landing: number; elevator: number; rudder: number; aileron: number;
  /** Thrust reversers open. */
  reverse: number;
  /** An engine that has failed: -1 = left, 1 = right. Its fan only turns with the wind, and its reverser stays shut. */
  failed?: -1 | 0 | 1;
  /** How far the main legs are pressed in; 0.6 is standing still. */
  squat: number;
  /** The nose leg carries no weight. */
  noseUp: number;
  /** Weight carried by the wings, which bends them up. */
  lift: number;
  /** White flashes at the wing tips, used on runways and in the air. */
  strobe: number;
}
export const PARKED: AircraftPose = { gear: 1, flaps: 0, spoilers: 0, fan: 0, steer: 0, lights: 1, landing: 0, elevator: 0, rudder: 0, aileron: 0, reverse: 0, squat: 0.6, noseUp: 0, lift: 0, strobe: 0 };
export type { Detail };

export interface Aircraft {
  def: AirlinerDef;
  livery: LiveryId;
  root: THREE.Group;
  /** Rolls and pitches about the main wheels. */
  body: THREE.Group;
  pose: AircraftPose;
  setPose(p: Partial<AircraftPose>): void;
  setDetail(d: Detail): void;
  /** While on, a near aircraft is drawn with the middle level of detail. */
  simplify(on: boolean): void;
  /** Turns fans and wheels and flashes the lights. `speed` is in metres per second over the ground, life size. */
  update(dt: number, speed: number): void;
  lamps: Record<string, THREE.IUniform>;
  /** Triangles at each level of detail. */
  triangles: readonly number[];
}

// ---------------------------------------------------------------- paint and materials

const plain = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) => atmospheric(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }), undefined, 'plain');
const glossy = (color: THREE.ColorRepresentation, roughness: number, map?: THREE.Texture) => atmospheric(new THREE.MeshPhysicalMaterial({ color: map ? '#ffffff' : color, roughness, clearcoat: 0.6, clearcoatRoughness: 0.05, ...(map ? { map } : {}) }), undefined, map ? 'paint4' : 'paint3');
/** `logo`: lit by the small lamps on the tailplane that show the airline's tail at night. */
const painted = (m: { color: THREE.Texture; orm: THREE.Texture }, extra: THREE.MeshPhysicalMaterialParameters = {}, logo = false) => atmospheric(new THREE.MeshPhysicalMaterial({
  map: m.color, roughnessMap: m.orm, metalnessMap: m.orm, roughness: 1, metalness: 1, clearcoat: 0.55, clearcoatRoughness: 0.06, ...extra,
}), logo ? (s) => {
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uInside;')
    .replace('#include <emissivemap_fragment>', '{ float up = fract(vMapUv.y * 2.0); totalEmissiveRadiance += diffuseColor.rgb * uInside.y * exp(-pow((up - 0.38) / 0.36, 2.0)); }');
} : undefined, logo ? 'fin' : 'paint2');
const makeCommon = () => ({
  chrome: plain('#d9dbdd', 0.16, 1, { side: THREE.DoubleSide }), hot: plain('#6e665e', 0.42, 0.95), cowl: glossy('#f1f2f3', 0.3), liner: plain('#9a9da1', 0.5, 0.3),
  fairing: plain('#b4b8bd', 0.38, 0.05, { side: THREE.DoubleSide }), dark: plain('#0b0c0e', 0.75, 0, { side: THREE.DoubleSide }), blade: plain('#2b2d31', 0.32, 0.55, { side: THREE.DoubleSide }), rubber: plain('#17171a', 0.88),
  gearPaint: plain('#d5d7d9', 0.4, 0.15), hub: plain('#b9bcc0', 0.38, 0.6), glass: plain('#dfe6ee', 0.05, 0, { transparent: true, opacity: 0.35 }),
});
let shared: ReturnType<typeof makeCommon> | undefined;

// ---------------------------------------------------------------- the helpers

/** A few helpers that share the work: whoever is free takes the next job. */
class Helpers {
  private readonly waiting: { id: number; job: Job }[] = []; private readonly asked = new Map<number, { ok: (d: Done) => void; no: (e: Error) => void }>();
  private readonly team: { helper: Worker; busy: boolean }[]; private next = 0;
  constructor(count: number) {
    this.team = Array.from({ length: count }, () => {
      const one = { helper: new Worker(new URL('./build.worker.ts', import.meta.url), { type: 'module' }), busy: false };
      one.helper.onmessage = ({ data }: MessageEvent<Done>) => { const a = this.asked.get(data.id)!; this.asked.delete(data.id); one.busy = false; this.share(); if (data.failed) a.no(new Error(`an aircraft: ${data.failed}`)); else a.ok(data); };
      one.helper.onerror = (e) => { for (const a of this.asked.values()) a.no(new Error(`an aircraft: ${e.message || 'the helper did not start'}`)); };
      return one;
    });
  }
  do(job: Job): Promise<Done> { return new Promise((ok, no) => { const id = this.next++; this.asked.set(id, { ok, no }); this.waiting.push({ id, job }); this.share(); }); }
  private share() { for (const one of this.team) if (!one.busy && this.waiting.length) { one.busy = true; one.helper.postMessage(this.waiting.shift()!); } }
  end() { for (const { helper } of this.team) helper.terminate(); }
}

/** One type in one livery. All aircraft of that kind share its shapes. */
type Kit = Shapes;
const kits = new Map<string, Kit>();
/** The 737 of some airlines has wing tips with a second, lower blade. */
const splitOf = (type: TypeId, id: LiveryId) => !!LIVERIES[id].split && type === 'b738';
/** Both forms of the freighter have the wings of the 767, and every 737 MAX has the wings and the fin of the 737-800. */
const MAX: ReadonlySet<TypeId> = new Set(['b37m', 'b38m', 'b39m']);
const greyOf = (type: TypeId): TypeId => (type === 'b763fw' ? 'b763' : MAX.has(type) ? 'b738' : type), finOf = (type: TypeId): TypeId => (MAX.has(type) ? 'b738' : type);

/** Small pictures that few airlines have: writing on the engines, coloured wing tips, and a ridge in several colours. */
function picture(w: number, h: number, draw: (g: OffscreenCanvasRenderingContext2D) => void): THREE.Texture {
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d')!; draw(g);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const engineMap = (color: string, words: readonly (readonly [string, string])[]) => picture(1536, 1024, (g) => {
  g.fillStyle = color; g.fillRect(0, 0, 1536, 1024); g.font = '900 100px "Segoe UI", Arial, sans-serif'; g.textBaseline = 'middle';
  // 2.6 m of writing on a cover of 3.7 m; both sides of the engine read from left to right
  const wide = words.reduce((s, [t]) => s + g.measureText(t).width, 0), long = (2.55 / COWL) * 1536, from = (0.66 / COWL) * 1536;
  for (const side of [-1, 1]) {
    g.save(); g.translate(side < 0 ? from : from + long, side < 0 ? 1024 * 0.735 : 1024 * 0.265); if (side > 0) g.rotate(Math.PI); g.scale(long / wide, (long / wide) * 0.84);
    let x = 0; for (const [t, ink] of words) { g.fillStyle = ink; g.fillText(t, x, 0); x += g.measureText(t).width; } g.restore();
  }
});
/** `at` gives the colour for a place on the raised wing tip: along the chord from front to rear, and from its root to its end, 0 to 1. */
function tipMap(type: TypeId, at: (chord: number, up: number) => string): THREE.Texture {
  // the tips are painted as seen from above, on the map of the wing: 4 m long and 2 m wide around the tip, repeated for the lower side
  const d = TYPES[type], { wing } = foilsOf(d), [wx, ww, wh] = d.maps.wing, first = d.wing.stations.length - 1, n = 256, end = wing.sections[wing.n]!.le, z0 = 16.2, x0 = end[0] - 1.1, span = wing.sections.slice(first).map((s) => s.le[2]);
  const t = picture(n, n, (g) => { for (let j = 0; j < n; j++) {
    const z = z0 + (2 * (j + 0.5)) / n; let i = 0; while (i < span.length - 2 && span[i + 1]! < z) i++;
    const k = Math.min(1, Math.max(0, i + (z - span[i]!) / (span[i + 1]! - span[i]!)) / (span.length - 1)), s = wing.at(Math.min(wing.n - 1e-6, first + k * (span.length - 1)));
    for (let q = 0; q < n; q++) { const x = x0 + (4 * (q + 0.5)) / n; g.fillStyle = at(Math.min(1, Math.max(0, (s.le[0] - x) / s.chord)), k); g.fillRect(q, n - 1 - j, 1, 1); }
  } });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(ww / 4, (wh * 2) / 2); t.offset.set((wx - x0) / 4, -z0 / 2); return t;
}
const ridgeMap = (stops: readonly (readonly [number, string])[]) => picture(256, 4, (g) => stops.forEach(([from, c]) => { g.fillStyle = c; g.fillRect(from * 256, 0, 256, 4); }));

/**
 * Has all kinds of aircraft built and painted beside the page. Returns, for each kind, a promise that is kept when `createAirliner`
 * can make it. `sharpness` is the number of texture pixels per drawing unit: enough for the live view; pictures and films ask for more.
 */
export function prepareAircraft(kinds: readonly (readonly [TypeId, LiveryId])[], sharpness: number): Promise<void>[] {
  const helpers = new Helpers(Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 4) / 2)))), jobs = new Map<string, Promise<Done>>();
  const once = (key: string, job: () => Job) => jobs.get(key) ?? jobs.set(key, helpers.do(job())).get(key)!;
  // the long jobs first, so that no helper is left with one at the end
  for (const [type, id] of kinds) once(`shapes ${type} ${splitOf(type, id)}`, () => ({ what: 'shapes', type, split: splitOf(type, id) }));
  const first = new Map<TypeId, LiveryId>(); for (const [type, id] of kinds) if (!first.has(type)) first.set(type, id);
  const wanted = kinds.map(([type, id]) => {
    const body = (t: TypeId, l: LiveryId) => once(`body ${t} ${l}`, () => ({ what: 'body', type: t, livery: l, relief: first.get(t) === l, sharpness }));
    // windows and panel lines are the same in every livery, so they are painted only once per type
    return Promise.all([once(`shapes ${type} ${splitOf(type, id)}`, () => ({ what: 'shapes', type, split: splitOf(type, id) })), body(type, id), body(type, first.get(type)!), once(`fin ${finOf(type)} ${id}`, () => ({ what: 'fin', type: finOf(type), livery: id })), once(`grey ${greyOf(type)}`, () => ({ what: 'grey', type: greyOf(type) }))]);
  });
  const all = wanted.map(async (w, i) => { const [type, id] = kinds[i]!, [shapes, body, relief, fin, grey] = await w; assemble(type, id, shapes.shapes!, { ...relief.pictures!, color: body.pictures!.color! }, fin.pictures!, grey.pictures!); });
  void Promise.allSettled(all).then(() => helpers.end());
  return all;
}

/** All the paint, and which of it each kind of aircraft wears. */
export const paint = new Paint();
const worn = new Map<string, Set<THREE.Texture>>();
/** The textures of one kind of aircraft. */
export const paintOf = (type: TypeId, livery: LiveryId): Iterable<THREE.Texture> => worn.get(`${type} ${livery}`) ?? [];
const greys = new Map<TypeId, { wing: THREE.Material; tail: THREE.Material }>(), forms = new Map<PackedShapes, { shapes: Shapes; coat: Coat }>();
/** Materials that differ between airlines; all shapes of a type are shared. */
type Coat = Record<(typeof COAT)[number], THREE.Material>;

function assemble(type: TypeId, id: LiveryId, packed: PackedShapes, body: Pictures, fin: Pictures, grey: Pictures) {
  const l = LIVERIES[id], key = `${type} ${id}`, mine = new Set<THREE.Texture>(); worn.set(key, mine);
  const texture = (p: Picture, srgb: boolean, aniso?: number) => { const t = paint.texture(p, srgb, aniso); mine.add(t); return t; };
  const orm = texture(body.orm!, false), flat = (color: Picture, o: Picture) => ({ color: texture(color, true), orm: texture(o, false) });
  const wing = flat(grey.wing!, grey.wingOrm!), tail = flat(grey.tail!, grey.tailOrm!);
  const skin = atmospheric(new THREE.MeshPhysicalMaterial({
    map: texture(body.color!, true, 16), roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1, bumpMap: texture(body.bump!, false), bumpScale: 1.1, clearcoat: 1, clearcoatRoughness: 0.04,
  }), (s) => {
    // red in the second texture marks windows with a lit cabin behind them
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uInside;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1.0, 0.80, 0.52) * texture2D(roughnessMap, vRoughnessMapUv).r * uInside.x;');
  }, 'skin');
  const coat: Coat = { skin, fin: painted(flat(fin.color!, fin.orm!), {}, true), nacelle: glossy(l.engine, 0.3, l.engineText && engineMap(l.engine, l.engineText)), tip: glossy(l.tip, 0.32, l.tipBands && tipMap(type, l.tipBands)), blade2: glossy(l.blade ?? l.tip, 0.32), ridge: typeof l.ridge === 'object' ? glossy(l.base, 0.3, ridgeMap(l.ridge)) : glossy(l.ridge ?? l.base, 0.3) };
  const known = forms.get(packed);
  if (known) {
    // same shapes, other paint
    const swap = new Map(COAT.map((k) => [known.coat[k], coat[k]]));
    kits.set(key, { ...known.shapes, levels: known.shapes.levels.map((q) => { const c = q.clone(true); c.traverse((o) => { if (o instanceof THREE.Mesh) o.material = swap.get(o.material as THREE.Material) ?? o.material; }); return c; }) });
    return;
  }
  let parts = greys.get(greyOf(type));
  if (!parts) greys.set(greyOf(type), parts = { wing: painted(wing, { clearcoat: 0.25, clearcoatRoughness: 0.18 }), tail: painted(tail, { clearcoat: 0.35 }) });
  const all: Record<MaterialName, THREE.Material> = { ...(shared ??= makeCommon()), ...coat, ...parts }, shapes = unpack(packed, (n) => all[n]);
  forms.set(packed, { shapes, coat }); kits.set(key, shapes);
}
// ---------------------------------------------------------------- one aircraft

type Parts = Map<string, THREE.Object3D>;
const shift = new THREE.Vector3();

export function createAirliner(type: TypeId, livery: LiveryId): Aircraft {
  const d = TYPES[type], kit = kits.get(`${type} ${livery}`), k = d.paint.k, root = new THREE.Group(), body = new THREE.Group();
  if (!kit) throw new Error(`${type} ${livery} is not prepared`);
  root.add(body);
  const levels: { group: THREE.Group; parts: Parts; list: [string, THREE.Object3D][] }[] = kit.levels.map((l) => {
    const group = l.clone(true), parts: Parts = new Map();
    group.traverse((o) => { if (o.name) parts.set(o.name, o); });
    return { group, parts, list: [...parts] };
  });
  const lamps: Record<string, THREE.IUniform> = { uLamp: { value: 1 }, uPxScale: { value: 1 }, uLanding: { value: 0 }, uStrobe: { value: 0 }, uBeacon: { value: 0 }, uFlex: { value: 0 } };
  const lm = lampMaterial(lamps);
  // landing lights shine forwards, along the aircraft's own axis
  lm.vertexShader = lm.vertexShader.replace('attribute vec3 aCol;', 'uniform float uLanding, uStrobe, uBeacon, uFlex; attribute vec3 aCol;')
    .replace('vec4 w = modelMatrix * vec4(position, 1.0);', 'vec4 w = modelMatrix * vec4(position + vec3(0.0, uFlex * max(0.0, abs(position.z) - 2.0), 0.0), 1.0);')
    .replace('float face = aDir == 0.0 ? 1.0 : smoothstep(-0.02, 0.45, -to.x * aDir);', 'float face = aDir < 1.0 ? 1.0 : aDir > 3.5 ? uBeacon : aDir > 2.5 ? uStrobe : uLanding * pow(max(dot(to, normalize(mat3(modelMatrix) * vec3(1.0, -0.05, 0.0))), 0.0), 14.0);');
  const points = new THREE.Points(kit.lamps, lm);
  points.frustumCulled = false; points.renderOrder = 31; points.userData.lamps = true;
  body.add(points);

  const pose: AircraftPose = { ...PARKED };
  let detail: Detail = 0; const spin = { '1': 0, '-1': 0 }, reverse = (side: number) => (pose.failed === side ? 0 : pose.reverse); let roll = 0, clock = Math.random() * 3;
  const turn = (o: THREE.Object3D, name: string, angle: number) => o.quaternion.setFromAxisAngle(kit.hinges[name]!.axis, angle);
  const moveTo = (o: THREE.Object3D, name: string, x: number, y: number, z = 0) => o.position.copy(kit.hinges[name]!.home).add(shift.set(x, y, z));
  const legLift = () => (0.6 - pose.squat) * d.gear.travel;

  const apply = (level: Detail = detail) => {
    const p = pose, lift = legLift(), up = 1 - p.gear, doors = Math.min(1, Math.max(0, Math.min(p.gear, up) * 7));
    const tilt = d.gear.tilt ?? -0.2, hang = Math.min(1, Math.max(0, lift / (0.6 * d.gear.travel)));
    const sweep = Math.tan(rad(d.wing.sweep)), bend = rad(-0.5 + (d.wing.flex + 0.5) * p.lift);
    body.position.y = lift;
    for (const [name, o] of levels[level]!.list) {
      const [what, which, last] = name.split(' '), side = Number(last ?? which);
      switch (what) {
        case 'wing': o.rotation.x = -side * bend; break;
        case 'flap': turn(o, name, p.flaps * rad(35)); moveTo(o, name, -0.62 * k * p.flaps, -0.13 * k * p.flaps); break;
        case 'slat': { const e = Math.min(1, p.flaps * 1.6); turn(o, name, -e * 0.38); moveTo(o, name, 0.24 * k * e, -0.17 * k * e, 0.24 * k * e * sweep * side * 0.6); break; }
        case 'spoiler': turn(o, name, -p.spoilers * rad(which === '0' ? 50 : 46) - (which === '1' ? Math.max(0, p.aileron * side) * 0.12 : 0)); break;
        case 'bay': o.visible = (which === 'reverser' ? reverse(side) : p.spoilers) > 0.03; break;
        case 'aileron': turn(o, name, side * p.aileron * 0.35 + p.flaps * 0.08); break;
        case 'elevator': turn(o, name, -p.elevator * 0.4); break;
        case 'rudder': turn(o, name, p.rudder * 0.4); break;
        case 'fan': o.rotation.x = spin[side > 0 ? '1' : '-1']; break;
        case 'reverser': o.position.x = -0.78 * reverse(side); break;
        case 'gear': o.visible = p.gear > 0.02; o.rotation.set(side * up * 1.5, 0, side === 0 ? up * 1.75 : 0); break;
        case 'steer': o.rotation.y = p.steer; break;
        // the wheels stay on the ground while the body sinks onto the legs
        case 'strut': o.position.y = side === 0 ? -0.2 * p.noseUp - lift * (1 - p.noseUp) : hang * Math.abs(tilt) * d.gear.bogie / 2 - lift; break;
        // the wheels of one leg hang askew in the air, and the lowest of them touch the ground first
        case 'bogie': o.rotation.z = tilt * hang; break;
        case 'roll': o.rotation.z = -roll / (which === 'nose' ? d.gear.noseRadius : d.gear.radius); break;
        case 'door': o.rotation.x = side * doors * 1.35; break;
        case 'flush': o.visible = p.gear < 0.3; break;
        case 'well': o.visible = side === 0 ? p.gear > 0.02 : doors > 0.02; break;
        default: break;
      }
    }
    lamps.uLamp!.value = p.lights; lamps.uLanding!.value = p.landing; lamps.uFlex!.value = Math.tan(bend);
  };
  // only the level in use is part of the scene; the others would cost time even when hidden
  const setDetail = (q: Detail) => { if (q === detail && levels[q]!.group.parent) return; detail = q; levels.forEach((l, i) => { l.group.visible = true; if (i === q) body.add(l.group); else l.group.removeFromParent(); }); apply(); };
  setDetail(0);
  return {
    def: d, livery, root, body, pose, lamps, triangles: kit.triangles, setDetail,
    simplify(on) {
      if (detail) return;
      const [fine, simple] = [levels[0]!.group, levels[1]!.group]; fine.visible = !on; simple.visible = on;
      if (on) { if (!simple.parent) body.add(simple); apply(1); simple.updateMatrixWorld(true); }
    },
    setPose(p) { Object.assign(pose, p); apply(); },
    update(dt, speed) {
      for (const s of ['1', '-1'] as const) spin[s] += (pose.failed === Number(s) ? Math.min(0.14, speed / 460) : pose.fan) * dt * 60; roll += speed * dt; clock += dt;
      const parts = levels[detail]!.parts;
      for (const s of ['1', '-1'] as const) { const f = parts.get(`fan ${s}`); if (f) f.rotation.x = spin[s]; }
      if (pose.gear > 0.02 && detail === 0) for (const [name, o] of levels[0]!.list) if (name.startsWith('roll')) o.rotation.z = -roll / (name === 'roll nose' ? d.gear.noseRadius : d.gear.radius);
      // a red blink every second, and a white double flash
      const running = pose.lights > 0.5 ? 1 : 0, b = clock % 1.05, w = (clock + 0.4) % 1.3;
      lamps.uBeacon!.value = running * (b < 0.12 ? 1 : 0); lamps.uStrobe!.value = pose.strobe * (w < 0.05 || (w > 0.13 && w < 0.18) ? 1 : 0);
    },
  };
}

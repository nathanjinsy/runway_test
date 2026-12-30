import * as THREE from 'three';
import { Atmosphere, TIMES, shared, type TimeName, type TimeOfDay } from './atmosphere';
import { airfield } from './airfield';
import { createBuildings } from './buildings';
import { cityGlow, createCountry } from './country';
import { bakeFlood, streetLamps } from './flood';
import { MovingLights, townLights } from './night';
import { Smoke } from './smoke';
import { Heat } from './heat';
import { Vapour, contrails } from './trails';
import { View } from './view';
import { Life, parkCars } from './life';
import { createGrass } from './grass';
import { createGround } from './ground';
import { createLights } from './lights';
import { createTugs, type Tugs } from './tugs';
import { ALL_STANDS } from '../sim/routes';
import { Crew } from '../sim/crew';
import { defineBridges, drawCrews } from './crews';
import { Fleet, partsMaterial, setGlow } from './parts';
import { defineRescue } from './rescue';
import { defineRoad, defineVehicles } from './vehicles';
import { defineYard, parkYard } from './yard';
import { createMarkings } from './markings';
import { mixPalette } from './palette';
import { createHills, createTrees, treePhotos } from './scenery';
import { bakeGroundOcclusion } from '../view/occlusion';
import type { Stage } from '../view/pipeline';
import { createAirliner, paint, paintOf, prepareAircraft, type Aircraft, type AircraftPose, type Detail } from '../aircraft/airliner';
import type { LiveryId } from '../aircraft/livery';
import type { TypeId } from '../aircraft/types';
import { STANDS } from '../sim/layout';
import { SPECS, type Spec } from '../sim/specs';

/** Aircraft are drawn slightly larger than life so they read well from above. */
export const PLANE_SCALE = 1.25;
/** Every kind of aircraft at this airport; built once at start-up. */
const KINDS: readonly (readonly [TypeId, LiveryId])[] = [
  ['a321', 'american'], ['b738', 'american'], ['b763', 'united'], ['b788', 'american'], ['a321', 'united'], ['b738', 'united'],
  ['a321', 'delta'], ['b738', 'delta'], ['b763', 'delta'], ['b763f', 'fedex'], ['b763fw', 'ups'],
  ['b37m', 'southwest'], ['b38m', 'southwest'], ['b38m', 'american'], ['b38m', 'united'], ['b39m', 'united'],
  ['b77w', 'cathay'], ['b77w', 'united'], ['b77w', 'american'],
];
/** UPS flies the freighter with raised wing tips, FedEx without. */
export const modelOf = (type: Spec['id'], livery: LiveryId): TypeId => (type === 'b763f' && livery === 'ups' ? 'b763fw' : type);
const SHADES: readonly TypeId[] = ['a321', 'b738', 'b763', 'b788', 'b37m', 'b38m', 'b39m', 'b77w'];
/** Circles along a landing light: metres ahead, and radius. */
const REACH = [[100, 135], [320, 320], [660, 690]] as const;
const shadeColumn = (id: TypeId) => Math.max(0, SHADES.indexOf(id.slice(0, 4) as TypeId));

export interface Placed { craft: Aircraft; /** Heading in radians, 0 = to the right, growing clockwise from above. */ heading: number; /** Metres per second over the ground, for the wheels. */ speed: number }
/** A ground vehicle whose lamps are on: where it is, which way it points, and how far its ends are from its origin. */
export interface Lit { x: number; z: number; heading: number; front: number; back: number; /** Amber flashing lamp on the roof: ahead of the origin, height, and how far to the right. */ beacon?: readonly [ahead: number, up: number, right?: number]; /** Red lamps on the roof that take turns, for fire trucks. */ red?: readonly (readonly [ahead: number, up: number, right: number])[]; moving: boolean }
export interface World {
  tugs: Tugs;
  smoke: Smoke;
  vapour: Vapour;
  /** How wet the ground is, 0 to 1. */
  damp: number;
  /** Ground vehicles with their lamps on; filled anew for every picture. */
  lit: Lit[];
  /** Which hold lines show red lamps. */
  setHolds(red: readonly boolean[]): void;
  /** Fetches the sky photo of a time of day, unless it is here already. */
  ready(name: TimeName): Promise<void>;
  /** Ground vehicles, people and jet bridges. */
  fleet: Fleet;
  stage: Stage;
  planes: Placed[];
  setTime(name: TimeName): TimeOfDay;
  /** Which way traffic moves: 1 = left to right. The windsocks point the other way. */
  setWind(dir: 1 | -1): void;
  setSketchColours(k: number): void;
  /** Chooses which kind of aircraft stands in place i. */
  setModel(i: number, type: TypeId, livery: LiveryId): void;
  /** Puts aircraft i on the ground plan. y is the height of the main wheels. */
  place(i: number, x: number, z: number, heading: number, y?: number, pitch?: number, roll?: number, pose?: Partial<AircraftPose>): void;
  hide(i: number): void;
  /** Makes sure that so many aircraft can be shown at once. */
  room(count: number): void;
  /** Puts all aircraft but the first at the gates, nose towards the terminal. */
  parkSpares(): void;
  /** Thinnest a painted line may look, in pixels. `bold`, from 0 to 1, keeps far lines at full strength, as on the drawing. */
  setLineWeight(px: number, bold?: number | boolean): void;
  /** Sends a little more of the paint of aircraft that have not been seen yet. */
  paintMore(): void;
  update(dt: number): void;
}

/** `meanwhile` is called while the page would otherwise wait for its helpers. */
export async function createWorld(renderer: THREE.WebGLRenderer, base: string, planeCount: number, progress: (s: string, done: number) => void, first: TimeName, sharpness: number, meanwhile: () => void): Promise<World> {
  const crafts = prepareAircraft(KINDS, sharpness); for (const c of crafts) c.catch(() => {}); // failures show up below, where they are awaited
  const scene = new THREE.Scene();
  const atmosphere = new Atmosphere(renderer, scene);
  // the photos are fetched and unpacked beside all the building, which goes on without them
  progress('Laying out the country', 0.08);
  const sky = atmosphere.load(base, first), treeParts = treePhotos(base), ground = createGround(renderer, base), photos = Promise.all([sky.light, sky.photo, treeParts.info, treeParts.picture.ready, ground.ready]); photos.catch(() => {});
  const breath = () => new Promise((r) => setTimeout(r, 0));
  await breath();
  const country = createCountry(ground.uniforms), life = new Life(country);
  progress('Building the airport', 0.2);
  await breath();
  const marks = createMarkings(ground.noise);
  const lights = createLights();
  const buildings = createBuildings(ground.noise), field = airfield(buildings.solids, buildings.signs);
  streetLamps(buildings.solids);
  buildings.finish();
  bakeFlood();
  const town = townLights(country.lamps), moving = new MovingLights(), smoke = new Smoke(ground.noise), vapour = new Vapour(), heat = new Heat(ground.noise), dome = atmosphere.dome.material.uniforms;
  const high = contrails(dome.uSky as { value: THREE.Texture | null }, { uK: dome.uK!, uV: dome.uV!, uTurn: dome.uTurn! });
  const hills = createHills(), grass = createGrass(ground.uniforms);
  const tugs = createTugs(ALL_STANDS.length, PLANE_SCALE);
  const vehicles = partsMaterial(), fleet = new Fleet(vehicles), parked = new Fleet(vehicles), cars = new Fleet(vehicles);
  defineRoad(parked, { car: 900, suv: 700, truck: 60 });
  defineRoad(cars, { car: 700, suv: 500, truck: 160, bus: 8, van: 16, tractor: 6 });
  parkCars(parked); parkYard(parked);
  defineVehicles(fleet, STANDS.length);
  defineBridges(fleet, STANDS.length); defineRescue(fleet); defineYard(fleet);
  drawCrews(fleet, STANDS.map((s) => new Crew(s, SPECS[s.kind === 'cargo' ? 'b763f' : 'a321'])), 1, 0, new Map());
  const trees = createTrees(await treeParts.info, treeParts.picture.texture, country.trees, country.blocks);
  scene.add(ground.mesh, marks.mesh, lights.group, buildings.group, hills, country.group, trees.mesh, trees.shadows, field.group, tugs.group, fleet.group, parked.group, cars.group, grass.mesh, town.points, moving.group, smoke.mesh, vapour.mesh, high.group);
  // near things first: what they hide is then never worked out. Aircraft come before all of these (airliner.ts), the country after
  for (const [group, order] of [[fleet.group, -3], [tugs.group, -3], [buildings.group, -2], [parked.group, -1], [cars.group, -1]] as const) group.traverse((o) => { if (o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent && !o.renderOrder) o.renderOrder = order; });
  // The shaders take long to compile, but the graphics driver does several side by side, and beside the work here. So they are all asked for
  // as soon as possible. They depend on the light, and on drawing into a picture instead of straight to the screen.
  await sky.light; atmosphere.set(TIMES[first]);
  const eye = new THREE.PerspectiveCamera(), somewhere = new THREE.WebGLRenderTarget(1, 1);
  const compile = (o: THREE.Object3D) => { const before = renderer.getRenderTarget(); renderer.setRenderTarget(somewhere); renderer.compile(o, eye, scene); renderer.setRenderTarget(before); };
  compile(scene); compile(heat.scene);
  // the helpers still need a while for the aircraft: time for everything that does without them
  const g = ground.uniforms, rect = [-1290, -1050, 770, -470] as const, still: THREE.Mesh[] = [];
  g.uAO!.value = bakeGroundOcclusion(renderer, buildings.group, rect, 2048, 576, 60);
  g.uAORect!.value.set(rect[0], rect[1], 1 / (rect[2] - rect[0]), 1 / (rect[3] - rect[1]));
  g.uAOOn!.value = 1;
  buildings.group.traverse((o) => { if (o instanceof THREE.Mesh && o.castShadow) still.push(o); });
  atmosphere.bakeStill(renderer, buildings.group, still);
  await breath();
  meanwhile();
  await breath();
  // finished aircraft that are not in use wait here, by kind
  const spare = new Map<string, Aircraft[]>(), made: Aircraft[] = [];
  const take = (type: TypeId, livery: LiveryId): Aircraft => {
    const key = `${type} ${livery}`, ready = spare.get(key)?.pop();
    if (ready) { scene.add(ready.root); return ready; }
    const craft = createAirliner(type, livery);
    craft.root.scale.setScalar(PLANE_SCALE);
    craft.root.visible = false;
    scene.add(craft.root);
    made.push(craft);
    stage?.pixelScaled.push(craft.lamps);
    return craft;
  };
  const giveBack = (c: Aircraft) => { c.root.visible = false; c.root.removeFromParent(); const key = `${c.def.id} ${c.livery}`; (spare.get(key) ?? spare.set(key, []).get(key)!).push(c); };
  let stage: Stage | undefined;
  const models: Aircraft[] = [], painted = new Set<string>();
  /** An aircraft that is about to be seen needs its paint. */
  const dress = ({ def, livery }: Aircraft) => { const key = `${def.id} ${livery}`; if (!painted.has(key)) { painted.add(key); paint.finish(renderer, paintOf(def.id, livery)); } };
  for (const [i, [type, livery]] of KINDS.entries()) {
    progress(`Building the aircraft, ${i + 1} of ${KINDS.length}`, 0.4 + (0.35 * i) / KINDS.length);
    // while the helpers are still at it, the paint of those that are finished can go ahead
    let here = false; void crafts[i]!.finally(() => { here = true; }).catch(() => {});
    do await breath(); while (!here && paint.more(renderer, 4e6));
    await crafts[i];
    const m = take(type, livery); models.push(m); compile(m.root);
  }
  somewhere.dispose();
  progress('Drawing the shadows', 0.8);
  await breath();
  // contact shadows of all shapes of aircraft, side by side in one texture
  const planeShade = new THREE.WebGLRenderTarget(512 * SHADES.length, 512, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false });
  SHADES.map((id) => models.find((m) => m.def.id === id)!).forEach((m, column) => {
    const h = m.def.shade / 2, hidden: THREE.Object3D[] = [];
    m.root.scale.setScalar(1);
    m.root.visible = true;
    m.setDetail(1); // fine enough for a soft shadow
    m.root.updateMatrixWorld(true);
    m.root.traverse((o) => { if (o.userData.lamps && o.visible) { o.visible = false; hidden.push(o); } });
    bakeGroundOcclusion(renderer, m.root, [-h, -h, h, h], 512, 512, 18, { target: planeShade, column });
    for (const o of hidden) o.visible = true;
    m.setDetail(0); m.root.scale.setScalar(PLANE_SCALE);
    m.root.visible = false;
  });
  g.uPlaneAO!.value = planeShade.texture; g.uPlaneKinds!.value = SHADES.length;
  for (const m of models) giveBack(m);
  const planes: Placed[] = Array.from({ length: planeCount }, () => ({ craft: take('a321', 'american'), heading: 0, speed: 0 }));

  const setSketchColours = (k: number) => { const p = mixPalette(k); ground.setPalette(p); marks.setPalette(p); };
  setSketchColours(0);
  const fixtures: THREE.Object3D[] = [];
  lights.group.traverse((o) => { if (o.userData.fixture) fixtures.push(o); });
  stage = {
    scene, atmosphere, ground, still, heat,
    notReflected: [ground.mesh, marks.mesh, atmosphere.dome, trees.mesh, trees.shadows, hills, country.group, parked.group, cars.group, grass.mesh, town.points, moving.group, smoke.mesh, vapour.mesh, high.group],
    small: [fleet.group, tugs.group],
    pixelScaled: [marks.uniforms, lights.uniforms, town.uniforms, moving.uniforms, ...made.map((c) => c.lamps)],
    focus: { center: new THREE.Vector3(), radius: 100, height: 40 },
    chooseDetail(cam, pixel, film) {
      const near = film ? 14 : 60, least = film ? 0.4 : 1.2;
      // lamp housings are too small to be seen from high up
      const small = 0.5 / (Math.max(1, cam.position.y) * pixel) > 1; for (const o of fixtures) o.visible = small;
      grass.update(cam.position, clock, wind);
      moving.clear(); cars.clear(); view.aim(cam);
      life.draw(cars, moving.on ? moving : null, clock, cam.position, view, 5.5 / (pixel * least), 9000, 420); cars.show(cam.position, pixel, near, least);
      if (moving.on) {
        for (const v of world.lit) {
          if (v.moving) moving.vehicle(cam.position, v.x, v.z, v.heading, v.front, v.back, 700);
          v.red?.forEach(([ahead, up, right], n) => {
            const c = Math.cos(v.heading), s = Math.sin(v.heading), x = v.x + c * ahead - s * right, z = v.z + s * ahead + c * right; if ((clock * 2.6 + v.x * 0.002) % 1 < 0.5 !== (n % 2 === 0)) return;
            moving.lamp(x, up, z, 1, 0.05, 0.03, 4.5); if (n < 2) moving.pool(x, z, 0, 22, 0.026, 0.0016, 0.0012, true);
          });
          if (v.beacon) { const [ahead, up, right = 0] = v.beacon, x = v.x + Math.cos(v.heading) * ahead - Math.sin(v.heading) * right, z = v.z + Math.sin(v.heading) * ahead + Math.cos(v.heading) * right, on = Math.max(0, Math.sin(clock * 9 + v.x)) ** 6; moving.lamp(x, up, z, 1, 0.42, 0.03, 0.15 + 3 * on); moving.pool(x, z, 0, 9, 0.05 * on, 0.021 * on, 0.002 * on, true); }
        }
      }
      moving.show();
      fleet.show(cam.position, pixel, near, least, view);
      // parked cars only need another look when the camera has moved or turned
      if (cam.position.distanceTo(looked.at) > 6 || cam.quaternion.angleTo(looked.way) > 0.02 || Math.abs(pixel / looked.pixel - 1) > 0.05 || looked.film !== film) { looked.at.copy(cam.position); looked.way.copy(cam.quaternion); looked.pixel = pixel; looked.film = film; parked.show(cam.position, pixel, near, least, view); }
      for (const { craft } of planes) {
        if (!craft.root.visible) continue;
        // length on the screen in pixels; a little slack keeps an aircraft from switching back and forth
        const size = (craft.def.body.length * PLANE_SCALE) / (Math.max(1, cam.position.distanceTo(craft.root.position)) * pixel), [near, middle] = film ? [150, 40] : [330, 85];
        const now = detailOf.get(craft) ?? 0, slack = (level: number) => (now <= level ? 0.9 : 1.1);
        const next: Detail = size > near * slack(0) ? 0 : size > middle * slack(1) ? 1 : 2;
        detailOf.set(craft, next);
        craft.setDetail(next);
      }
    },
    gather(cam) {
      // the ground looks through these lists for every pixel, so only what reaches into the picture goes in
      view.aim(cam);
      let shades = 0, beams = 0;
      const { uBeam, uBeamK, uBeamN } = shared, most = uBeam.value.length;
      // with more aircraft than places in the lists, the nearest ones come first
      if (planes.length > most) for (const a of around) a.far = a.shade + a.beam + a.nose > 0 ? Math.hypot(a.x - cam.position.x, a.z - cam.position.z) : Infinity;
      for (const a of planes.length > most ? [...around].sort((p, q) => p.far - q.far) : around) {
        if (shades === most || beams === most) break;
        const { x, z, dx, dz, beam, nose, y, shade, size, column } = a;
        if (shade > 0.002 && view.sees(x, z, size * 0.71 + 14)) { slots[shades]!.set(x, z, dx, dz); ks[shades++]!.set(shade, size, column); }
        // the light widens on its way: three circles cover it
        if (beam + nose > 0 && REACH.some(([far, r]) => view.sees(x + dx * far, z + dz * far, r))) { uBeam.value[beams]!.set(x, z, dx, dz); uBeamK.value[beams++]!.set(beam, nose, y); }
      }
      g.uPlaneN!.value = shades; uBeamN.value = beams;
    },
    mirrored(on) { for (const p of planes) if (p.craft.root.visible) p.craft.simplify(on); },
  };
  const detailOf = new Map<Aircraft, Detail>(), looked = { at: new THREE.Vector3(1e9, 0, 0), way: new THREE.Quaternion(), pixel: 1, film: false };
  let clock = 0, wind = 1, way = 1;
  const view = new View(), around = planes.map(() => ({ x: 0, z: 0, dx: 1, dz: 0, beam: 0, nose: 0, y: 0, shade: 0, size: 0, column: 0, far: 0 }));
  const holds = lights.uniforms.uHold!.value as number[], red = holds.map(() => 1);
  const slots = g.uPlane!.value as THREE.Vector4[], ks = g.uPlaneK!.value as THREE.Vector3[];
  const world: World = {
    stage, planes, tugs, fleet, setSketchColours, lit: [], smoke, vapour, damp: 0,
    setHolds(list) { list.forEach((r, i) => { red[i] = r ? 1 : 0; }); },
    ready: (name) => atmosphere.fetch(name),
    setTime(name) {
      const t = TIMES[name];
      atmosphere.set(t);
      g.uWet!.value = t.wet; marks.uniforms.uWet!.value = t.wet;
      world.damp = t.wet; high.set(name === 'day' ? 0.85 : name === 'sunset' ? 0.5 : name === 'dusk' ? 0.45 : 0.3, name === 'day');
      setGlow(t.glow); cityGlow.value = t.city;
      buildings.setIndoor(t.indoor);
      trees.setSun(t.treeShade);
      town.setStrength(t.town); moving.on = t.town > 0; moving.uniforms.uLamp!.value = t.town;
      atmosphere.bakeStill(renderer, buildings.group, still);
      return t;
    },
    setModel(i, type, livery) {
      const p = planes[i]!;
      if (p.craft.def.id === type && p.craft.livery === livery) return;
      giveBack(p.craft);
      p.craft = take(type, livery);
    },
    place(i, x, z, heading, y = 0, pitch = 0, roll = 0, pose = {}) {
      const p = planes[i]!;
      dress(p.craft); p.heading = heading;
      p.craft.root.position.set(x, y, z);
      p.craft.root.rotation.y = -heading;
      p.craft.body.rotation.set(roll, 0, pitch, 'ZXY');
      p.craft.setPose(pose);
      p.craft.root.visible = true;
      {
        const q = p.craft.pose, near = Math.min(1, q.landing * 4);
        Object.assign(around[i]!, { x, z, dx: Math.cos(heading), dz: Math.sin(heading), beam: q.landing > 0.3 ? 70000 * q.landing : 0, nose: 6000 * near * q.gear, y, shade: Math.exp(-y / 5), size: p.craft.def.shade * PLANE_SCALE, column: shadeColumn(p.craft.def.id) });
      }
    },
    parkSpares() {
      const gates = STANDS.filter((s) => s.kind === 'passenger');
      planes.forEach((p, i) => { p.speed = 0; world.setModel(i, 'a321', 'american'); if (i > 0) { if (gates[i - 1]) parkAt(world, i, gates[i - 1]!.x, gates[i - 1]!.stopZ); else world.hide(i); } });
    },
    hide(i) { planes[i]!.craft.root.visible = false; Object.assign(around[i]!, { beam: 0, nose: 0, shade: 0 }); },
    room(count) { while (planes.length < count) { planes.push({ craft: take('a321', 'american'), heading: 0, speed: 0 }); around.push({ x: 0, z: 0, dx: 1, dz: 0, beam: 0, nose: 0, y: 0, shade: 0, size: 0, column: 0, far: 0 }); } },
    setLineWeight(px, bold = 0) { marks.uniforms.uMinPx!.value = px; marks.uniforms.uFade!.value = 0.32 - 0.28 * Number(bold); },
    setWind(dir) { wind = dir; },
    paintMore() { paint.more(renderer); },
    update(dt) {
      clock += dt; shared.uTime.value = clock; field.update(dt, wind); high.update(clock);
      // lamps for the direction in use fade over; stop bars switch quickly
      way += Math.max(-0.5 * dt, Math.min(0.5 * dt, wind - way)); lights.uniforms.uWay!.value = way;
      for (let i = 0; i < holds.length; i++) holds[i]! += (red[i]! - holds[i]!) * Math.min(1, dt * 7);
      for (const p of planes) p.craft.update(dt, p.speed / PLANE_SCALE);
    },
  };
  await photos;
  // what never moves needs no new position for every picture
  for (const o of [ground.mesh, marks.mesh, lights.group, buildings.group, hills, country.group, trees.mesh, trees.shadows, fleet.group, parked.group, cars.group]) o.traverse((c) => { c.updateMatrix(); c.matrixAutoUpdate = false; });
  return world;
}

/** Stands an aircraft with its nose wheel on the stop line of a gate. */
export function parkAt(w: World, i: number, x: number, stopZ: number): void {
  const { main, nose } = w.planes[i]!.craft.def;
  w.place(i, x, stopZ + (main - nose) * PLANE_SCALE, -Math.PI / 2, 0, 0, 0, { gear: 1, flaps: 0, lights: 0.4, landing: 0, fan: 0 });
}

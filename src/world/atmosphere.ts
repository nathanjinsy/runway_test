import * as THREE from 'three';
import { loadPicture } from './photos';
import { plain } from '../view/occlusion';

/** One time of day: which sky photo, how it is turned, and the light that goes with it. */
export interface TimeOfDay {
  sky: TimeName;
  /** Direction towards the sun: compass angle in degrees (0 = right, 90 = towards the viewer, 180 = left) and height. */
  sunAzimuth: number;
  sunHeight: number;
  /** Sun strength on a surface facing it; undefined uses the value measured from the photo. */
  sun?: [number, number, number];
  /** The glow around the sun in sky, haze and leaves, when it should differ from its light. */
  glare?: [number, number, number];
  /** Angle in the photo that should line up with the sun, in degrees; undefined uses the measured one. */
  photoAzimuth?: number;
  skyGain: number;
  exposure: number;
  /** Haze per metre. */
  haze: number;
  wet: number;
  lamps: number;
  bloom: number;
  /** How far the camera may brighten or darken the picture by itself, in stops, and the brightness it aims for. */
  adapt: readonly [darker: number, brighter: number, aim: number];
  /** False once the sun throws no shadows worth drawing. */
  shadows: boolean;
  /** The big lamps on masts, street lamps and the light from open doors. */
  flood: number;
  /** Lamps of cars, houses and streets in the country. */
  town: number;
  /** Things that shine by themselves, rooms behind glass, and windows of the city. */
  glow: number; indoor: number; city: number;
  /** Cabin lights of the aircraft, and the lamps that light up their fins. */
  cabin: number; logo: number;
  /** Shadows of trees and houses on the fields. */
  treeShade: number;
}
export type TimeName = 'day' | 'sunset' | 'dusk' | 'night';
export const TIMES: Record<TimeName, TimeOfDay> = {
  day: { sky: 'day', sunAzimuth: 58, sunHeight: 47.9, skyGain: 1.3, exposure: 1.5, haze: 4.4e-5, wet: 0, lamps: 0.25, bloom: 0.05, adapt: [-0.35, 0.35, 0.36], shadows: true, flood: 0, town: 0, glow: 0.5, indoor: 0.35, city: 0, cabin: 0.04, logo: 0, treeShade: 0.52 },
  sunset: { sky: 'sunset', sunAzimuth: 180, sunHeight: 4.0, sun: [25, 10.4, 3.0], glare: [9.0, 3.6, 0.95], photoAzimuth: 62, skyGain: 1, exposure: 0.23, haze: 6e-5, wet: 0.75, lamps: 1, bloom: 0.12, adapt: [-0.3, 1.5, 0.2], shadows: true, flood: 1.6, town: 0.5, glow: 2.2, indoor: 2.0, city: 0.5, cabin: 1.7, logo: 0.35, treeShade: 0.42 },
  dusk: { sky: 'dusk', sunAzimuth: 180, sunHeight: 6, sun: [0.012, 0.007, 0.009], skyGain: 0.09, exposure: 2.2, haze: 8e-5, wet: 0.3, lamps: 1.4, bloom: 0.2, adapt: [-0.8, 1.2, 0.17], shadows: false, flood: 0.8, town: 1, glow: 0.5, indoor: 0.32, city: 0.3, cabin: 0.34, logo: 0.13, treeShade: 0 },
  night: { sky: 'night', sunAzimuth: -72, sunHeight: 13.8, sun: [0.075, 0.09, 0.115], skyGain: 0.036, exposure: 2.6, haze: 5e-5, wet: 0.42, lamps: 1.5, bloom: 0.2, adapt: [-0.8, 0.9, 0.12], shadows: false, flood: 0.75, town: 1.1, glow: 0.5, indoor: 0.32, city: 0.34, cabin: 0.34, logo: 0.16, treeShade: 0 },
};

interface SkyMeta { width: number; rows: number; fullHeight: number; k: number; sunDir: [number, number, number]; sunIrradiance: [number, number, number]; skyIrradiance: [number, number, number]; envWidth: number; envHeight: number }

const HAZE_N = 256;

/** Uniforms shared by every material in the scene. */
export const shared = {
  uHaze: { value: null as THREE.Texture | null },
  uHazeDensity: { value: 5e-5 },
  uHazeGain: { value: 1 },
  uHazeTurn: { value: 0 },
  /** Colours the air near the horizon. */
  uHazeTint: { value: new THREE.Color(1, 1, 1) },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color(1, 1, 1) },
  /** 1 while film frames are averaged: the second light then samples how much sky each point sees. */
  uSkySample: { value: 0 },
  uTime: { value: 0 },
  /** Differs between the renders that are averaged into one film frame. */
  uJitter: { value: 0 },
  /** Lamps look weaker by day. */
  uLampDay: { value: 1 },
  /** Shadows of the buildings, for everything that the sharp shadow around the subject does not reach. */
  uStill: { value: null as THREE.Texture | null }, uStillM: { value: new THREE.Matrix4() }, uStillOn: { value: 0 },
  /** Cabin lights behind the aircraft windows, and lamps that light up the fin. */
  uInside: { value: new THREE.Vector2() },
  /** Light of the whole sky on level ground. */
  uUpLight: { value: new THREE.Color(1, 1, 1) },
  /** Light of all lamps on masts and buildings, calculated once (flood.ts): direction and strength in every part of the apron. */
  uFlood: { value: null as THREE.Texture | null }, uFloodMin: { value: new THREE.Vector3() }, uFloodInv: { value: new THREE.Vector3() }, uFloodOn: { value: 0 }, uFloodSoft: { value: 0 }, uFloodColor: { value: new THREE.Color(1, 0.92, 0.79) },
  /** Landing lights: place and direction of each aircraft; strength of its landing lights and nose light, and height. */
  uBeam: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uBeamK: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) }, uBeamOn: { value: 0 },
  /** How many entries of the list above are in use for this picture. */
  uBeamN: { value: 0 },
};

export const HAZE_GLSL = /* glsl */ `
uniform sampler2D uHaze; uniform float uHazeDensity, uHazeGain, uHazeTurn; uniform vec3 uSunDir, uSunColor, uHazeTint;
uniform mediump sampler3D uFlood; uniform vec3 uFloodMin, uFloodInv, uFloodColor; uniform float uFloodOn, uFloodSoft;
uniform highp sampler2DShadow uStill; uniform mat4 uStillM; uniform float uStillOn;
vec3 hazeColor(vec3 dir) {
  float u = atan(dir.z, dir.x) * 0.15915494 + 0.5 + uHazeTurn;
  return texture2D(uHaze, vec2(u, 0.5)).rgb * uHazeGain * uHazeTint;
}
vec3 applyHaze(vec3 col, vec3 toPoint, float camY) {
  float d = length(toPoint);
  vec3 dir = toPoint / max(d, 1e-3);
  // air is thicker near the ground
  float y1 = camY + toPoint.y;
  float hAvg = max(0.5 * (camY + y1), 0.0);
  float t = exp(-uHazeDensity * d * exp(-hAvg / 900.0));
  float glow = pow(max(dot(dir, uSunDir), 0.0), 12.0);
  vec3 h = hazeColor(dir) + uSunColor * glow * 0.035;
  return mix(h, col, t);
}`;

/** Light of the aircraft's own lamps on level ground at a point. */
export const BEAMS_GLSL = /* glsl */ `
uniform vec4 uBeam[8]; uniform vec3 uBeamK[8]; uniform float uBeamOn; uniform int uBeamN;
float beams(vec2 p) {
  float e = 0.0;
  for (int i = 0; i < uBeamN; i++) {
    vec3 k = uBeamK[i];
    vec2 rel = p - uBeam[i].xy; float along = dot(rel, uBeam[i].zw); if (along < 2.0 || along > 900.0) continue;
    float across = dot(rel, vec2(-uBeam[i].w, uBeam[i].z)); if (abs(across) > 6.0 + along * 0.7) continue;
    float h = k.z + 3.4, a2 = along * along + across * across, d2 = a2 + h * h, side = atan(across, along), down = atan(h, along) - 0.055;
    e += k.x * exp(-down * down / 0.0112 - side * side / 0.030) * h / (d2 * sqrt(d2));
    h = k.z + 1.9; d2 = a2 + h * h; down = atan(h, along) - 0.07;
    e += k.y * exp(-down * down / 0.022 - side * side / 0.16) * h / (d2 * sqrt(d2));
  }
  return e / (1.0 + 0.12 * e);
}`;

const SKY_SAMPLE_PARS = /* glsl */ `
#if NUM_DIR_LIGHTS > 1
  float skySeen = 1.0;
#endif`;

/**
 * Adds haze and the film-mode sky shading to a standard material. `extra` can change the shader further.
 */
export function atmospheric<T extends THREE.Material>(m: T, extra?: (s: THREE.WebGLProgramParametersWithUniforms) => void, key = ''): T {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${HAZE_GLSL}`)
      .replace('#include <lights_fragment_begin>', `${SKY_SAMPLE_PARS}\n${LIGHTS_BEGIN}\n${FLOOD}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#if NUM_DIR_LIGHTS > 1
  irradiance *= skySeen;
  radiance *= mix(1.0, min(skySeen, 1.25), material.roughness);
#endif`)
      .replace('#include <fog_fragment>', `
  vec3 hzVec = (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
  gl_FragColor.rgb = applyHaze(gl_FragColor.rgb, hzVec, cameraPosition.y);`);
    extra?.(s);
  };
  m.customProgramCacheKey = () => `atm:${key}`;
  return m;
}

/**
 * For level, dull ground: the sky lights all of it alike, so there is no need to look that up for every pixel.
 * `shiny` is a GLSL condition for the places that do mirror the sky.
 */
export const flatSky = (fragment: string, shiny: string) => fragment.replace('#include <lights_fragment_maps>', `
	if (${shiny}) {
		${THREE.ShaderChunk.lights_fragment_maps}
	} else { irradiance += uUpLight; radiance += uUpLight * 0.3183; }`).replace('#include <common>', '#include <common>\nuniform vec3 uUpLight;');

/** One more light: whatever the lamps on masts and buildings give here. */
const FLOOD = /* glsl */ `
vec4 floodHere = vec4(0.0);
#if defined( RE_Direct ) && defined( RE_IndirectDiffuse )
if (uFloodOn > 0.0) {
  vec3 fdQ = (cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz - uFloodMin) * uFloodInv;
  if (all(greaterThan(fdQ, vec3(0.0))) && all(lessThan(fdQ, vec3(1.0)))) {
    floodHere = textureLod(uFlood, fdQ, 0.0) * uFloodOn; float fdL = length(floodHere.xyz);
    if (uFloodSoft > 0.5) irradiance += uFloodColor * max(dot(inverseTransformDirection(geometryNormal, viewMatrix), floodHere.xyz), 0.0); // beside the sun the glints do not matter
    else if (fdL > 1e-4) {
      directLight.color = uFloodColor * fdL; directLight.direction = normalize((viewMatrix * vec4(floodHere.xyz, 0.0)).xyz); directLight.visible = true;
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
    // light that comes from other sides reaches every surface a little
    irradiance += uFloodColor * (max(floodHere.w - fdL, 0.0) * 0.4 + 0.05 * floodHere.w);
  }
}
#endif`;

/** The normal light loop, except that light 1 does not light anything: it only measures how open the sky is. */
const LIGHTS_BEGIN = (() => {
  const src = THREE.ShaderChunk.lights_fragment_begin;
  const at = src.indexOf('NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
  const head = src.slice(0, at);
  let tail = src.slice(at);
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const i = tail.indexOf(call);
  if (at < 0 || i < 0) throw new Error('three.js light shader changed');
  tail = `${tail.slice(0, i)}
		#if UNROLLED_LOOP_INDEX == 1
			vec3 upV = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
			float skyPart = 0.5 + 0.5 * dot( geometryNormal, upV );
			skySeen = 2.0 * max( dot( geometryNormal, directLight.direction ), 0.0 ) * step( 1e-4, directLight.color.r ) * ( directLight.color.r / 1e-3 ) + ( 1.0 - skyPart ) * 0.85;
		#else
			bool stillHere = uStillOn > 0.5;
			#if NUM_DIR_LIGHTS > 1 && defined( USE_SHADOWMAP )
				// on film the buildings are part of the soft shadow near the subject
				vec3 nearQ = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w; if (all(greaterThan(nearQ, vec3(0.0))) && all(lessThan(nearQ, vec3(1.0)))) stillHere = false;
			#endif
			if (stillHere) {
				vec3 stillP = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz + (vec4(geometryNormal, 0.0) * viewMatrix).xyz * 0.9;
				vec3 stillQ = (uStillM * vec4(stillP, 1.0)).xyz;
				if (all(greaterThan(stillQ, vec3(0.002))) && all(lessThan(stillQ, vec3(0.998)))) directLight.color *= texture(uStill, stillQ);
			}
			${call}
		#endif
${tail.slice(i + call.length)}`;
  return head + tail;
})();

export class Atmosphere {
  readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  /** Film mode only: a faint light whose shadow measures how much sky each point sees. */
  readonly skyProbe = new THREE.DirectionalLight(0xffffff, 1);
  readonly dome: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  time!: TimeOfDay;
  readonly sunDir = shared.uSunDir.value;
  private meta!: Record<string, SkyMeta>;
  private envRaw = new Map<string, Uint16Array>();
  private skyTex = new Map<string, THREE.Texture>();
  private pmrem: THREE.PMREMGenerator;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  /** Average ground colour used for light bouncing up onto aircraft. */
  groundColor = new THREE.Color(0.24, 0.23, 0.2);

  constructor(renderer: THREE.WebGLRenderer, private scene: THREE.Scene) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.sun.castShadow = true;
    this.skyProbe.castShadow = true;
    this.skyProbe.color.setRGB(1e-3, 1e-3, 1e-3);
    this.skyProbe.visible = false;
    scene.add(this.sun, this.sun.target, this.skyProbe, this.skyProbe.target);
    const geo = new THREE.SphereGeometry(1, 96, 32, 0, Math.PI * 2, 0, Math.PI * 0.52);
    this.dome = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      depthWrite: false, side: THREE.BackSide,
      uniforms: { uSky: { value: null }, uK: { value: 1 }, uGain: { value: 1 }, uTurn: { value: 0 }, uV: { value: new THREE.Vector2() }, uDisc: { value: new THREE.Color(0, 0, 0) }, uMoon: { value: 0 }, ...shared },
      vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position * 1000.0, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: /* glsl */ `
        #include <common>
        ${HAZE_GLSL}
        uniform sampler2D uSky; uniform float uK, uGain, uTurn, uMoon; uniform vec2 uV; uniform vec3 uDisc; varying vec3 vDir;
        vec3 photo(float u, float el) {
          float row = (0.5 - el * 0.31830989) * uV.x;       // rows from the top of the full photo
          vec3 s = textureLod(uSky, vec2(u, 1.0 - row / uV.y), 0.0).rgb; s *= s; s = min(s, vec3(0.99));
          return uK * s / (1.0 - s) * uGain;
        }
        void main() {
          vec3 d = normalize(vDir);
          float u = atan(d.z, d.x) * 0.15915494 + 0.5 + uTurn;
          float el = asin(clamp(d.y, -1.0, 1.0));
          vec3 c = photo(u, el) * mix(uHazeTint, vec3(1.0), smoothstep(0.02, 0.30, el));
          float cs = dot(d, uSunDir);
          c += uDisc * smoothstep(0.999955, 0.999986, cs);
          if (uMoon > 0.0 && cs > 0.86) {
            // the photo shows only an overexposed blob; cover it with the sky from beside it and draw the full moon with its dark plains
            float away = acos(min(cs, 1.0)); vec3 beside = 0.5 * (photo(u + 0.115, el) + photo(u - 0.115, el)) * mix(uHazeTint, vec3(1.0), smoothstep(0.02, 0.30, el)); c = mix(beside * (1.0 + 0.5 * exp(-away * 9.0)), c, smoothstep(0.12, 0.5, away));
            vec3 e1 = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0))), e2 = cross(e1, uSunDir); vec2 m = vec2(dot(d, e1), dot(d, e2)) / 0.0078; float r = length(m), fw = fwidth(r);
            float sea = 0.0; sea += 0.9 * exp(-dot(m - vec2(-0.32, 0.38), m - vec2(-0.32, 0.38)) * 7.0); sea += 0.8 * exp(-dot(m - vec2(0.22, 0.36), m - vec2(0.22, 0.36)) * 13.0); sea += 0.8 * exp(-dot(m - vec2(0.40, 0.12), m - vec2(0.40, 0.12)) * 12.0);
            sea += 0.7 * exp(-dot(m - vec2(-0.55, -0.05), m - vec2(-0.55, -0.05)) * 5.0); sea += 0.6 * exp(-dot(m - vec2(0.70, 0.34), m - vec2(0.70, 0.34)) * 30.0); sea += 0.5 * exp(-dot(m - vec2(-0.12, -0.32), m - vec2(-0.12, -0.32)) * 14.0); sea += 0.5 * exp(-dot(m - vec2(0.62, -0.12), m - vec2(0.62, -0.12)) * 16.0);
            float ray = 0.25 * exp(-dot(m - vec2(-0.10, -0.72), m - vec2(-0.10, -0.72)) * 40.0);
            float disc = 1.0 - smoothstep(1.0 - fw, 1.0 + fw, r); c = mix(c, uMoon * vec3(1.0, 0.95, 0.86) * (0.95 - 0.48 * min(sea, 1.0) + ray) * (0.86 + 0.14 * sqrt(max(1.0 - r * r, 0.0))), disc);
            c += uMoon * vec3(0.95, 0.95, 0.9) * 0.05 * exp(-away * 38.0);
          }
          c += uSunColor * (pow(max(cs, 0.0), 900.0) * 0.35 + pow(max(cs, 0.0), 60.0) * 0.03);
          float hz = exp(-max(el, 0.0) * 42.0) * 0.55;
          c = mix(c, hazeColor(d), hz);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 5;
    scene.add(this.dome);
  }

  private base = '';
  private coming = new Map<string, Promise<void>>();
  /** Fetches the first sky. Its light is needed early and is small; `photo` is done when the large photo is here as well. */
  load(base: string, sky: string): { light: Promise<void>; photo: Promise<void> } {
    this.base = base;
    const photo = this.fetch(sky);
    return { light: Promise.all([fetch(`${base}sky/sky.json`).then(async (r) => { this.meta = await r.json(); }), this.light.get(sky)]).then(() => {}), photo };
  }
  private light = new Map<string, Promise<void>>();
  /** Fetches a sky, unless it is already here or on its way. */
  fetch(s: string): Promise<void> {
    const known = this.coming.get(s); if (known) return known;
    const { texture: tex, ready } = loadPicture(`${this.base}sky/${s}.jpg`), light = fetch(`${this.base}sky/${s}.bin`).then(async (r) => { this.envRaw.set(s, new Uint16Array(await r.arrayBuffer())); });
    tex.wrapS = THREE.RepeatWrapping;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    this.skyTex.set(s, tex); this.light.set(s, light);
    const job = Promise.all([ready, light]).then(() => {});
    this.coming.set(s, job);
    return job;
  }

  set(time: TimeOfDay) {
    if (time === this.time) return;
    this.time = time;
    const m = this.meta[time.sky]!;
    const raw = this.envRaw.get(time.sky)!;
    const az = THREE.MathUtils.degToRad(time.sunAzimuth);
    const el = THREE.MathUtils.degToRad(time.sunHeight);
    this.sunDir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    const photoAz = time.photoAzimuth !== undefined ? THREE.MathUtils.degToRad(time.photoAzimuth) : Math.atan2(m.sunDir[2], m.sunDir[0]);
    const turn = (photoAz - az) / (2 * Math.PI);
    const e = time.sun ?? (m.sunIrradiance.map((v) => v * 1.05) as [number, number, number]);
    this.sun.color.setRGB(e[0], e[1], e[2]);
    shared.uSunColor.value.setRGB(...(time.glare ?? e));
    shared.uHazeDensity.value = time.haze;
    shared.uUpLight.value.setRGB(m.skyIrradiance[0], m.skyIrradiance[1], m.skyIrradiance[2]).multiplyScalar(time.skyGain);
    shared.uLampDay.value = time.lamps;
    shared.uInside.value.set(time.cabin, time.logo);
    shared.uFloodOn.value = time.flood; shared.uFloodSoft.value = time.shadows ? 1 : 0; shared.uBeamOn.value = time.flood > 0 ? 1 : 0;
    this.sun.shadow.intensity = time.shadows ? 1 : 0;
    shared.uHazeGain.value = time.skyGain;
    shared.uHazeTurn.value = turn;
    // the night photo has the lights of a town on its horizon; ours is mostly dark
    if (time.sky === 'night') shared.uHazeTint.value.setRGB(0.42, 0.52, 0.72); else shared.uHazeTint.value.setRGB(1, 1, 1);
    const u = this.dome.material.uniforms;
    u.uSky!.value = this.skyTex.get(time.sky)!;
    u.uK!.value = m.k;
    u.uGain!.value = time.skyGain;
    u.uTurn!.value = turn;
    u.uV!.value.set(m.fullHeight, m.rows);
    u.uDisc!.value.copy(shared.uSunColor.value).multiplyScalar(!time.shadows ? 0 : time.sunHeight > 20 ? 90 : 26); // at dusk the sun has set; at night the moon is drawn instead
    u.uMoon!.value = time.sky === 'night' ? 1.0 : 0;
    shared.uHaze.value?.dispose();
    shared.uHaze.value = this.hazeStrip(raw, m);
    this.buildEnv(raw, m, turn, time);
  }

  /** Average colour just above the horizon, for each compass direction. */
  private hazeStrip(raw: Uint16Array, m: SkyMeta): THREE.DataTexture {
    const w = m.envWidth, h = m.envHeight, rows = 10;
    const col = new Float32Array(HAZE_N * 3);
    const step = w / HAZE_N;
    for (let y = h - rows; y < h - 2; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
      col[Math.floor(x / step) * 3 + c]! += THREE.DataUtils.fromHalfFloat(raw[(y * w + x) * 3 + c]!) / (step * (rows - 2));
    }
    const data = new Float32Array(HAZE_N * 4);
    const R = 7;
    for (let x = 0; x < HAZE_N; x++) for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let k = -R; k <= R; k++) s += col[((x + k + HAZE_N) % HAZE_N) * 3 + c]!;
      data[x * 4 + c] = s / (2 * R + 1);
    }
    const t = new THREE.DataTexture(data, HAZE_N, 1, THREE.RGBAFormat, THREE.FloatType);
    t.wrapS = THREE.RepeatWrapping;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }

  /** Builds the reflection and ambient light: the sky photo above, the lit ground below. */
  private buildEnv(raw: Uint16Array, m: SkyMeta, turn: number, time: TimeOfDay) {
    const w = m.envWidth, hh = m.envHeight, h = hh * 2;
    const data = new Float32Array(w * h * 4);
    const g = time.skyGain;
    const sinH = Math.max(this.sunDir.y, 0);
    const sunE = this.sun.color;
    const gr: number[] = [0, 1, 2].map((c) => {
      const alb = [this.groundColor.r, this.groundColor.g, this.groundColor.b][c]!;
      const sE = [sunE.r, sunE.g, sunE.b][c]! * sinH;
      return (alb * (m.skyIrradiance[c]! * g + sE)) / Math.PI;
    });
    const shift = Math.round(turn * w), most = time.sky === 'night' ? 0.055 : 1e9;
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      const src = (y * w + ((x + shift + 4 * w) % w)) * 3;
      const dst = ((h - 1 - y) * w + x) * 4;
      for (let c = 0; c < 3; c++) data[dst + c] = Math.min(most * (1.1 - 0.05 * c), THREE.DataUtils.fromHalfFloat(raw[src + c]!) * g);
      data[dst + 3] = 1;
    }
    for (let y = 0; y < hh; y++) {
      const el = (Math.PI / 2) * (1 - (y + 0.5) / hh); // depth below the horizon for row y
      const near = Math.exp(-el * 14);
      for (let x = 0; x < w; x++) {
        const top = ((hh + 3) * w + x) * 4;
        const dst = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) data[dst + c] = gr[c]! * (1 - near) + data[top + c]! * near;
        data[dst + 3] = 1;
      }
    }
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    this.envTarget?.dispose();
    this.envTarget = this.pmrem.fromEquirectangular(tex);
    this.scene.environment = this.envTarget.texture;
    tex.dispose();
  }

  /** Draws the shadows of things that never move, seen from the sun, for the present time of day. */
  bakeStill(renderer: THREE.WebGLRenderer, objects: THREE.Object3D, casters: readonly THREE.Mesh[]) {
    if (this.baked === this.time) return;
    this.baked = this.time; shared.uStillOn.value = 0;
    if (!this.time.shadows) return; // no sun to speak of
    const W = 6144, H = 2048, cam = new THREE.OrthographicCamera(), box = new THREE.Box3(), v = new THREE.Vector3(), lo = new THREE.Vector3(1e9, 1e9, 1e9), hi = new THREE.Vector3(-1e9, -1e9, -1e9);
    cam.up.set(0, 1, 0); cam.position.copy(this.sunDir); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    objects.updateMatrixWorld(true);
    const hidden: THREE.Object3D[] = [];
    objects.traverse((o) => { if (o instanceof THREE.Mesh && o.visible && !casters.includes(o)) { o.visible = false; hidden.push(o); } });
    casters.forEach((o) => {
      box.setFromObject(o);
      for (let i = 0; i < 8; i++) { v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(cam.matrixWorldInverse); lo.min(v); hi.max(v); }
    });
    cam.left = lo.x - 4; cam.right = hi.x + 4; cam.bottom = lo.y - 4; cam.top = hi.y + 4; cam.near = -hi.z - 5; cam.far = -lo.z + 3000; cam.updateProjectionMatrix();
    if (!this.still) {
      const depth = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
      depth.compareFunction = THREE.LessEqualCompare; depth.minFilter = depth.magFilter = THREE.LinearFilter;
      this.still = new THREE.WebGLRenderTarget(W, H, { depthTexture: depth, generateMipmaps: false, format: THREE.RedFormat }); // only the depth is used
    }
    const scene = new THREE.Scene(), parent = objects.parent, before = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate;
    scene.add(objects); scene.overrideMaterial = plain;
    renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(this.still); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(scene, cam);
    renderer.setRenderTarget(before); renderer.shadowMap.autoUpdate = auto;
    for (const o of hidden) o.visible = true;
    if (parent) parent.add(objects);
    shared.uStillM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    shared.uStill.value = this.still.depthTexture; shared.uStillOn.value = 1;
  }
  private still: THREE.WebGLRenderTarget | null = null; private baked: TimeOfDay | null = null;

  /** Points the sun's shadow at the subject. A smaller radius gives sharper shadows. */
  focusShadow(center: THREE.Vector3, radius: number, height = 90) {
    this.aim(this.sun, this.sunDir, center, radius, height);
  }

  aim(light: THREE.DirectionalLight, dir: THREE.Vector3, center: THREE.Vector3, radius: number, height: number) {
    const cam = light.shadow.camera;
    const reach = radius * 1.5 + height * 4;
    light.target.position.copy(center);
    light.position.copy(center).addScaledVector(dir, reach);
    cam.left = cam.bottom = -radius;
    cam.right = cam.top = radius;
    cam.near = 1;
    cam.far = reach * 2 + radius;
    // keep curved surfaces from shadowing themselves: offset by about one shadow pixel
    const texel = (radius * 2) / light.shadow.mapSize.x;
    light.shadow.normalBias = texel * 1.6;
    light.shadow.bias = -0.00012;
    cam.updateProjectionMatrix();
    light.target.updateMatrixWorld();
    light.updateMatrixWorld();
  }
}

import * as THREE from 'three';

/** One time of day: which sky photo, how it is turned, and the light that goes with it. */
export interface TimeOfDay {
  sky: 'day' | 'sunset' | 'dusk';
  /** Direction towards the sun: compass angle in degrees (0 = right, 90 = towards the viewer, 180 = left) and height. */
  sunAzimuth: number;
  sunHeight: number;
  /** Sun strength on a surface facing it; undefined uses the value measured from the photo. */
  sun?: [number, number, number];
  /** Angle in the photo that should line up with the sun, in degrees; undefined uses the measured one. */
  photoAzimuth?: number;
  skyGain: number;
  exposure: number;
  /** Haze per metre. */
  haze: number;
  wet: number;
  lamps: number;
  bloom: number;
}
export const TIMES: Record<'day' | 'sunset' | 'dusk', TimeOfDay> = {
  day: { sky: 'day', sunAzimuth: 58, sunHeight: 47.9, skyGain: 1.3, exposure: 1.5, haze: 4.4e-5, wet: 0, lamps: 0.25, bloom: 0.05 },
  sunset: { sky: 'sunset', sunAzimuth: 180, sunHeight: 3.4, sun: [9.0, 3.6, 0.95], photoAzimuth: 62, skyGain: 1, exposure: 0.23, haze: 6e-5, wet: 0.75, lamps: 1, bloom: 0.12 },
  dusk: { sky: 'dusk', sunAzimuth: 180, sunHeight: 6, sun: [0.12, 0.06, 0.08], skyGain: 0.09, exposure: 2.2, haze: 8e-5, wet: 0.85, lamps: 1.4, bloom: 0.2 },
};

interface SkyMeta { width: number; rows: number; fullHeight: number; k: number; sunDir: [number, number, number]; sunIrradiance: [number, number, number]; skyIrradiance: [number, number, number]; envWidth: number; envHeight: number }

const HAZE_N = 256;

/** Uniforms shared by every material in the scene. */
export const shared = {
  uHaze: { value: null as THREE.Texture | null },
  uHazeDensity: { value: 5e-5 },
  uHazeGain: { value: 1 },
  uHazeTurn: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color(1, 1, 1) },
  /** 1 while film frames are averaged: the second light then samples how much sky each point sees. */
  uSkySample: { value: 0 },
  uTime: { value: 0 },
  /** Lamps look weaker by day. */
  uLampDay: { value: 1 },
};

const HAZE_GLSL = /* glsl */ `
uniform sampler2D uHaze; uniform float uHazeDensity, uHazeGain, uHazeTurn; uniform vec3 uSunDir, uSunColor;
vec3 hazeColor(vec3 dir) {
  float u = atan(dir.z, dir.x) * 0.15915494 + 0.5 + uHazeTurn;
  return texture2D(uHaze, vec2(u, 0.5)).rgb * uHazeGain;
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
      .replace('#include <lights_fragment_begin>', `${SKY_SAMPLE_PARS}\n${LIGHTS_BEGIN}`)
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
      uniforms: { uSky: { value: null }, uK: { value: 1 }, uGain: { value: 1 }, uTurn: { value: 0 }, uV: { value: new THREE.Vector2() }, uDisc: { value: new THREE.Color(0, 0, 0) }, ...shared },
      vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position * 1000.0, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: /* glsl */ `
        #include <common>
        ${HAZE_GLSL}
        uniform sampler2D uSky; uniform float uK, uGain, uTurn; uniform vec2 uV; uniform vec3 uDisc; varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float u = atan(d.z, d.x) * 0.15915494 + 0.5 + uTurn;
          float el = asin(clamp(d.y, -1.0, 1.0));
          float row = (0.5 - el * 0.31830989) * uV.x;       // rows from the top of the full photo
          vec2 uv = vec2(u, 1.0 - row / uV.y);
          vec2 dx = vec2(dFdx(d.x), dFdy(d.x));
          vec3 s = textureLod(uSky, uv, 0.0).rgb;
          s *= s; s = min(s, vec3(0.99));
          vec3 c = uK * s / (1.0 - s) * uGain;
          float cs = dot(d, uSunDir);
          c += uDisc * smoothstep(0.999955, 0.999986, cs);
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

  async load(base: string, skies: readonly string[]) {
    this.meta = await (await fetch(`${base}sky/sky.json`)).json();
    const loader = new THREE.TextureLoader();
    await Promise.all(skies.map(async (s) => {
      const [bin, tex] = await Promise.all([fetch(`${base}sky/${s}.bin`).then((r) => r.arrayBuffer()), loader.loadAsync(`${base}sky/${s}.jpg`)]);
      this.envRaw.set(s, new Uint16Array(bin));
      tex.wrapS = THREE.RepeatWrapping;
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.colorSpace = THREE.NoColorSpace;
      this.skyTex.set(s, tex);
    }));
  }

  set(time: TimeOfDay) {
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
    shared.uSunColor.value.setRGB(e[0], e[1], e[2]);
    shared.uHazeDensity.value = time.haze;
    shared.uLampDay.value = time.lamps;
    shared.uHazeGain.value = time.skyGain;
    shared.uHazeTurn.value = turn;
    const u = this.dome.material.uniforms;
    u.uSky!.value = this.skyTex.get(time.sky)!;
    u.uK!.value = m.k;
    u.uGain!.value = time.skyGain;
    u.uTurn!.value = turn;
    u.uV!.value.set(m.fullHeight, m.rows);
    u.uDisc!.value.copy(this.sun.color).multiplyScalar(time.sunHeight > 20 ? 90 : 26);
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
    const shift = Math.round(turn * w);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      const src = (y * w + ((x + shift + 4 * w) % w)) * 3;
      const dst = ((h - 1 - y) * w + x) * 4;
      for (let c = 0; c < 3; c++) data[dst + c] = THREE.DataUtils.fromHalfFloat(raw[src + c]!) * g;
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

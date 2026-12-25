import * as THREE from 'three';
import { shared, type Atmosphere } from '../world/atmosphere';
import type { Heat } from '../world/heat';

/** What the pipeline needs to know about the airport. */
export interface Stage {
  scene: THREE.Scene;
  atmosphere: Atmosphere;
  ground: { mesh: THREE.Mesh; uniforms: Record<string, THREE.IUniform> };
  /** Things that never move. Live, their shadows come from a picture drawn beforehand; on film they take part in the soft shadows. */
  still: THREE.Mesh[];
  /** Hidden while the wet-ground reflection is drawn. */
  notReflected: THREE.Object3D[];
  /** Small things that are mirrored only by really wet ground. */
  small: THREE.Object3D[];
  /** Everything whose sprite or line size depends on the picture height. */
  pixelScaled: Record<string, THREE.IUniform>[];
  /** Hot air that bends the picture. */
  heat: Heat;
  /** Area that needs sharp shadows. */
  focus: { center: THREE.Vector3; radius: number; height: number };
  /** Chooses how detailed each aircraft is drawn. `pixel` is the size of a pixel one metre away. */
  chooseDetail(cam: THREE.PerspectiveCamera, pixel: number, film: boolean): void;
  /** Lists the aircraft whose shadows and landing lights reach into this picture. */
  gather(cam: THREE.PerspectiveCamera): void;
  /** Draws near aircraft with fewer details, for their mirror image on wet ground. */
  mirrored(on: boolean): void;
}

export interface FilmOptions {
  samples: number;
  /** Lens opening in metres; 0 keeps everything sharp. */
  aperture: number;
  /** Distance in metres that stays sharp. */
  focusDistance: number;
  /** Moves the scene, and the camera if it moves, to a moment within the frame, 0 to 1, for motion blur. */
  shutter?: (t: number) => void;
  /** Seconds since the last frame of the same film; the brightness then follows at its natural pace. */
  seconds?: number;
}
/** Lets the browser breathe between renders. Unlike a timer this also runs at full speed in a hidden tab. */
const breathe = (() => { const c = new MessageChannel(), waiting: (() => void)[] = []; c.port1.onmessage = () => waiting.shift()?.(); return () => new Promise<void>((ok) => { waiting.push(ok); c.port2.postMessage(0); }); })();

const FULL = /* glsl */ 'varying vec2 vU; void main() { vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const halton = (i: number, b: number) => { let f = 1, r = 0; for (let k = i; k > 0; k = Math.floor(k / b)) { f /= b; r += f * (k % b); } return r; };

/** The film-like colours are looked up in a cube of this many colours each way; see `fillTable`. */
const TABLE = 64;
/** The part of the brightness range that is not simply black, on the scale of the film curve. */
const DARKEST = 0.22;

export class Pipeline {
  width = 1; height = 1;
  bloom = 0.08;
  exposure = 1;
  msaa = 4;
  compact = true;
  private main!: THREE.WebGLRenderTarget;
  private single: THREE.WebGLRenderTarget | null = null;
  private sum: THREE.WebGLRenderTarget | null = null;
  private refl!: THREE.WebGLRenderTarget;
  private warm!: THREE.WebGLRenderTarget;
  private chain: THREE.WebGLRenderTarget[] = [];
  private quadScene = new THREE.Scene();
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mirror = new THREE.PerspectiveCamera();
  private down = this.pass({ t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 0 } }, /* glsl */ `
    uniform sampler2D t; uniform vec2 px; uniform float k; varying vec2 vU;
    vec3 s(vec2 o) { vec3 c = min(texture2D(t, vU + o * px).rgb, vec3(400.0)); return k > 0.5 ? c / (1.0 + 0.04 * max(c.r, max(c.g, c.b))) : c; }
    void main() { gl_FragColor = vec4(s(vec2(0.0)) * 0.25 + (s(vec2(1.0)) + s(vec2(-1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0))) * 0.125 + (s(vec2(2.0, 0.0)) + s(vec2(-2.0, 0.0)) + s(vec2(0.0, 2.0)) + s(vec2(0.0, -2.0))) * 0.0625, 1.0); }`);
  private up = this.pass({ t: { value: null }, px: { value: new THREE.Vector2() } }, /* glsl */ `
    uniform sampler2D t; uniform vec2 px; varying vec2 vU;
    void main() { vec3 c = texture2D(t, vU).rgb * 4.0; for (int i = -1; i <= 1; i += 2) { c += 2.0 * texture2D(t, vU + vec2(float(i), 0.0) * px).rgb + 2.0 * texture2D(t, vU + vec2(0.0, float(i)) * px).rgb; for (int j = -1; j <= 1; j += 2) c += texture2D(t, vU + vec2(float(i), float(j)) * px).rgb; } gl_FragColor = vec4(c / 16.0 * 0.85, 1.0); }`, THREE.AdditiveBlending);
  private add = this.pass({ t: { value: null }, w: { value: 1 }, warm: { value: null }, uWarm: { value: 0 } }, 'uniform sampler2D t, warm; uniform float w, uWarm; varying vec2 vU; void main() { vec2 at = vU; if (uWarm > 0.5) at += texture2D(warm, vU).rg; vec3 c = texture2D(t, at).rgb; c = c / max(1.0, max(c.r, max(c.g, c.b)) / 220.0); gl_FragColor = vec4(c * w, w); }', THREE.AdditiveBlending);
  private out = this.pass({ t: { value: null }, warm: { value: null }, uWarm: { value: 0 }, b: { value: null }, eye: { value: null }, uBloom: { value: 0 }, uExp: { value: 1 }, uSeed: { value: 0 }, uAspect: { value: 1 }, uGrain: { value: 0.012 }, uTable: { value: null } }, /* glsl */ `
    uniform sampler2D t, b, warm; uniform mediump sampler3D uTable; uniform float uWarm, uBloom, uSeed, uAspect, uGrain; varying vec2 vU; flat varying float vGain;
    float h(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
    void main() {
      vec2 at = vU; if (uWarm > 0.5) at += texture2D(warm, vU).rg;
      vec3 c = texture2D(t, at).rgb; c = mix(c, texture2D(b, vU).rgb, uBloom);
      vec2 v = (vU - 0.5) * vec2(min(uAspect, 1.8) / 1.8 * 1.05, 1.0); c *= vGain * (1.0 - 0.14 * smoothstep(0.12, 0.62, dot(v, v)));
      const mat3 toRec = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956), inset = mat3(0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859);
      c = ((log2(max(inset * (toRec * c), 1e-10)) + 12.47393) / 16.5 - ${DARKEST}) / ${1 - DARKEST};
      c = clamp(texture(uTable, clamp(c, 0.0, 1.0) * ${((TABLE - 1) / TABLE).toFixed(7)} + ${(0.5 / TABLE).toFixed(7)}).rgb, 0.0, 1.0);
      float g = h(gl_FragCoord.xy + uSeed) + h(gl_FragCoord.yx + uSeed * 1.7) - 1.0;
      gl_FragColor = vec4(c + g * uGrain * (0.35 + c * (1.0 - c) * 2.6), 1.0); }`, THREE.NoBlending, /* glsl */ `
    uniform sampler2D eye; uniform float uExp; varying vec2 vU; flat varying float vGain;
    void main() { vU = uv; vGain = uExp * exp2(texture2D(eye, vec2(0.5)).r); gl_Position = vec4(position.xy, 0.0, 1.0); }`);
  /**
   * Colours like on film: AgX, the curve three.js also ships, with a little more contrast and colour. The formula is too long for every
   * pixel of every picture, so the graphics chip works it out once for a cube of colours and looks them up there.
   */
  static fillTable(renderer: THREE.WebGLRenderer) {
    if (Pipeline.table) return;
    const cube = new THREE.WebGL3DRenderTarget(TABLE, TABLE, TABLE, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), m = new THREE.ShaderMaterial({ uniforms: { uZ: { value: 0 } }, vertexShader: FULL, depthTest: false, depthWrite: false, fragmentShader: /* glsl */ `
      uniform float uZ; varying vec2 vU;
      vec3 curve(vec3 x) { vec3 x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
      vec3 screen(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
      void main() {
        const mat3 fromRec = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
        const mat3 outset = mat3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405);
        vec3 c = curve(mix(vec3(${DARKEST}), vec3(1.0), (vec3(gl_FragCoord.xy, uZ + 0.5) - 0.5) / ${TABLE - 1}.0));
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = l + 1.36 * (pow(max(c, 0.0), vec3(1.46)) - l);
        c = fromRec * pow(max(outset * c, 0.0), vec3(2.2));
        // colours no screen can show stay below zero here and are cut off after the look-up; cut off here, their neighbours would be wrong too
        vec3 s = screen(max(c, 0.0)), below = 0.58 * (screen(max(-c, 0.0) + 0.0031308) - 0.04045);
        s = mix(s, smoothstep(0.0, 0.97, s), 0.42); // a gentle S-curve: deeper shadows, cleaner whites
        gl_FragColor = vec4(mix(-below, s, step(0.0, c)), 1.0); }` }), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
    quad.frustumCulled = false; scene.add(quad);
    for (let z = 0; z < TABLE; z++) { m.uniforms.uZ!.value = z; renderer.setRenderTarget(cube, z); renderer.render(scene, cam); }
    renderer.setRenderTarget(null); m.dispose(); quad.geometry.dispose();
    Pipeline.table = cube.texture;
  }
  private static table: THREE.Texture | null = null;
  private frame = 0;

  // ---- the camera adapts to dark and bright by itself, like an eye
  /** How far it may go in stops, and the average brightness it aims for. */
  adapt: readonly [darker: number, brighter: number, aim: number] = [0, 0, 0.18];
  /** For single pictures: correct at once instead of over a second or two. */
  instant = false;
  private jumped = true;
  /** The picture jumps to another place: adapt at once. */
  cut() { this.jumped = true; }
  private clock = 0;
  // one pixel keeps the present correction. Nothing is read back, because that would hold up the graphics chip
  private eye = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
  private meter = this.pass({ t: { value: null }, before: { value: null }, uAdapt: { value: new THREE.Vector3() }, uBase: { value: 1 }, uSpeed: { value: new THREE.Vector2(1, 1) } }, /* glsl */ `
    uniform sampler2D t, before; uniform vec3 uAdapt; uniform float uBase; uniform vec2 uSpeed;
    void main() {
      // the middle of the picture counts most; the sky at the top counts least
      float sum = 0.0, all = 0.0;
      for (int y = 0; y < 9; y++) for (int x = 0; x < 16; x++) {
        vec2 q = vec2(float(x), float(y)), d = (q - vec2(7.5, 3.6)) / vec2(6.5, 3.4); float w = exp(-dot(d, d)); vec3 c = texture2D(t, (q + 0.5) / vec2(16.0, 9.0)).rgb;
        sum += w * clamp(log2(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5)), -14.0, 8.0); all += w;
      }
      float mean = sum / all + log2(uBase), want = clamp(0.75 * (log2(uAdapt.z) - mean), uAdapt.x, uAdapt.y), now = texture2D(before, vec2(0.5)).r;
      gl_FragColor = vec4(mix(now, want, want > now ? uSpeed.x : uSpeed.y), exp2(mean), 0.0, 1.0);
    }`);
  private measure(from: THREE.Texture, seconds?: number) {
    const now = performance.now(), dt = seconds ?? Math.min(0.2, (now - this.clock) / 1000), u = this.meter.uniforms, once = this.instant || this.jumped;
    this.clock = now; this.jumped = false;
    this.eye.reverse();
    u.t!.value = from; u.before!.value = this.eye[1]!.texture; u.uAdapt!.value.set(...this.adapt); u.uBase!.value = this.exposure; u.uSpeed!.value.set(once ? 1 : 1 - Math.exp(-dt * 1.1), once ? 1 : 1 - Math.exp(-dt * 2.2));
    this.draw(this.meter, this.eye[0]!);
  }
  /** For checks only: the correction in stops, and the average brightness before it. */
  readings(): { stops: number; brightness: number } {
    const p = new Uint16Array(4); this.renderer.readRenderTargetPixels(this.eye[0]!, 0, 0, 1, 1, p);
    return { stops: THREE.DataUtils.fromHalfFloat(p[0]!), brightness: THREE.DataUtils.fromHalfFloat(p[1]!) };
  }

  constructor(readonly renderer: THREE.WebGLRenderer, readonly stage: Stage) {
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    Pipeline.fillTable(renderer); this.out.uniforms.uTable!.value = Pipeline.table;
    stage.scene.matrixWorldAutoUpdate = false; // done once per picture, not once for the mirror image and once more for the picture itself
  }

  private pass(uniforms: Record<string, THREE.IUniform>, fragmentShader: string, blending: THREE.Blending = THREE.NoBlending, vertexShader = FULL): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false, blending, transparent: blending !== THREE.NoBlending, premultipliedAlpha: true });
  }
  private draw(m: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = m as never;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  setSize(w: number, h: number) {
    if (w === this.width && h === this.height) return;
    this.width = w; this.height = h;
    this.dispose();
    const opt = { type: THREE.HalfFloatType, generateMipmaps: false } as const;
    // three numbers packed into 32 bits: half the memory traffic of full half-floats, and the film grain hides the difference
    const packed = this.compact ? ({ type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, generateMipmaps: false } as const) : opt;
    this.main = new THREE.WebGLRenderTarget(w, h, { ...packed, samples: this.msaa, depthTexture: this.depth(w, h) });
    this.warm = new THREE.WebGLRenderTarget(Math.ceil(w / 4), Math.ceil(h / 4), { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, generateMipmaps: false });
    this.refl = new THREE.WebGLRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), opt);
    let bw = Math.ceil(w / 4), bh = Math.ceil(h / 4);
    for (let i = 0; i < 6 && bw > 4 && bh > 4; i++) { this.chain.push(new THREE.WebGLRenderTarget(bw, bh, { ...packed, depthBuffer: false })); bw = Math.ceil(bw / 2); bh = Math.ceil(bh / 2); }
  }
  private depth(w: number, h: number) { const d = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); d.minFilter = d.magFilter = THREE.NearestFilter; return d; }
  private dispose() {
    for (const t of [this.main, this.refl, this.warm, this.single, this.sum, ...this.chain]) { t?.depthTexture?.dispose(); t?.dispose(); }
    this.single = this.sum = null; this.chain = [];
  }

  /** Mirrored view of buildings, aircraft and lamps, used by damp ground. */
  private reflect(cam: THREE.PerspectiveCamera, film: boolean) {
    const g = this.stage.ground.uniforms;
    const on = (g.uWet!.value as number) > 0 && cam.position.y < 400;
    g.uReflOn!.value = on ? 1 : 0;
    if (!on) return;
    const m = this.mirror, e = cam.matrixWorld.elements;
    m.fov = cam.fov; m.aspect = cam.aspect; m.near = cam.near; m.far = cam.far;
    m.position.set(e[12]!, -e[13]!, e[14]!);
    m.up.set(e[4]!, -e[5]!, e[6]!);
    m.lookAt(e[12]! - e[8]!, -(e[13]! - e[9]!), e[14]! - e[10]!);
    m.updateMatrixWorld(true);
    m.updateProjectionMatrix();
    const hidden = [...this.stage.notReflected, ...((g.uWet!.value as number) < 0.6 ? this.stage.small : [])].filter((o) => o.visible);
    for (const o of hidden) o.visible = false;
    if (!film) this.stage.mirrored(true);
    this.renderer.setRenderTarget(this.refl);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.stage.scene, m);
    if (!film) this.stage.mirrored(false);
    for (const o of hidden) o.visible = true;
    g.uRefl!.value = this.refl.texture;
  }

  private scene(cam: THREE.PerspectiveCamera, target: THREE.WebGLRenderTarget, film: boolean) {
    const { shadowMap } = this.renderer, { stage } = this;
    stage.ground.uniforms.uRes!.value.set(this.width, this.height);
    stage.scene.updateMatrixWorld(); stage.gather(cam);
    // shadows are drawn once and shared by the mirror image and the picture. Live, the mirror image comes first and shows those of the
    // picture before, so that they are always thrown by the detailed aircraft
    const shadows = stage.atmosphere.time.shadows || stage.atmosphere.skyProbe.visible || this.frame < 3;
    shadowMap.autoUpdate = false; shadowMap.needsUpdate = film && shadows;
    this.reflect(cam, film);
    if (!film) shadowMap.needsUpdate = shadows;
    this.renderer.setRenderTarget(target);
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.clear();
    this.renderer.render(this.stage.scene, cam);
  }

  /** Draws how far the hot air behind engines shifts the picture. Returns whether there is any. */
  private shimmer(cam: THREE.PerspectiveCamera, behind: THREE.WebGLRenderTarget): boolean {
    const { heat } = this.stage; if (!heat.seen(cam, this.height)) return false;
    const u = heat.uniforms; u.uDepth.value = behind.depthTexture; u.uPx.value.set(1 / this.warm.width, 1 / this.warm.height); u.uFov.value = THREE.MathUtils.degToRad(cam.fov); u.uAspect.value = cam.aspect; u.uZ.value.set(cam.near, cam.far);
    this.renderer.setRenderTarget(this.warm); this.renderer.setClearColor(0x000000, 0); this.renderer.clear(); this.renderer.render(heat.scene, cam);
    return true;
  }

  private finish(source: THREE.Texture, target: THREE.WebGLRenderTarget | null, warm: boolean, seconds?: number) {
    const d = this.down.uniforms, u = this.up.uniforms, c = this.chain;
    let src = source, w = this.width, h = this.height;
    c.forEach((t, i) => { d.t!.value = src; d.px!.value.set(1 / w, 1 / h); d.k!.value = i === 0 ? 1 : 0; this.draw(this.down, t); src = t.texture; w = t.width; h = t.height; });
    this.measure(c[Math.min(3, c.length - 1)]!.texture, seconds);
    for (let i = c.length - 1; i > 0; i--) { u.t!.value = c[i]!.texture; u.px!.value.set(1 / c[i]!.width, 1 / c[i]!.height); this.draw(this.up, c[i - 1]!); }
    const o = this.out.uniforms;
    // the halo picture is a sum of several blurs, so divide by how many there are
    o.t!.value = source; o.warm!.value = this.warm.texture; o.uWarm!.value = warm ? 1 : 0; o.b!.value = c[0]!.texture; o.uBloom!.value = this.bloom / 3; o.uExp!.value = this.exposure; o.eye!.value = this.eye[0]!.texture; o.uSeed!.value = (this.frame * 7.13) % 97; o.uAspect!.value = this.width / this.height;
    this.draw(this.out, target);
  }

  private prepare(cam: THREE.PerspectiveCamera, film: boolean) {
    this.frame++;
    this.renderer.autoClear = false;
    cam.updateMatrixWorld(true);
    const s = (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) / this.height;
    for (const u of this.stage.pixelScaled) u.uPxScale!.value = s;
    this.stage.chooseDetail(cam, s, film);
  }

  live(cam: THREE.PerspectiveCamera) {
    this.prepare(cam, false);
    const { atmosphere: a, focus: f } = this.stage;
    a.skyProbe.visible = false;
    for (const m of this.stage.still) m.castShadow = false;
    shared.uSkySample.value = 0;
    this.shadow(a.sun, 2048);
    a.focusShadow(f.center, f.radius, f.height);
    // the depth is needed only for the hot air; handing it over costs time
    const warm = this.stage.heat.seen(cam, this.height); this.main.resolveDepthBuffer = warm;
    this.scene(cam, this.main, false);
    this.finish(this.main.texture, null, warm && this.shimmer(cam, this.main));
  }

  private shadow(l: THREE.DirectionalLight, size: number) {
    if (l.shadow.mapSize.x !== size) { l.shadow.mapSize.set(size, size); l.shadow.map?.dispose(); l.shadow.map = null; }
  }

  private fence: WebGLSync | null = null;
  /** Lets the graphics chip catch up, all but the last few renders. Too much work at once, and the browser takes it for a crash. */
  private async catchUp() {
    const gl = this.renderer.getContext() as WebGL2RenderingContext, before = this.fence;
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); await breathe();
    if (!before) return;
    while (gl.clientWaitSync(before, 0, 0) === gl.TIMEOUT_EXPIRED) await (document.hidden ? breathe() : new Promise((ok) => setTimeout(ok, 2)));
    gl.deleteSync(before);
  }
  /** Told how much of a film picture is done, from 0 to 1. */
  progress: ((k: number) => void) | null = null;
  /** Renders in one go on film before the browser gets a turn; large pictures need smaller gulps. */
  private get gulp() { return this.width * this.height > 3e6 ? 2 : 8; }

  /** Averages many renders of one frame: soft shadows, sky shading, depth of field, motion blur and clean edges in one go. */
  async film(cam: THREE.PerspectiveCamera, o: FilmOptions): Promise<void> {
    this.prepare(cam, true);
    const { atmosphere: a, focus: f } = this.stage;
    const opt = { type: THREE.HalfFloatType, generateMipmaps: false } as const;
    this.single ??= new THREE.WebGLRenderTarget(this.width, this.height, { ...opt, depthTexture: this.depth(this.width, this.height) });
    this.sum ??= new THREE.WebGLRenderTarget(this.width, this.height, { type: THREE.FloatType, depthBuffer: false, generateMipmaps: false });
    a.skyProbe.visible = true;
    for (const m of this.stage.still) m.castShadow = true;
    shared.uSkySample.value = 1;
    this.shadow(a.sun, 4096); this.shadow(a.skyProbe, 2048);
    this.renderer.setRenderTarget(this.sum);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    const c = cam.clone(), n = o.samples;
    const right = new THREE.Vector3(), upv = new THREE.Vector3(), fwd = new THREE.Vector3(), target = new THREE.Vector3(), d = new THREE.Vector3();
    const t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
    t1.crossVectors(a.sunDir, Math.abs(a.sunDir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
    t2.crossVectors(a.sunDir, t1);
    for (let i = 0; i < n; i++) {
      const k = i + 1;
      o.shutter?.((i + 0.5) / n);
      if (o.shutter) cam.updateMatrixWorld(true);
      cam.matrixWorld.extractBasis(right, upv, fwd);
      target.copy(cam.position).addScaledVector(fwd, -o.focusDistance);
      shared.uJitter.value = (i * 0.61803) % 1;
      // lens position
      const lr = Math.sqrt(halton(k, 5)) * o.aperture, la = halton(k, 7) * 2 * Math.PI;
      c.position.copy(cam.position).addScaledVector(right, Math.cos(la) * lr).addScaledVector(upv, Math.sin(la) * lr);
      c.quaternion.copy(cam.quaternion); c.fov = cam.fov; c.near = cam.near;
      if (o.aperture > 0) { c.up.copy(upv); c.lookAt(target); }
      c.setViewOffset(this.width, this.height, halton(k, 2) - 0.5, halton(k, 3) - 0.5, this.width, this.height);
      c.updateMatrixWorld(true);
      // a point on the sun's disc
      const sr = Math.sqrt(halton(k, 11)) * 0.0075, sa = halton(k, 13) * 2 * Math.PI;
      d.copy(a.sunDir).addScaledVector(t1, Math.cos(sa) * sr).addScaledVector(t2, Math.sin(sa) * sr).normalize();
      a.aim(a.sun, d, f.center, f.radius, f.height);
      // a direction in the sky, spread evenly over the half sphere
      const y = ((i * 0.61803398875) % 1) * 0.97 + 0.03, ang = i * 2.399963 + 0.7, r = Math.sqrt(1 - y * y);
      d.set(r * Math.cos(ang), y, r * Math.sin(ang));
      a.aim(a.skyProbe, d, f.center, f.radius, f.height);
      this.scene(c, this.single, true);
      const u = this.add.uniforms;
      u.uWarm!.value = this.shimmer(c, this.single) ? 1 : 0; u.warm!.value = this.warm.texture;
      u.t!.value = this.single.texture;
      u.w!.value = 1 / n;
      this.draw(this.add, this.sum);
      if (i % this.gulp === this.gulp - 1) { this.progress?.((i + 1) / n); await this.catchUp(); }
    }
    a.skyProbe.visible = false; shared.uJitter.value = 0;
    this.finish(this.sum.texture, null, false, o.seconds);
  }
}

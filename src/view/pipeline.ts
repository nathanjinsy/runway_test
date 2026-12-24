import * as THREE from 'three';
import { shared, type Atmosphere } from '../world/atmosphere';

/** What the pipeline needs to know about the airport. */
export interface Stage {
  scene: THREE.Scene;
  atmosphere: Atmosphere;
  ground: { mesh: THREE.Mesh; uniforms: Record<string, THREE.IUniform> };
  /** Hidden while the wet-ground reflection is drawn. */
  notReflected: THREE.Object3D[];
  /** Everything whose sprite or line size depends on the picture height. */
  pixelScaled: Record<string, THREE.IUniform>[];
  /** Area that needs sharp shadows. */
  focus: { center: THREE.Vector3; radius: number; height: number };
}

export interface FilmOptions {
  samples: number;
  /** Lens opening in metres; 0 keeps everything sharp. */
  aperture: number;
  /** Distance in metres that stays sharp. */
  focusDistance: number;
  /** Moves the scene to a moment within the frame, 0 to 1, for motion blur. */
  shutter?: (t: number) => void;
}

const FULL = /* glsl */ 'varying vec2 vU; void main() { vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const halton = (i: number, b: number) => { let f = 1, r = 0; for (let k = i; k > 0; k = Math.floor(k / b)) { f /= b; r += f * (k % b); } return r; };

export class Pipeline {
  width = 1; height = 1;
  bloom = 0.08;
  exposure = 1;
  msaa = 4;
  private main!: THREE.WebGLRenderTarget;
  private single: THREE.WebGLRenderTarget | null = null;
  private sum: THREE.WebGLRenderTarget | null = null;
  private refl!: THREE.WebGLRenderTarget;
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
  private add = this.pass({ t: { value: null }, w: { value: 1 } }, 'uniform sampler2D t; uniform float w; varying vec2 vU; void main() { vec3 c = texture2D(t, vU).rgb; c = c / max(1.0, max(c.r, max(c.g, c.b)) / 220.0); gl_FragColor = vec4(c * w, w); }', THREE.AdditiveBlending);
  private out = this.pass({ t: { value: null }, b: { value: null }, uBloom: { value: 0 }, uExp: { value: 1 }, uSeed: { value: 0 }, uAspect: { value: 1 }, uGrain: { value: 0.012 }, uLook: { value: new THREE.Vector3(1.46, 1.36, 0.14) }, uPx: { value: new THREE.Vector2() } }, /* glsl */ `
    uniform sampler2D t, b; uniform float uBloom, uExp, uSeed, uAspect, uGrain; uniform vec3 uLook; uniform vec2 uPx; varying vec2 vU;
    // AgX, the film-like curve three.js also ships, with a little more contrast and colour
    vec3 curve(vec3 x) { vec3 x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
    vec3 agx(vec3 c) {
      const mat3 toRec = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956), fromRec = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
      const mat3 inset = mat3(0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859);
      const mat3 outset = mat3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405);
      c = inset * (toRec * c); c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.500000, 0.0, 1.0); c = curve(c);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = pow(max(c, 0.0), vec3(uLook.x)); c = l + uLook.y * (c - l) + (uLook.x - 1.0) * 0.0;
      c = outset * c; c = pow(max(c, 0.0), vec3(2.2)); return clamp(fromRec * c, 0.0, 1.0); }
    float h(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
    void main() {
      vec3 c = texture2D(t, vU).rgb; c = mix(c, texture2D(b, vU).rgb, uBloom);
      vec2 v = (vU - 0.5) * vec2(min(uAspect, 1.8) / 1.8 * 1.05, 1.0); c *= 1.0 - uLook.z * smoothstep(0.12, 0.62, dot(v, v));
      c = agx(c * uExp); 
      c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      c = mix(c, smoothstep(0.0, 0.97, c), 0.42); // a gentle S-curve: deeper shadows, cleaner whites
      float g = h(gl_FragCoord.xy + uSeed) + h(gl_FragCoord.yx + uSeed * 1.7) - 1.0;
      gl_FragColor = vec4(c + g * uGrain * (0.35 + c * (1.0 - c) * 2.6), 1.0); }`);
  private frame = 0;

  constructor(readonly renderer: THREE.WebGLRenderer, readonly stage: Stage) {
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  private pass(uniforms: Record<string, THREE.IUniform>, fragmentShader: string, blending: THREE.Blending = THREE.NoBlending): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({ uniforms, vertexShader: FULL, fragmentShader, depthTest: false, depthWrite: false, blending, transparent: blending !== THREE.NoBlending, premultipliedAlpha: true });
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
    this.main = new THREE.WebGLRenderTarget(w, h, { ...opt, samples: this.msaa });
    this.refl = new THREE.WebGLRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), opt);
    let bw = Math.ceil(w / 4), bh = Math.ceil(h / 4);
    for (let i = 0; i < 6 && bw > 4 && bh > 4; i++) { this.chain.push(new THREE.WebGLRenderTarget(bw, bh, { ...opt, depthBuffer: false })); bw = Math.ceil(bw / 2); bh = Math.ceil(bh / 2); }
  }
  private dispose() {
    for (const t of [this.main, this.refl, this.single, this.sum, ...this.chain]) t?.dispose();
    this.single = this.sum = null; this.chain = [];
  }

  /** Mirrored view of buildings, aircraft and lamps, used by damp ground. */
  private reflect(cam: THREE.PerspectiveCamera) {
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
    const hidden = this.stage.notReflected.filter((o) => o.visible);
    for (const o of hidden) o.visible = false;
    this.renderer.setRenderTarget(this.refl);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.stage.scene, m);
    for (const o of hidden) o.visible = true;
    g.uRefl!.value = this.refl.texture;
  }

  private scene(cam: THREE.PerspectiveCamera, target: THREE.WebGLRenderTarget) {
    this.stage.ground.uniforms.uRes!.value.set(this.width, this.height);
    // shadows are drawn once and shared by the reflection and the main picture
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.reflect(cam);
    this.renderer.setRenderTarget(target);
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.clear();
    this.renderer.render(this.stage.scene, cam);
  }

  private finish(source: THREE.Texture, target: THREE.WebGLRenderTarget | null) {
    const d = this.down.uniforms, u = this.up.uniforms, c = this.chain;
    let src = source, w = this.width, h = this.height;
    c.forEach((t, i) => { d.t!.value = src; d.px!.value.set(1 / w, 1 / h); d.k!.value = i === 0 ? 1 : 0; this.draw(this.down, t); src = t.texture; w = t.width; h = t.height; });
    for (let i = c.length - 1; i > 0; i--) { u.t!.value = c[i]!.texture; u.px!.value.set(1 / c[i]!.width, 1 / c[i]!.height); this.draw(this.up, c[i - 1]!); }
    const o = this.out.uniforms;
    // the halo picture is a sum of several blurs, so divide by how many there are
    o.t!.value = source; o.b!.value = c[0]!.texture; o.uBloom!.value = this.bloom / 3; o.uExp!.value = this.exposure; o.uSeed!.value = (this.frame * 7.13) % 97; o.uAspect!.value = this.width / this.height;
    this.draw(this.out, target);
  }

  private prepare(cam: THREE.PerspectiveCamera) {
    this.frame++;
    this.renderer.autoClear = false;
    cam.updateMatrixWorld(true);
    const s = (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) / this.height;
    for (const u of this.stage.pixelScaled) u.uPxScale!.value = s;
  }

  live(cam: THREE.PerspectiveCamera) {
    this.prepare(cam);
    const { atmosphere: a, focus: f } = this.stage;
    a.skyProbe.visible = false;
    shared.uSkySample.value = 0;
    this.shadow(a.sun, 2048);
    a.focusShadow(f.center, f.radius, f.height);
    this.scene(cam, this.main);
    this.finish(this.main.texture, null);
  }

  private shadow(l: THREE.DirectionalLight, size: number) {
    if (l.shadow.mapSize.x !== size) { l.shadow.mapSize.set(size, size); l.shadow.map?.dispose(); l.shadow.map = null; }
  }

  /** Averages many renders of one frame: soft shadows, sky shading, depth of field, motion blur and clean edges in one go. */
  async film(cam: THREE.PerspectiveCamera, o: FilmOptions): Promise<void> {
    this.prepare(cam);
    const { atmosphere: a, focus: f } = this.stage;
    const opt = { type: THREE.HalfFloatType, generateMipmaps: false } as const;
    this.single ??= new THREE.WebGLRenderTarget(this.width, this.height, opt);
    this.sum ??= new THREE.WebGLRenderTarget(this.width, this.height, { type: THREE.FloatType, depthBuffer: false, generateMipmaps: false });
    a.skyProbe.visible = true;
    shared.uSkySample.value = 1;
    this.shadow(a.sun, 4096); this.shadow(a.skyProbe, 2048);
    this.renderer.setRenderTarget(this.sum);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    const c = cam.clone(), n = o.samples;
    const right = new THREE.Vector3(), upv = new THREE.Vector3(), fwd = new THREE.Vector3(), target = new THREE.Vector3(), d = new THREE.Vector3();
    cam.matrixWorld.extractBasis(right, upv, fwd);
    target.copy(cam.position).addScaledVector(fwd, -o.focusDistance);
    const t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
    t1.crossVectors(a.sunDir, Math.abs(a.sunDir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
    t2.crossVectors(a.sunDir, t1);
    for (let i = 0; i < n; i++) {
      const k = i + 1;
      o.shutter?.((i + 0.5) / n);
      // lens position
      const lr = Math.sqrt(halton(k, 5)) * o.aperture, la = halton(k, 7) * 2 * Math.PI;
      c.position.copy(cam.position).addScaledVector(right, Math.cos(la) * lr).addScaledVector(upv, Math.sin(la) * lr);
      c.quaternion.copy(cam.quaternion);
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
      this.scene(c, this.single);
      this.add.uniforms.t!.value = this.single.texture;
      this.add.uniforms.w!.value = 1 / n;
      this.draw(this.add, this.sum);
      if (i % 8 === 7) await new Promise((ok) => setTimeout(ok, 0));
    }
    a.skyProbe.visible = false;
    this.finish(this.sum.texture, null);
  }
}

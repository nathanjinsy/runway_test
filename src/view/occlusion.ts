import * as THREE from 'three';

/** For pictures of which only the depth counts. One for all, so that its shader is compiled only once. */
export const plain = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

/**
 * Soft contact shading on the ground: how much sky each spot sees past the given objects.
 * Renders the objects from many directions once at start-up and averages the shadows. Several results can share one
 * texture side by side: `share` gives the texture and the column to fill.
 */
export function bakeGroundOcclusion(renderer: THREE.WebGLRenderer, objects: THREE.Object3D, rect: readonly [number, number, number, number], width: number, height: number, tall: number, share?: { target: THREE.WebGLRenderTarget; column: number }, count = 72): THREE.Texture {
  const [x0, z0, x1, z1] = rect;
  const S = 1536;
  const depth = new THREE.WebGLRenderTarget(S, S, { depthTexture: new THREE.DepthTexture(S, S, THREE.UnsignedIntType), generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const sum = share?.target ?? new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false });
  if (share) { sum.viewport.set(share.column * width, 0, width, height); sum.scissor.copy(sum.viewport); sum.scissorTest = true; }
  const scene = new THREE.Scene();
  const parent = objects.parent;
  scene.add(objects);
  scene.overrideMaterial = plain;
  const cam = new THREE.OrthographicCamera();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    uniforms: { uDepth: { value: depth.depthTexture }, uM: { value: new THREE.Matrix4() }, uRect: { value: new THREE.Vector4(x0, z0, x1 - x0, z1 - z0) }, uW: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `varying vec2 vU; uniform sampler2D uDepth; uniform mat4 uM; uniform vec4 uRect; uniform float uW;
      float lit(vec2 p, float z) { return step(z, texture2D(uDepth, p).r); }
      void main() {
        vec4 c = uM * vec4(uRect.x + vU.x * uRect.z, 0.02, uRect.y + (1.0 - vU.y) * uRect.w, 1.0); vec3 q = c.xyz * 0.5 + 0.5; q.z -= 0.0004;
        vec2 t = vec2(1.0 / ${S}.0), f = fract(q.xy / t - 0.5), b = (floor(q.xy / t - 0.5) + 0.5) * t;
        float l = mix(mix(lit(b, q.z), lit(b + vec2(t.x, 0.0), q.z), f.x), mix(lit(b + vec2(0.0, t.y), q.z), lit(b + t, q.z), f.x), f.y);
        gl_FragColor = vec4(vec3(l * uW), 1.0); }`,
  }));
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const prev = renderer.getRenderTarget(), auto = renderer.autoClear, shadows = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(sum);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  const c = new THREE.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const reach = Math.hypot(x1 - x0, z1 - z0) / 2;
  let total = 0;
  const dirs: [THREE.Vector3, number][] = [];
  for (let i = 0; i < count; i++) {
    // cosine-weighted directions, spread evenly, so every one counts the same
    const u = (i + 0.5) / count, a = i * 2.399963, r = Math.sqrt(u);
    const y = Math.max(0.12, Math.sqrt(1 - u));
    dirs.push([new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a)).normalize(), 1]);
    total += 1;
  }
  const v = new THREE.Vector3();
  for (const [d, w] of dirs) {
    cam.position.copy(c).addScaledVector(d, reach + tall * 8);
    cam.up.set(0, 0, -1);
    cam.lookAt(c);
    cam.updateMatrixWorld();
    // fit the view to the rectangle seen from this direction
    let mx = 0, my = 0;
    for (const x of [x0, x1]) for (const z of [z0, z1]) { v.set(x, 0, z).applyMatrix4(cam.matrixWorldInverse); mx = Math.max(mx, Math.abs(v.x)); my = Math.max(my, Math.abs(v.y)); }
    cam.left = -mx; cam.right = mx; cam.top = my; cam.bottom = -my; cam.near = 0; cam.far = (reach + tall * 8) * 2;
    cam.updateProjectionMatrix();
    renderer.autoClear = true;
    renderer.setRenderTarget(depth);
    renderer.render(scene, cam);
    quad.material.uniforms.uM!.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    quad.material.uniforms.uW!.value = w / total;
    renderer.autoClear = false;
    renderer.setRenderTarget(sum);
    renderer.render(quadScene, quadCam);
  }
  renderer.setRenderTarget(prev);
  renderer.autoClear = auto;
  renderer.shadowMap.autoUpdate = shadows;
  if (parent) parent.add(objects); else scene.remove(objects);
  depth.dispose();
  return sum.texture;
}

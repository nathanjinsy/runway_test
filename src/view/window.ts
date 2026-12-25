import * as THREE from 'three';
import { shared } from '../world/atmosphere';

/** The rim of a cabin window, right in front of the camera and therefore out of focus. */
export class WindowFrame {
  readonly mesh: THREE.Mesh;
  private readonly u = { uAspect: { value: 1.7 }, uSide: { value: 1 }, uTurnAway: { value: new THREE.Vector2() } };
  constructor() {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, uniforms: { ...shared, ...this.u },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `uniform float uAspect, uSide; uniform vec3 uUpLight, uSunColor; uniform vec2 uInside; varying vec2 vP;
        float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
        void main() {
          vec2 p = vP * vec2(uAspect, 1.0); p.x += 0.03 * uSide; float w = min(uAspect * 0.93, 1.42);
          float d = box(p, vec2(w, 0.97), 0.46);               // edge of the opening
          float a = smoothstep(-0.085, 0.05, d); if (a < 0.003) discard;
          // a deep, rounded rim of pale plastic: lit by the daylight outside, darker towards the cabin
          vec3 day = mix(vec3(dot(uUpLight, vec3(0.333))), uUpLight, 0.35) * 0.34 + uSunColor * 0.03, lamp = vec3(1.0, 0.82, 0.62) * uInside.x * 0.16;
          float rim = exp(-max(d, 0.0) * 6.5), low = 0.72 + 0.28 * smoothstep(-0.9, 0.9, -p.y);
          vec3 c = vec3(0.80, 0.79, 0.76) * (day * (0.30 + 0.95 * rim) * low + lamp * (0.35 + 0.65 * smoothstep(0.0, 0.35, d)));
          c *= 1.0 - 0.5 * exp(-pow((d - 0.16) * 26.0, 2.0));   // seam between rim and wall
          gl_FragColor = vec4(c, a);
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1000; this.mesh.visible = false;
  }
  /** Freighters have no windows; there the camera sits outside without a rim. */
  update(cam: THREE.PerspectiveCamera, hasWindow: boolean, side: number) { this.u.uAspect.value = cam.aspect; this.u.uSide.value = side; this.mesh.visible = hasWindow; }
}

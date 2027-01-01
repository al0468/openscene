// Geometry and materials for tubes and ribbons, and the full-frame finishing shader.
import * as THREE from "three";
import type { V3 } from "../../core/spec.js";

const SIDES = 14, CAP = 5;

/** Buffers for a capped tube with `points` path points; fill them with `shapeTube`. */
export function tubeGeometry(points: number): THREE.BufferGeometry {
  const rings = points + CAP * 2;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(rings * SIDES * 3), 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(rings * SIDES * 3), 3));
  const index: number[] = [];
  for (let j = 0; j + 1 < rings; j++) for (let k = 0; k < SIDES; k++) {
    const a = j * SIDES + k, b = j * SIDES + ((k + 1) % SIDES), c = a + SIDES, d = b + SIDES;
    index.push(a, b, c, b, d, c);
  }
  geometry.setIndex(index);
  return geometry;
}

export function shapeTube(geometry: THREE.BufferGeometry, path: readonly V3[], radii: readonly number[]): void {
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const normal = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const points = path.map((p) => new THREE.Vector3(...p));
  const tangents = points.map((_, i) => points[Math.min(i + 1, points.length - 1)]!.clone().sub(points[Math.max(i - 1, 0)]!));
  tangents.forEach((t) => (t.lengthSq() < 1e-12 ? t.set(0, 0, 1) : t.normalize()));
  // Carry one side direction along the path so the surface does not twist.
  const sides: THREE.Vector3[] = [];
  let side = new THREE.Vector3(1, 0, 0);
  if (Math.abs(tangents[0]!.x) > 0.9) side.set(0, 1, 0);
  tangents.forEach((t, i) => {
    if (i > 0) side = side.clone().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(tangents[i - 1]!, t));
    side = side.clone().addScaledVector(t, -side.dot(t)).normalize();
    sides.push(side);
  });
  let v = 0;
  const out = new THREE.Vector3(), n = new THREE.Vector3(), other = new THREE.Vector3();
  const ring = (i: number, angle: number) => {
    const t = tangents[i]!, s = sides[i]!, r = radii[i]!;
    other.crossVectors(t, s);
    for (let k = 0; k < SIDES; k++) {
      const a = (k / SIDES) * Math.PI * 2;
      n.copy(s).multiplyScalar(Math.cos(a) * Math.cos(angle)).addScaledVector(other, Math.sin(a) * Math.cos(angle)).addScaledVector(t, Math.sin(angle));
      out.copy(points[i]!).addScaledVector(n, r);
      position.setXYZ(v, out.x, out.y, out.z);
      normal.setXYZ(v, n.x, n.y, n.z);
      v++;
    }
  };
  for (let c = 0; c < CAP; c++) ring(0, -Math.PI / 2 + (c / CAP) * (Math.PI / 2));
  for (let i = 0; i < points.length; i++) ring(i, 0);
  for (let c = 1; c <= CAP; c++) ring(points.length - 1, (c / CAP) * (Math.PI / 2));
  position.needsUpdate = normal.needsUpdate = true;
}

export const FINISH_SHADER = {
  uniforms: {
    tDiffuse: { value: null }, size: { value: new THREE.Vector2(1, 1) }, center: { value: new THREE.Vector2(0.5, 0.5) },
    radialStrength: { value: 0 }, aberration: { value: 0 }, vignette: { value: 0 }, saturation: { value: 1 }, contrast: { value: 1 },
    impact: { value: 0 }, impactColor: { value: new THREE.Color(1, 1, 1) }, flash: { value: 0 }, flashColor: { value: new THREE.Color(1, 1, 1) },
  },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `
uniform sampler2D tDiffuse; uniform vec2 size; uniform vec2 center;
uniform float radialStrength; uniform float aberration; uniform float vignette; uniform float saturation; uniform float contrast;
uniform float impact; uniform vec3 impactColor; uniform float flash; uniform vec3 flashColor;
varying vec2 vUv;
void main() {
  vec2 d = vUv - center;
  vec3 col = vec3(0.0);
  if (radialStrength > 0.001) {
    for (int i = 0; i < 9; i++) col += texture2D(tDiffuse, center + d * (1.0 - radialStrength * float(i) / 8.0)).rgb;
    col /= 9.0;
  } else col = texture2D(tDiffuse, vUv).rgb;
  if (aberration > 0.05) {
    vec2 shift = (vUv - 0.5) * aberration * 2.0 / size;
    col.r = mix(col.r, texture2D(tDiffuse, vUv + shift).r, 0.85);
    col.b = mix(col.b, texture2D(tDiffuse, vUv - shift).b, 0.85);
  }
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(luma), col, saturation);
  col = clamp((col - 0.5) * contrast + 0.5, 0.0, 1.0);
  if (impact > 0.001) col = mix(col, mix(vec3(0.015, 0.0, 0.01), impactColor, smoothstep(0.5, 0.56, luma)), impact);
  vec2 q = (vUv - 0.5) * vec2(size.x / size.y, 1.0);
  col *= 1.0 - vignette * smoothstep(0.42, 1.05, length(q));
  // An exposure burst: highlights blow out while the darks keep their depth (a plain mix turns them grey).
  if (flash > 0.0) col = min(col * (1.0 + 1.2 * flash) + flashColor * flash * (0.12 + 0.45 * flash), 1.0);
  gl_FragColor = vec4(col, 1.0);
}`,
};

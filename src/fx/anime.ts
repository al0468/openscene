// Anime-style combat effects: slash arcs, limb trails, impact bursts, fireballs, dust, auras.
// Every function is pure (same inputs, same picture) and returns primitives for one moment.
import type { Primitive } from "../core/object.js";
import { Camera, type CameraState } from "../core/camera.js";
import { add, cross, mul, norm, sub, len, type Vec3 } from "../core/vec3.js";
import { noise } from "./vfx.js";

/** The camera's position and screen axes, so flat effects can turn to face it. */
export interface CameraBasis { eye: Vec3; forward: Vec3; right: Vec3; up: Vec3 }

export function cameraBasis(state: CameraState, width = 1280, height = 720): CameraBasis {
  const spec = new Camera(state, width, height).toSpec();
  const eye: Vec3 = [spec.position[0], spec.position[1], spec.position[2]];
  const forward = norm(sub(spec.target, eye));
  const right = norm(cross(forward, spec.up));
  return { eye, forward, right, up: cross(right, forward) };
}

export interface Stroke { color: string; opacity?: number; intensity?: number; additive?: boolean; depthTest?: boolean }

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const easeOut = (u: number) => 1 - (1 - clamp(u)) ** 3;

/** A ribbon along `points` that always faces the camera; `widths` shapes it (0 gives a sharp tip). */
export function streak(basis: CameraBasis, points: readonly Vec3[], widths: readonly number[], style: Stroke, alphas?: number[]): Primitive {
  const left: Vec3[] = [], right: Vec3[] = [];
  points.forEach((p, i) => {
    const along = sub(points[Math.min(i + 1, points.length - 1)]!, points[Math.max(i - 1, 0)]!);
    let side = cross(along, sub(basis.eye, p));
    side = len(side) < 1e-9 ? basis.up : norm(side);
    left.push(add(p, mul(side, widths[i]! / 2)));
    right.push(add(p, mul(side, -widths[i]! / 2)));
  });
  return {
    kind: "ribbon", left, right, alphas: alphas ?? points.map(() => 1), color: style.color,
    opacity: style.opacity ?? 1, intensity: style.intensity ?? 1, additive: style.additive ?? false, depthTest: style.depthTest ?? true,
  };
}

export interface SlashOptions { color: string; core?: string; width?: number; sweep?: number; life?: number; opacity?: number }

/**
 * A crescent slash in the plane spanned by unit vectors `u` and `v`: its head sweeps from angle `from` to `to`
 * (degrees) in `sweep` seconds, then the tail catches up and it fades.
 */
export function slashArc(center: Vec3, u: Vec3, v: Vec3, radius: number, from: number, to: number, age: number, { color, core = "#ffffff", width = 0.34, sweep = 0.07, life = 0.3, opacity = 1 }: SlashOptions): Primitive[] {
  if (age < 0 || age > life) return [];
  const head = from + (to - from) * easeOut(age / sweep);
  const tail = from + (to - from) * easeOut((age - sweep * 0.7) / (life - sweep * 0.7)) * 0.92;
  const fade = 1 - clamp((age - life * 0.6) / (life * 0.4));
  const steps = 26;
  const layer = (offset: number, scale: number, style: Stroke, power: number): Primitive => {
    const left: Vec3[] = [], right: Vec3[] = [], alphas: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const s = i / steps;
      const angle = ((tail + (head - tail) * s) * Math.PI) / 180;
      const dir = add(mul(u, Math.cos(angle)), mul(v, Math.sin(angle)));
      const w = width * scale * s ** 1.15 * Math.min(1, (1 - s) / 0.12 + 0.12);
      left.push(add(center, mul(dir, radius + offset + w / 2)));
      right.push(add(center, mul(dir, radius + offset - w / 2)));
      alphas.push(s ** power);
    }
    return { kind: "ribbon", left, right, alphas, color: style.color, opacity: (style.opacity ?? 1) * fade * opacity, intensity: style.intensity ?? 1, additive: style.additive ?? false, depthTest: true };
  };
  return [
    layer(0, 1, { color, opacity: 0.92 }, 0.7),
    layer(width * 0.16, 0.45, { color, intensity: 1.5, additive: true, opacity: 0.8 }, 0.9),
    layer(width * 0.2, 0.2, { color: core, intensity: 1.7, additive: true }, 1.3),
  ];
}

export interface TrailOptions { color: string; core?: string; width?: number; length?: number; steps?: number; opacity?: number; minSpeed?: number }

/** A tapered trail behind a moving point; `at(time)` gives its position. Nothing is drawn while it moves slowly. */
export function limbTrail(basis: CameraBasis, at: (time: number) => Vec3, t: number, { color, core, width = 0.15, length = 0.11, steps = 12, opacity = 0.9, minSpeed = 3.5 }: TrailOptions): Primitive[] {
  const points = Array.from({ length: steps + 1 }, (_, i) => at(t - (i / steps) * length));
  let travelled = 0;
  for (let i = 0; i < steps; i++) travelled += len(sub(points[i]!, points[i + 1]!));
  const strength = clamp((travelled / length - minSpeed) / minSpeed);
  if (strength <= 0) return [];
  const widths = points.map((_, i) => width * (1 - i / steps) ** 0.75 * (i === 0 ? 0.65 : 1));
  const alphas = points.map((_, i) => (1 - i / steps) ** 0.8);
  const out = [streak(basis, points, widths, { color, opacity: opacity * strength }, alphas)];
  if (core) out.push(streak(basis, points, widths.map((w) => w * 0.28), { color: core, opacity: strength * 0.85, additive: true, intensity: 1.15 }, alphas));
  return out;
}

export interface NeedleOptions { life?: number; count?: number; reach?: number; width?: number; color?: string; seed?: number }

/** Sharp lines bursting outwards from a point, flat on the screen. */
export function needles(basis: CameraBasis, at: Vec3, age: number, { life = 0.2, count = 20, reach = 2, width = 0.07, color = "#ffd27a", seed = 1 }: NeedleOptions = {}): Primitive[] {
  if (age < 0 || age > life) return [];
  const u = age / life;
  return Array.from({ length: count }, (_, i) => {
    const angle = ((i + noise(seed + i * 3) * 0.8) / count) * Math.PI * 2;
    const dir = add(mul(basis.right, Math.cos(angle)), mul(basis.up, Math.sin(angle)));
    const start = reach * (0.12 + 0.55 * noise(seed + i * 3 + 1) * easeOut(u));
    const length = reach * (0.3 + 0.7 * noise(seed + i * 3 + 2)) * (1 - u * 0.7);
    const points = [0, 0.3, 1].map((s) => add(at, mul(dir, start + length * s)));
    return streak(basis, points, [0, width * (1 - u * 0.6), 0], { color: i % 3 ? color : "#ffffff", additive: true, intensity: 1.6, opacity: 1 - u * u, depthTest: false });
  });
}

export interface SparkOptions { count?: number; speed?: number; life?: number; color?: string; width?: number; gravity?: number; seed?: number; towards?: Vec3 }

/** Hot streaks thrown from a point, falling under gravity. `towards` aims them (a spray instead of a sphere). */
export function sparks(basis: CameraBasis, at: Vec3, age: number, { count = 18, speed = 5, life = 0.45, color = "#ffb040", width = 0.045, gravity = 9, seed = 1, towards }: SparkOptions = {}): Primitive[] {
  if (age < 0 || age > life) return [];
  const out: Primitive[] = [];
  for (let i = 0; i < count; i++) {
    const own = life * (0.55 + 0.45 * noise(seed + i + 7));
    if (age > own) continue;
    const a = noise(seed + i) * Math.PI * 2, z = noise(seed + i + 50) * 2 - 1, c = Math.sqrt(1 - z * z);
    let dir: Vec3 = [c * Math.cos(a), c * Math.sin(a), z];
    if (towards) dir = norm(add(mul(dir, 0.55), norm(towards)));
    const v = speed * (0.35 + noise(seed + i + 99));
    const position = (s: number): Vec3 => {
      const d = v * s * (1 - (0.4 * s) / own);
      return [at[0] + dir[0] * d, at[1] + dir[1] * d, Math.max(0.03, at[2] + dir[2] * d - (gravity / 2) * s * s)];
    };
    const points = [Math.max(0, age - 0.05), Math.max(0, age - 0.025), age].map(position);
    out.push(streak(basis, points, [0, width * 0.8, width], { color, additive: true, intensity: 1.8, opacity: 1 - (age / own) ** 2 }));
  }
  return out;
}

export interface ImpactOptions { size?: number; color?: string; seed?: number }

/** A hit: flash of light, star, shock ring, needles and sparks. `age` is seconds since contact. */
export function animeImpact(basis: CameraBasis, at: Vec3, age: number, { size = 1, color = "#ffb347", seed = 1 }: ImpactOptions = {}): Primitive[] {
  if (age < 0 || age > 0.6) return [];
  const out: Primitive[] = [];
  const glow = (scale: number, tint: string, opacity: number, intensity: number): Primitive =>
    ({ kind: "sprite", at, size: scale, texture: "glow", color: tint, opacity, intensity, additive: true, depthTest: false });
  if (age < 0.24) {
    const k = age / 0.24;
    out.push(glow(size * (0.7 + 1.2 * easeOut(k)), color, 0.7 * (1 - k * k), 1), glow(size * (0.45 - 0.3 * k), "#fffbe8", 0.85 * (1 - k), 1.05));
  }
  if (age < 0.14) out.push({ kind: "sprite", at, size: size * (1.3 + age * 5), texture: "star", color: "#fff8e0", opacity: 0.9 * (1 - age / 0.14), intensity: 1.1, rotation: noise(seed) * Math.PI, additive: true, depthTest: false });
  if (age < 0.3) out.push({ kind: "sprite", at, size: size * (0.4 + 3.6 * easeOut(age / 0.3)), texture: "ring", color, opacity: 0.8 * (1 - age / 0.3) ** 1.5, intensity: 1, additive: true, depthTest: false });
  out.push(...needles(basis, at, age, { reach: size * 1.7, count: Math.round(12 + size * 8), width: 0.065 * size, color, seed: seed + 11 }));
  out.push(...sparks(basis, at, age, { count: Math.round(12 + size * 14), speed: 3.5 + size * 2.5, life: 0.3 + size * 0.14, color, seed: seed + 23 }));
  return out;
}

export interface BlastOptions { radius?: number; life?: number; seed?: number }

/** A ground explosion: glowing lumps of fire, rolling smoke and tumbling debris. */
export function animeFireball(at: Vec3, age: number, { radius = 1.5, life = 1.2, seed = 7 }: BlastOptions = {}): Primitive[] {
  if (age < 0 || age > life) return [];
  const u = age / life;
  const grow = easeOut(age / (life * 0.45));
  const out: Primitive[] = [];
  const place = (i: number, spread: number, lift: number): Vec3 => {
    const a = noise(seed + i) * Math.PI * 2, d = radius * spread * grow * Math.sqrt(noise(seed + i + 20));
    return [at[0] + Math.cos(a) * d, at[1] + Math.sin(a) * d * 0.7, at[2] + radius * lift * grow * noise(seed + i + 40) + radius * 0.25];
  };
  for (let i = 0; i < 11; i++) {
    const p = place(i + 100, 1.15, 1.2);
    out.push({ kind: "sprite", at: [p[0], p[1], p[2] + age * 0.8], size: radius * (0.45 + 0.55 * noise(seed + i + 140)) * (0.35 + grow), texture: "puff", color: i % 2 ? "#3b1a12" : "#5a2a18", opacity: 0.85 * (1 - clamp((u - 0.55) / 0.45)), rotation: noise(seed + i) * 6 });
  }
  const heat = u < 0.2 ? "#fff0b8" : u < 0.45 ? "#ffa524" : "#e8430a";
  for (let i = 0; i < 12; i++) {
    out.push({ kind: "sprite", at: place(i, 0.8, 0.9), size: radius * (0.3 + 0.45 * noise(seed + i + 60)) * (0.45 + grow) * (1 - u * 0.55), texture: "puff", color: i % 3 ? heat : "#ff7a10", opacity: (1 - u) ** 1.4, intensity: 1.15, rotation: noise(seed + i + 3) * 6, additive: true });
  }
  out.push({ kind: "sprite", at: [at[0], at[1], at[2] + radius * 0.6], size: radius * (2.2 + 2 * grow), texture: "glow", color: "#ff7a1a", opacity: (1 - u) ** 2, intensity: 1.3, additive: true });
  for (let i = 0; i < 16; i++) {
    const a = noise(seed + i + 200) * 6.283, v = radius * (1 + 2.2 * noise(seed + i + 230)), vz = 2 + 5 * noise(seed + i + 260), s = 0.05 + 0.11 * noise(seed + i + 290);
    const z = at[2] + vz * age - 4.9 * age * age;
    if (z > 0) out.push({ kind: "mesh", geometry: { kind: "box", size: [s, s * 0.7, s] }, at: [at[0] + Math.cos(a) * v * age, at[1] + Math.sin(a) * v * age, z], rotation: [age * 9 + i, age * 7, i], color: i % 3 ? "#1c0905" : "#ff8a20", keepColor: true, shading: "flat" });
  }
  return out;
}

export interface DustOptions { radius?: number; count?: number; life?: number; color?: string; seed?: number }

/** Dust thrown out along the ground by a landing or a skid. */
export function dustRing(at: Vec3, age: number, { radius = 1.2, count = 12, life = 0.6, color = "#7a4a3a", seed = 5 }: DustOptions = {}): Primitive[] {
  if (age < 0 || age > life) return [];
  const u = age / life;
  return Array.from({ length: count }, (_, i) => {
    const a = ((i + noise(seed + i)) / count) * Math.PI * 2, r = radius * easeOut(u) * (0.55 + 0.6 * noise(seed + i + 30));
    const size = (0.14 + 0.34 * easeOut(u)) * (0.6 + 0.7 * noise(seed + i + 60));
    return { kind: "sprite", at: [at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r, 0.05 + size * 0.22 + u * 0.2 * noise(seed + i + 90)], size: [size * 1.5, size * 0.75], texture: "puff", color, opacity: 0.55 * (1 - u) ** 1.3, rotation: (noise(seed + i + 4) - 0.5) * 0.6 } as Primitive;
  });
}

/** Cracks and a fading hot glow left on the floor. */
export function groundCrack(at: Vec3, age: number, size = 2): Primitive[] {
  if (age < 0) return [];
  const grow = easeOut(age / 0.12);
  const flat = (texture: "crack" | "glow", scale: number, color: string, opacity: number, additive: boolean): Primitive =>
    ({ kind: "sprite", at: [at[0], at[1], 0.015], size: scale, texture, color, opacity, additive, flat: true, intensity: additive ? 1.3 : 1 });
  const out = [flat("crack", size * grow, "#120301", 0.9, false)];
  if (age < 0.9) out.push(flat("crack", size * grow * 0.95, "#ff7a1a", 1 - age / 0.9, true), flat("glow", size * 1.3, "#ff5a10", 0.7 * (1 - age / 0.9), true));
  return out;
}

/** A soft round shadow under a body; fainter the higher it is. */
export function contactShadow(at: Vec3, height: number, radius = 0.5): Primitive {
  return { kind: "sprite", at: [at[0], at[1], 0.01], size: radius * 2 * (1 + height * 0.2), texture: "shadow", color: "#000000", opacity: 0.75 * clamp(1 - height / 3.2), flat: true };
}

/** `away` pushes the flames that far behind the body, seen from the camera, so it stays readable. */
export interface AuraOptions { color?: string; inner?: string; strength?: number; seed?: number; away?: Vec3 }

/** Flames of energy rising off a body; give it the points (joints) they start from. */
export function flameAura(points: readonly Vec3[], t: number, { color = "#ff1a08", inner = "#ff8a30", strength = 1, seed = 9, away = [0, 0, 0] }: AuraOptions = {}): Primitive[] {
  if (strength <= 0 || !points.length) return [];
  const out: Primitive[] = [];
  points.forEach((p, i) => {
    for (let k = 0; k < 3; k++) {
      const phase = (t * 2.6 + noise(seed + i * 7 + k)) % 1;
      const x = p[0] + (noise(seed + i + k * 13) - 0.5) * 0.3, y = p[1] + (noise(seed + i + k * 17) - 0.5) * 0.3;
      const w = 0.24 * (1 - phase * 0.55);
      out.push({ kind: "sprite", at: [x + away[0], y + away[1], p[2] + 0.08 + phase * 0.65 + away[2]], size: [w, w * 2.3], texture: "flame", color: k === 2 ? inner : color, opacity: strength * (1 - phase) * 0.7, rotation: (noise(seed + i + k) - 0.5) * 0.5, intensity: 1.2, additive: true });
    }
  });
  const centre = mul(points.reduce((s, p) => add(s, p), [0, 0, 0] as Vec3), 1 / points.length);
  out.push({ kind: "sprite", at: add(centre, away), size: 2.6, texture: "glow", color, opacity: 0.4 * strength, additive: true });
  return out;
}

export interface EmberOptions { count?: number; center?: Vec3; size?: Vec3; seed?: number }

/** Small glowing specks drifting up through a box of air. */
export function glowEmbers(t: number, { count = 90, center = [0, 2, 2.5], size = [20, 14, 5], seed = 3 }: EmberOptions = {}): Primitive[] {
  return Array.from({ length: count }, (_, i) => {
    const z = (noise(seed + i + 2) * size[2] + t * (0.35 + noise(seed + i + 3))) % size[2];
    const at: Vec3 = [center[0] + (noise(seed + i) - 0.5) * size[0] + Math.sin(t * 2 + i) * 0.2, center[1] + (noise(seed + i + 1) - 0.5) * size[1], center[2] - size[2] / 2 + z];
    return { kind: "sprite", at, size: 0.05 + 0.07 * noise(seed + i + 4), texture: "glow", color: i % 3 ? "#ff8a20" : "#ffd080", intensity: 2.2, additive: true } as Primitive;
  });
}

export interface RushOptions { center: Vec3; direction: Vec3; count?: number; box?: Vec3; speed?: number; length?: number; width?: number; color?: string; opacity?: number; seed?: number }

/** Speed lines in the air: streaks racing past along `direction` around `center`. */
export function rushStreaks(basis: CameraBasis, t: number, { center, direction, count = 34, box = [9, 5, 4], speed = 26, length = 1.4, width = 0.028, color = "#ffe4c4", opacity = 0.8, seed = 17 }: RushOptions): Primitive[] {
  if (opacity <= 0) return [];
  const d = norm(direction);
  const span = box[0];
  return Array.from({ length: count }, (_, i) => {
    const along = ((t * speed * (0.7 + 0.6 * noise(seed + i + 1)) + noise(seed + i) * span) % span) - span / 2;
    const side: Vec3 = [0, (noise(seed + i + 2) - 0.5) * box[1], (noise(seed + i + 3) - 0.5) * box[2]];
    const middle = add(add(center, side), mul(d, along));
    const l = length * (0.5 + noise(seed + i + 4));
    const fade = 1 - Math.abs(along / (span / 2)) ** 3;
    return streak(basis, [add(middle, mul(d, -l / 2)), middle, add(middle, mul(d, l / 2))], [0, width, 0], { color, additive: true, intensity: 1.4, opacity: opacity * fade });
  });
}

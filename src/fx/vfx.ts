import { Dynamic, type Primitive } from "../core/object.js";
import { animateParam, type Animation } from "../core/animation.js";
import type { Vec3 } from "../core/vec3.js";

/** Deterministic pseudo random number in 0..1 (same frame, same picture). */
export const noise = (n: number): number => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** An object redrawn from the video time. Play `clock.animation` once at time 0. */
export function timed(duration: number, build: (t: number) => Primitive[]): { object: Dynamic; animation: Animation } {
  const object = new Dynamic((t) => build(t));
  return { object, animation: { ...animateParam(object, 0, duration, duration), introduces: object } };
}

const solid = (radius: number, at: Vec3, color: string, opacity: number): Primitive => ({ kind: "mesh", geometry: { kind: "sphere", radius }, at, color, keepColor: true, opacity, shading: "flat" });

/** Fading ribbon behind a moving segment (a hand or foot). `edge` returns the two ends at time t. */
export function trail(t: number, edge: (t: number) => [Vec3, Vec3], color: string, { length = 0.16, steps = 9, opacity = 0.85, minSpeed = 2.5 } = {}): Primitive[] {
  const out: Primitive[] = [];
  const dt = length / steps;
  for (let i = 0; i < steps; i++) {
    const a = edge(Math.max(0, t - i * dt)), b = edge(Math.max(0, t - (i + 1) * dt));
    if (Math.hypot(a[1][0] - b[1][0], a[1][1] - b[1][1], a[1][2] - b[1][2]) / dt < minSpeed) continue;
    out.push({ kind: "face", points: [a[0], a[1], b[1], b[0]], color, keepColor: true, opacity: opacity * (1 - i / steps) });
  }
  return out;
}

/** Sparks and a flash that fly out from an impact at time `start`. */
export function burst(t: number, start: number, at: Vec3, { color = "#ffd27a", count = 40, speed = 5, life = 0.5, seed = 1, size = 0.035, flash = 0.5 } = {}): Primitive[] {
  const age = t - start;
  if (age < 0 || age > life) return [];
  const u = age / life;
  const out: Primitive[] = [];
  for (let i = 0; i < count; i++) {
    const a = noise(seed + i) * Math.PI * 2, z = noise(seed + i + 50) * 2 - 1, v = speed * (0.35 + noise(seed + i + 99));
    const c = Math.sqrt(1 - z * z);
    const dir: Vec3 = [c * Math.cos(a), c * Math.sin(a), z];
    const d = v * age * (1 - u * 0.4);
    const head: Vec3 = [at[0] + dir[0] * d, at[1] + dir[1] * d, Math.max(0.02, at[2] + dir[2] * d - 2 * age * age)];
    const tail: Vec3 = [head[0] - dir[0] * v * 0.05, head[1] - dir[1] * v * 0.05, head[2] - dir[2] * v * 0.05];
    out.push({ kind: "path", points: [tail, head], color, keepColor: true, width: size * 90 * (1 - u), opacity: 1 - u, autoHide: true });
  }
  if (flash && age < 0.12) out.push(solid(flash * (0.4 + age * 6), at, "#fff6d8", 1 - age / 0.12));
  return out;
}

/** An expanding ring on the ground plane (or facing the y axis with `upright`). */
export function shockwave(t: number, start: number, at: Vec3, { color = "#ffe2b0", radius = 4, life = 0.45, upright = false, width = 6 } = {}): Primitive[] {
  const u = (t - start) / life;
  if (u < 0 || u > 1) return [];
  const r = radius * (1 - (1 - u) ** 3);
  const points = Array.from({ length: 65 }, (_, i): Vec3 => {
    const a = (i / 64) * Math.PI * 2;
    return upright ? [at[0] + r * Math.cos(a), at[1], at[2] + r * Math.sin(a)] : [at[0] + r * Math.cos(a), at[1] + r * Math.sin(a), at[2] + 0.03];
  });
  return [{ kind: "path", points, color, keepColor: true, width: width * (1 - u) + 1, opacity: 1 - u, autoHide: false }];
}

/** A rising, growing fireball with tumbling debris. */
export function fireball(t: number, start: number, at: Vec3, { radius = 2, life = 1.4, seed = 7, puffs = 22, debris = 30 } = {}): Primitive[] {
  const age = t - start;
  if (age < 0 || age > life) return [];
  const u = age / life;
  const out: Primitive[] = [];
  const grow = 1 - (1 - Math.min(1, age / (life * 0.6))) ** 3;
  const colors = ["#fff3b0", "#ffb020", "#ff6a10", "#c4260a"];
  for (let i = 0; i < puffs; i++) {
    const a = noise(seed + i) * 6.283, k = noise(seed + i + 20);
    const d = radius * grow * k;
    out.push(solid(radius * (0.18 + 0.3 * noise(seed + i + 40)) * (0.3 + grow) * (1 - u * 0.5), [at[0] + Math.cos(a) * d, at[1] + Math.sin(a) * d * 0.6, at[2] + radius * grow * noise(seed + i + 60) + age * 0.6], colors[Math.min(3, Math.floor(k * 3 + u * 2))]!, 0.9 * (1 - u)));
  }
  for (let i = 0; i < debris; i++) {
    const a = noise(seed + i + 200) * 6.283, v = radius * (1 + 2.5 * noise(seed + i + 230)), vz = 2 + 6 * noise(seed + i + 260);
    const s = 0.05 + 0.14 * noise(seed + i + 290);
    const z = at[2] + vz * age - 4.9 * age * age;
    if (z < 0) continue;
    out.push({ kind: "mesh", geometry: { kind: "box", size: [s, s, s] }, at: [at[0] + Math.cos(a) * v * age, at[1] + Math.sin(a) * v * age, z], rotation: [age * 9 + i, age * 7, i], color: i % 3 ? "#2a0d06" : "#ff8a20", keepColor: true, shading: "flat", opacity: 1 });
  }
  return out;
}

/** Glowing embers drifting upward through a box of air. */
export function embers(t: number, { count = 140, center = [0, 0, 2] as Vec3, size = [16, 12, 4] as Vec3, seed = 3 } = {}): Primitive[] {
  return Array.from({ length: count }, (_, i) => {
    const z = (noise(seed + i + 2) * size[2] + t * (0.3 + noise(seed + i + 3))) % size[2];
    const at: Vec3 = [center[0] + (noise(seed + i) - 0.5) * size[0] + Math.sin(t * 2 + i) * 0.15, center[1] + (noise(seed + i + 1) - 0.5) * size[1], center[2] - size[2] / 2 + z];
    return solid(0.012 + 0.02 * noise(seed + i + 4), at, i % 3 ? "#ff9a2a" : "#ffe08a", 0.95);
  });
}

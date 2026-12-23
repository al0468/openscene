// A burning village around a clear arena: scorched ground, rubble, broken houses, fires and smoke.
import type { Primitive } from "../core/object.js";
import type { Vec3 } from "../core/vec3.js";
import { noise } from "./vfx.js";

export interface Fire { at: Vec3; size: number; seed: number }
export interface Village { ground: Primitive[]; fires: Fire[] }

/** Flat polygon that hides what is behind it. */
const face = (points: Vec3[], color: string): Primitive => ({ kind: "face", points, color, opacity: 1, keepColor: true, occlude: true });
const rock = (at: Vec3, size: Vec3, rotation: Vec3, color: string): Primitive =>
  ({ kind: "mesh", geometry: { kind: "box", size: [size[0], size[1], size[2]] }, at, rotation, color, keepColor: true, material: { roughness: 0.95 } });
const patch = (at: Vec3, size: number, texture: "puff" | "glow" | "crack" | "shadow", color: string, opacity: number, additive = false, rotation = 0): Primitive =>
  ({ kind: "sprite", at, size, texture, color, opacity, additive, rotation, flat: true });

/** A small house with a pitched roof, seen as dark shapes with a few lit windows. `yaw` turns it (radians). */
function house(x: number, y: number, yaw: number, width: number, depth: number, height: number, seed: number): Primitive[] {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const p = (lx: number, ly: number, z: number): Vec3 => [x + lx * c - ly * s, y + lx * s + ly * c, z];
  const w = width / 2, d = depth / 2, ridge = height + depth * (0.34 + noise(seed) * 0.22);
  const lean = (noise(seed + 1) - 0.5) * 0.5; // a sagging ridge
  const out: Primitive[] = [
    face([p(-w, -d, 0), p(w, -d, 0), p(w, -d, height), p(-w, -d, height)], "#24100a"),
    face([p(-w, d, 0), p(w, d, 0), p(w, d, height), p(-w, d, height)], "#1a0b07"),
    face([p(-w, -d, 0), p(-w, d, 0), p(-w, d, height), p(-w, 0, ridge + lean), p(-w, -d, height)], "#120705"),
    face([p(w, -d, 0), p(w, d, 0), p(w, d, height), p(w, 0, ridge - lean), p(w, -d, height)], "#2e140b"),
  ];
  const over = 0.3;
  out.push(face([p(-w - over, -d - over, height - 0.12), p(w + over, -d - over, height - 0.12), p(w + over, 0, ridge - lean), p(-w - over, 0, ridge + lean)], "#0f0504"));
  if (noise(seed + 2) > 0.25) out.push(face([p(-w - over, d + over, height - 0.12), p(w + over, d + over, height - 0.12), p(w + over, 0, ridge - lean), p(-w - over, 0, ridge + lean)], "#180a06"));
  for (let i = 0; i < 3; i++) {
    if (noise(seed + 10 + i) < 0.35) continue;
    const lx = -w + (i + 0.5) * (width / 3) - 0.18, z = height * (0.3 + 0.12 * noise(seed + 20 + i)), front = -d - 0.02;
    out.push(face([p(lx, front, z), p(lx + 0.36, front, z), p(lx + 0.36, front, z + 0.5), p(lx, front, z + 0.5)], noise(seed + 30 + i) > 0.45 ? "#ff8a1e" : "#7a2408"));
    out.push(face([p(lx + 0.16, front - 0.01, z), p(lx + 0.2, front - 0.01, z), p(lx + 0.2, front - 0.01, z + 0.5), p(lx + 0.16, front - 0.01, z + 0.5)], "#120503"));
  }
  return out;
}

/** The fixed parts of the village, and where its fires burn. `arena` is the clear radius around the centre. */
export function burningVillage({ seed = 5, arena = 3 }: { seed?: number; arena?: number } = {}): Village {
  const ground: Primitive[] = [{ kind: "mesh", geometry: { kind: "box", size: [420, 420, 0.2] }, at: [0, 0, -0.1], color: "#43190f", keepColor: true, material: { roughness: 0.97, shadow: true } }];
  const fires: Fire[] = [];
  const r = (i: number) => noise(seed * 31 + i);
  // Scorch marks, warm pools of firelight and old cracks break up the flat floor.
  for (let i = 0; i < 34; i++) {
    const a = r(i) * 6.283, d = 1 + r(i + 100) * 15;
    ground.push(patch([Math.cos(a) * d, Math.sin(a) * d, 0.006 + (i % 5) * 0.0004], 1 + r(i + 200) * 3.2, "puff", "#170603", 0.4 + r(i + 300) * 0.3, false, r(i + 400) * 6));
  }
  for (let i = 0; i < 16; i++) {
    const a = r(i + 500) * 6.283, d = 2 + r(i + 600) * 11;
    ground.push(patch([Math.cos(a) * d, Math.sin(a) * d, 0.009], 1.6 + r(i + 700) * 3, "glow", "#ff4a0c", 0.2 + r(i + 800) * 0.2, true));
  }
  for (let i = 0; i < 9; i++) {
    const a = r(i + 900) * 6.283, d = 2.5 + r(i + 950) * 8;
    ground.push(patch([Math.cos(a) * d, Math.sin(a) * d, 0.012], 1 + r(i + 970) * 1.6, "crack", "#0d0302", 0.8, false, r(i + 990) * 6));
  }
  // Rubble: pebbles everywhere, broken beams further out.
  for (let i = 0; i < 190; i++) {
    const a = r(i + 1000) * 6.283, d = arena * 0.45 + r(i + 1100) ** 0.7 * 15;
    const s = (0.03 + r(i + 1200) * 0.14) * (d < arena ? 0.5 : 1);
    ground.push(rock([Math.cos(a) * d, Math.sin(a) * d, s * 0.35], [s * (1 + r(i + 1300)), s, s * 0.8], [r(i + 1400) * 0.8, r(i + 1500) * 0.8, r(i + 1600) * 3.14], i % 4 ? "#1a0805" : "#5e2a18"));
  }
  for (let i = 0; i < 40; i++) {
    const a = r(i + 2000) * 6.283, d = arena + 2 + r(i + 2100) * 12, long = 0.6 + r(i + 2200) * 1.6;
    ground.push(rock([Math.cos(a) * d, Math.sin(a) * d, 0.08 + r(i + 2300) * 0.2], [long, 0.12, 0.09], [0, (r(i + 2400) - 0.5) * 0.7, r(i + 2500) * 3.14], "#140705"));
  }
  // Houses: close behind the arena (+y), far away on the side the camera usually stands.
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * 6.283 + (r(i + 3000) - 0.5) * 0.15;
    const behind = Math.sin(a) > -0.15;
    const d = (behind ? 11.5 : 21) + r(i + 3100) * 6;
    const x = Math.cos(a) * d, y = Math.sin(a) * d, yaw = a + Math.PI / 2 + (r(i + 3200) - 0.5) * 0.6;
    const height = 1.5 + r(i + 3300) * 1.6;
    ground.push(...house(x, y, yaw, 2.2 + r(i + 3400) * 2.2, 1.8 + r(i + 3500), height, seed + i * 41));
    if (r(i + 3600) > 0.5) fires.push({ at: [x * 0.93, y * 0.93, r(i + 3700) > 0.5 ? height * 0.8 : 0], size: 0.8 + r(i + 3800) * 1.2, seed: i * 17 + 3 });
  }
  for (let i = 0; i < 8; i++) {
    const a = 0.25 + (i / 8) * 2.65 + (r(i + 4000) - 0.5) * 0.2, d = 8.2 + r(i + 4100) * 3;
    fires.push({ at: [Math.cos(a) * d, Math.sin(a) * d, 0], size: 0.45 + r(i + 4200) * 0.6, seed: i * 29 + 11 });
  }
  return { ground, fires };
}

/** Flickering flames, their light on the ground and the smoke above them. */
export function villageFires(t: number, fires: readonly Fire[]): Primitive[] {
  const out: Primitive[] = [];
  for (const fire of fires) {
    const { at, size, seed } = fire;
    for (const [k, color, scale] of [[0, "#c8200a", 1], [1, "#ff6a10", 0.72], [2, "#ffd060", 0.42]] as const) {
      for (let n = 0; n < 2; n++) {
        const flicker = 0.78 + 0.3 * Math.sin(t * (11 + k * 3 + n * 2) + seed + n * 3) + 0.12 * Math.sin(t * 23 + seed * k);
        const w = size * scale * (0.9 + n * 0.2), h = w * 1.7 * flicker;
        out.push({ kind: "sprite", at: [at[0] + (n - 0.5) * size * 0.45, at[1] + k * 0.02, at[2] + h * 0.46], size: [w, h], texture: "flame", color, opacity: 0.92, rotation: Math.sin(t * 7 + seed + k + n) * 0.09, intensity: 1.15, additive: true });
      }
    }
    out.push({ kind: "sprite", at: [at[0], at[1], at[2] + size * 0.6], size: size * 4.2, texture: "glow", color: "#ff5a0c", opacity: 0.4 + 0.08 * Math.sin(t * 9 + seed), additive: true });
    if (at[2] === 0) out.push(patch([at[0], at[1], 0.02], size * 4, "glow", "#ff6a14", 0.45, true));
    for (let i = 0; i < 3; i++) {
      const rise = (t * 0.33 + noise(seed + i * 5)) % 1;
      out.push({ kind: "sprite", at: [at[0] + Math.sin(seed + i + t) * 0.3 + rise * 0.8, at[1], at[2] + size + rise * 4.2], size: size * (0.7 + rise * 1.9), texture: "puff", color: "#2a0f0a", opacity: 0.5 * Math.sin(Math.PI * rise), rotation: seed + rise * 2 });
    }
  }
  return out;
}

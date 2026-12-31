import { MathUtils } from "three";

/** Number helpers shared by the whole library (three.js maths). */
export const clamp01 = (x: number): number => MathUtils.clamp(x, 0, 1);
export const lerpNumber = (a: number, b: number, u: number): number => MathUtils.lerp(a, b, u);
/** Smoothstep easing: slow start, slow end (0 to 1). */
export const smooth = (p: number): number => MathUtils.smoothstep(p, 0, 1);
/** Degrees to radians. */
export const rad = (degrees: number): number => (degrees * Math.PI) / 180;

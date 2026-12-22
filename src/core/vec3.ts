import { MathUtils, Vector3 } from "three";

/** 3D vector as a plain `[x, y, z]` tuple (the format used everywhere in scenes). Textbook convention: the z axis points up. */
export type Vec3 = readonly [number, number, number];

export const v = (x: number, y: number, z: number): Vec3 => [x, y, z];
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const toThree = (a: Vec3): Vector3 => new Vector3(a[0], a[1], a[2]);
const fromThree = (a: Vector3): Vec3 => [a.x, a.y, a.z];
export const cross = (a: Vec3, b: Vec3): Vec3 => fromThree(toThree(a).cross(toThree(b)));
export const len = (a: Vec3): number => toThree(a).length();
export const norm = (a: Vec3): Vec3 => fromThree(toThree(a).normalize()); // the zero vector stays zero
export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => add(a, mul(sub(b, a), t));
export const mid = (a: Vec3, b: Vec3): Vec3 => lerp(a, b, 0.5);

/** Rotates a point around an axis parallel to z through `pivot`. */
export function rotateZ(p: Vec3, degrees: number, pivot: Vec3 = [0, 0, 0]): Vec3 {
  const q = toThree(p).sub(toThree(pivot)).applyAxisAngle(new Vector3(0, 0, 1), MathUtils.degToRad(degrees));
  return fromThree(q.add(toThree(pivot)));
}

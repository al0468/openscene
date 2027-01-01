import type { Primitive } from "./object.js";

/** Moves drawn primitives to depth `y` (positive = farther from a camera that looks along +y). Use it to stack layers. */
export function atDepth(primitives: Primitive[], y: number): Primitive[] {
  return primitives.map((p) =>
    p.kind === "path" || p.kind === "face" ? { ...p, points: p.points.map(([x, , z]): [number, number, number] => [x, y, z]) }
      : p.kind === "ball" ? { ...p, center: [p.center[0], y, p.center[2]] as [number, number, number] }
      : p.kind === "label" || p.kind === "svg" ? { ...p, at: [p.at[0], y, p.at[2]] as [number, number, number] }
      : p);
}

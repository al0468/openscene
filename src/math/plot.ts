import { Dynamic, type Primitive, type SceneObject } from "../core/object.js";
import type { Vec3 } from "../core/vec3.js";

/**
 * Graph of y = f(x) in the Oxz plane (view with azimuth = -90, elevation = 0).
 * The line breaks where the function is undefined or leaves the frame.
 */
export function functionPlot(
  f: (x: number) => number,
  [xMin, xMax]: [number, number],
  { color = "#38bdf8", yLimit = 5, steps = 400 } = {},
): SceneObject {
  const pieces: Vec3[][] = [[]];
  for (let i = 0; i <= steps; i++) {
    const x = xMin + ((xMax - xMin) * i) / steps;
    const y = f(x);
    if (Number.isFinite(y) && Math.abs(y) <= yLimit) pieces[pieces.length - 1]!.push([x, 0, y]);
    else if (pieces[pieces.length - 1]!.length) pieces.push([]);
  }
  const paths: Primitive[] = pieces
    .filter((p) => p.length > 1)
    .map((points) => ({ kind: "path", points, color, width: 3.5 }));
  return new Dynamic(() => paths);
}

import { Scene, type SceneOptions } from "./scene.js";
import type { Primitive } from "./object.js";

/**
 * Standard scene for 2D explainers: the camera looks straight at the x–z plane (x to the right, z up).
 * It is the same camera as any other scene, so you can add depth whenever you want:
 *
 *   flatScene({ camera: { fov: 40 } })              // perspective lens
 *   scene.play(orbit(25, 6, 10));                    // swing the camera: layers shift by depth
 */
export function flatScene(options: SceneOptions = {}): Scene {
  return new Scene({ ...options, camera: { azimuth: -90, elevation: 0, scale: 100, target: [0, 0, 0], ...options.camera } });
}

/** Moves drawn primitives to depth `y` (positive = farther from a camera that looks along +y). Use it to stack layers. */
export function atDepth(primitives: Primitive[], y: number): Primitive[] {
  return primitives.map((p) =>
    p.kind === "path" || p.kind === "face" ? { ...p, points: p.points.map(([x, , z]): [number, number, number] => [x, y, z]) }
      : p.kind === "ball" ? { ...p, center: [p.center[0], y, p.center[2]] as [number, number, number] }
      : p.kind === "label" || p.kind === "svg" ? { ...p, at: [p.at[0], y, p.at[2]] as [number, number, number] }
      : p);
}

import { Scene } from "./scene.js";
import type { SceneOptions } from "../core/scene.js";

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

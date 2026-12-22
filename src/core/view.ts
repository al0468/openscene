import { setCamera, type Animation } from "./animation.js";
import type { Vec3 } from "./vec3.js";

export interface ViewOptions {
  /** Pixels per world unit. */
  scale?: number;
  /** Where the world origin appears, in pixels from the center of the screen (right, down). */
  origin?: [number, number];
}

/**
 * A flat 2D view (x to the right, z up) that lets you place things by screen pixels.
 *
 *   const v = view({ scale: 90, origin: [-300, 150] });   // graph on the left
 *   scene.play(v.apply());
 *   const eq = equation([...], { at: v.at(270, -70) });   // pixel (270, -70) from the center
 */
export class View {
  readonly scale: number;
  readonly origin: [number, number];

  constructor({ scale = 90, origin = [0, 0] }: ViewOptions = {}) {
    this.scale = scale;
    this.origin = origin;
  }

  /** World position of a screen pixel, measured from the center of the screen (right, down). */
  at(px: number, py: number): Vec3 {
    return [(px - this.origin[0]) / this.scale, 0, (this.origin[1] - py) / this.scale];
  }

  /** Screen pixel (from the center) of a world point on the x-z plane. */
  pixel(x: number, z: number): [number, number] {
    return [this.origin[0] + x * this.scale, this.origin[1] - z * this.scale];
  }

  /** Cuts the camera to this view. */
  apply(): Animation {
    return setCamera({
      azimuth: -90, elevation: 0, scale: this.scale,
      target: [-this.origin[0] / this.scale, 0, this.origin[1] / this.scale],
    });
  }
}

export const view = (options?: ViewOptions): View => new View(options);

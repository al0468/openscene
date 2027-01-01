import type { ImageSpec } from "./spec.js";

/** Raw pixels: `width × height` of RGB or RGBA bytes, row by row starting at the top. */
export interface PixelGrid {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

/** A picture to wrap onto a mesh with `material.image`. Make one with `textureImage()`. */
export class TextureImage {
  constructor(
    /** Fingerprint of the content: equal pictures are sent to the renderer once. */
    readonly key: string,
    readonly spec: ImageSpec,
  ) {}
}

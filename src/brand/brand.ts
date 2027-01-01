import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { smooth } from "../core/animation.js";
import { logoOutro, readLogo, type LogoOutroOptions } from "./outro.js";
import type { Scene as CoreScene } from "../core/scene.js";
import type { Scene } from "../node/scene.js";

/** 1920×1080 output from a 1280×720 layout: \`new Scene({ ...FULL_HD })\`. */
export const FULL_HD = { width: 1280, height: 720, pixelRatio: 1.5 } as const;
/** 1080×1920 output (Shorts, TikTok) from a 720×1280 layout. */
export const VERTICAL_FULL_HD = { width: 720, height: 1280, pixelRatio: 1.5 } as const;

/** The official logo shipped with the library (white on a black background that video overlays drop). */
export function officialLogoPath(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const file = [join(here, "..", ".."), join(here, "..", "..", "..")]
    .map((root) => join(root, "assets", "logo", "logo.svg"))
    .find(existsSync);
  if (!file) throw new Error("the official Openscene logo was not found");
  return file;
}

export interface CornerLogoOptions {
  /** Second at which the logo starts to appear (default: the current script time). */
  at?: number;
  /** Seconds to fade in (default 3, the brand rule). */
  fadeIn?: number;
  /** Seconds at full opacity (default 0). */
  hold?: number;
  /** Seconds to fade out (default 1). */
  fadeOut?: number;
  /** Logo width as a fraction of the frame width (default 0.16). */
  widthFraction?: number;
  /** Distance from the right and bottom edges in layout pixels (default 24). */
  margin?: number;
  logoPath?: string;
}

/**
 * The intro mark: the logo fades in at the bottom right, then fades out. Call it near the end of the intro.
 * It does not move the script clock, so keep the scene running for \`fadeIn + hold + fadeOut\` seconds.
 * A long bottom caption can reach this corner: keep captions short while the logo is on screen.
 */
export function cornerLogo<S extends CoreScene>(scene: S, options: CornerLogoOptions = {}): S {
  const { at = scene.duration, fadeIn = 3, hold = 0, fadeOut = 1, widthFraction = 0.16, margin = 24 } = options;
  if (![at, fadeIn, hold, fadeOut, margin].every((v) => Number.isFinite(v) && v >= 0) || !(widthFraction > 0 && widthFraction <= 1)) {
    throw new RangeError("cornerLogo(): times and margin must be non-negative, widthFraction in (0, 1]");
  }
  const { viewBox, aspect, inner } = readLogo(options.logoPath ?? officialLogoPath());
  const width = scene.width * widthFraction;
  const height = width / aspect;
  const x = scene.width - margin - width;
  const y = scene.height - margin - height;
  const end = fadeIn + hold + fadeOut;
  return scene.overlay((time) => {
    const t = time - at;
    if (t <= 0 || t >= end) return "";
    const rising = fadeIn === 0 ? 1 : Math.min(1, t / fadeIn);
    const falling = fadeOut === 0 ? 1 : Math.min(1, (end - t) / fadeOut);
    const opacity = smooth(Math.min(rising, falling));
    if (opacity <= 0.001) return "";
    return `<svg x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${width.toFixed(2)}" height="${height.toFixed(2)}" viewBox="${viewBox}" opacity="${opacity.toFixed(3)}">${inner}</svg>`;
  });
}

export type BrandOutroOptions = Omit<LogoOutroOptions, "logoPath" | "seconds" | "widthFraction"> & { logoPath?: string };

/** The brand ending: the official logo across the whole frame for exactly 5 seconds, fades included. */
export function brandOutro(options: BrandOutroOptions = {}): Scene {
  return logoOutro({ ...options, logoPath: options.logoPath ?? officialLogoPath(), seconds: 5, widthFraction: 1 });
}

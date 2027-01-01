import { readFileSync } from "node:fs";
import { Scene } from "../node/scene.js";
import type { SceneOptions } from "../core/scene.js";
import { smooth } from "../core/animation.js";
import type { SoundName } from "../audio/synth.js";

export interface LogoOutroOptions extends SceneOptions {
  /** SVG file of the logo. Any size; a very large background rectangle inside it is ignored. */
  logoPath: string;
  /** Total length of the ending in seconds (default 4.5). */
  seconds?: number;
  /** Seconds the logo takes to fade in (default 1.2). */
  fadeIn?: number;
  /** Seconds the logo takes to fade out at the end (default 1.3). */
  fadeOut?: number;
  /** Width of the logo as a fraction of the frame width (default 0.5). */
  widthFraction?: number;
  /** A gentle sound when the logo appears (default "ping"); `false` for none. */
  sound?: SoundName | false;
}

/** Removes the full-screen background rectangle that logo files often carry, keeping the video's own background. */
function withoutBackground(svg: string): string {
  return svg.replace(/<rect\b[^>]*\/>/g, (rect) => {
    const width = Number(/\bwidth="([\d.]+)"/.exec(rect)?.[1] ?? 0);
    return width >= 5000 ? "" : rect;
  });
}

/** Reads an SVG logo: its viewBox, width / height ratio and drawing without the background rectangle. */
export function readLogo(logoPath: string): { viewBox: string; aspect: number; inner: string } {
  const source = readFileSync(logoPath, "utf8");
  const root = /<svg\b([^>]*)>/.exec(source);
  const viewBox = root && /\bviewBox="([^"]+)"/.exec(root[1]!)?.[1];
  const parts = viewBox?.trim().split(/[\s,]+/).map(Number);
  if (!root || !viewBox || !parts || parts.length !== 4 || !parts.every(Number.isFinite) || !(parts[2]! > 0) || !(parts[3]! > 0)) {
    throw new Error(`"${logoPath}" must be an SVG file with a viewBox`);
  }
  const inner = withoutBackground(source.slice(root.index + root[0].length, source.lastIndexOf("</svg>")));
  return { viewBox, aspect: parts[2]! / parts[3]!, inner };
}

/**
 * An ending card: the logo fades in, stays, and fades out over the video's background.
 * Render it with the same size and frame rate as the video, then join the two with `concatVideos`.
 */
export function logoOutro(options: LogoOutroOptions): Scene {
  return logoCard(options, { seconds: 4.5, fadeIn: 1.2, fadeOut: 1.3, widthFraction: 0.5 });
}

export type LogoIntroOptions = LogoOutroOptions;

/**
 * A short brand card for the middle of a video, placed after the hook at a natural break.
 * Shorter and quicker than the ending (default 2.5 s, 0.5 s fades, a smaller logo).
 * Render it like the ending and join it between the two halves with `concatVideos`.
 */
export function logoIntro(options: LogoIntroOptions): Scene {
  return logoCard(options, { seconds: 2.5, fadeIn: 0.5, fadeOut: 0.5, widthFraction: 0.4 });
}

function logoCard(
  options: LogoOutroOptions,
  defaults: { seconds: number; fadeIn: number; fadeOut: number; widthFraction: number },
): Scene {
  const {
    logoPath, seconds = defaults.seconds, fadeIn = defaults.fadeIn, fadeOut = defaults.fadeOut,
    widthFraction = defaults.widthFraction, sound = "ping", ...sceneOptions
  } = options;
  if (!(seconds > 0) || fadeIn < 0 || fadeOut < 0 || fadeIn + fadeOut > seconds) {
    throw new RangeError("seconds must be positive and fadeIn + fadeOut must fit inside it");
  }
  const { viewBox, aspect, inner } = readLogo(logoPath);

  const scene = new Scene(sceneOptions);
  const logoWidth = scene.width * widthFraction;
  const logoHeight = logoWidth / aspect;
  const x = (scene.width - logoWidth) / 2;
  const y = (scene.height - logoHeight) / 2;

  scene.overlay((time) => {
    const rising = fadeIn === 0 ? 1 : Math.min(1, time / fadeIn);
    const falling = fadeOut === 0 ? 1 : Math.min(1, (seconds - time) / fadeOut);
    const opacity = smooth(Math.max(0, Math.min(rising, falling)));
    if (opacity <= 0.001) return "";
    return `<svg x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${logoWidth.toFixed(2)}" height="${logoHeight.toFixed(2)}" viewBox="${viewBox}" opacity="${opacity.toFixed(3)}">${inner}</svg>`;
  });
  if (sound) scene.sfx(sound, { start: Math.min(fadeIn, seconds) * 0.5, volume: 0.6 });
  scene.wait(seconds);
  return scene;
}

import { len, lerp, sub, type Vec3 } from "../core/vec3.js";

/** Monospace font: suits the typing effect and makes text width exact. */
export const FONT = "'OpenScene Mono', 'DejaVu Sans Mono', Menlo, Consolas, monospace";
export const CHAR_WIDTH = 0.602;

export type Theme = "mono" | "color";

/** Mono theme: accent colors become white, secondary gray stays dim. */
export function themed(color: string, theme: Theme): string {
  if (theme === "color") return color;
  return color.toLowerCase() === "#94a3b8" ? "#8c8c8c" : "#ffffff";
}

export const escapeXml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Takes the first part of a polyline, by fraction of its length. */
export function truncate(points: Vec3[], fraction: number): Vec3[] {
  if (fraction >= 1) return points;
  const lengths = points.slice(1).map((p, i) => len(sub(p, points[i]!)));
  let remaining = lengths.reduce((a, b) => a + b, 0) * fraction;
  const out: Vec3[] = [points[0]!];
  for (let i = 0; i < lengths.length && remaining > 0; i++) {
    const l = lengths[i]!;
    out.push(l <= remaining ? points[i + 1]! : lerp(points[i]!, points[i + 1]!, remaining / l));
    remaining -= l;
  }
  return out;
}


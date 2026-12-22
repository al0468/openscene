import type { Primitive } from "../core/object.js";
import type { Vec3 } from "../core/vec3.js";

/**
 * Helpers for schematic maps seen from above (camera elevation 90, azimuth -90: x to the right, y up the page).
 * Everything keeps its own color, so it also works in the mono theme.
 */
type P = [number, number];
const at = ([x, y]: P): Vec3 => [x, y, 0];

/** Closed smooth outline through the given points (Catmull–Rom), e.g. a hill contour or a valley. */
export function contour(points: P[], color = "#64748b", width = 2, opacity = 1): Primitive {
  const n = points.length;
  const out: P[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n]!, p1 = points[i]!, p2 = points[(i + 1) % n]!, p3 = points[(i + 2) % n]!;
    for (let k = 0; k < 10; k++) {
      const u = k / 10, u2 = u * u, u3 = u2 * u;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(out[0]!);
  return { kind: "path", points: out.map(at), color, width, opacity, autoHide: false, keepColor: true };
}

/** Open smooth route; `progress` 0..1 draws only the first part, and the arrow head is on the visible end. */
export function route(points: P[], color: string, progress = 1, width = 4, dashed = false): Primitive[] {
  if (progress <= 0) return [];
  const dense: P[] = [];
  for (let i = 0; i + 1 < points.length; i++) for (let k = 0; k < 8; k++) {
    const u = k / 8;
    dense.push([points[i]![0] + (points[i + 1]![0] - points[i]![0]) * u, points[i]![1] + (points[i + 1]![1] - points[i]![1]) * u]);
  }
  dense.push(points[points.length - 1]!);
  const shown = dense.slice(0, Math.max(2, Math.round(dense.length * Math.min(1, progress))));
  return [{ kind: "path", points: shown.map(at), color, width, dashed, arrow: progress >= 0.999 || shown.length > 3, autoHide: false, keepColor: true }];
}

/** A unit marker: a small rectangle with a short label under it (NATO-like symbol). */
export function unit(center: P, color: string, text = "", size = 0.5, opacity = 1): Primitive[] {
  const [x, y] = center, w = size, h = size * 0.62;
  const out: Primitive[] = [
    { kind: "face", points: [[x - w / 2, y - h / 2, 0], [x + w / 2, y - h / 2, 0], [x + w / 2, y + h / 2, 0], [x - w / 2, y + h / 2, 0]], color, opacity: 0.22 * opacity, keepColor: true },
    { kind: "path", points: [[x - w / 2, y - h / 2, 0], [x + w / 2, y - h / 2, 0], [x + w / 2, y + h / 2, 0], [x - w / 2, y + h / 2, 0], [x - w / 2, y - h / 2, 0]], color, width: 2.4, opacity, autoHide: false, keepColor: true },
    { kind: "path", points: [[x - w / 2, y - h / 2, 0], [x + w / 2, y + h / 2, 0]], color, width: 1.4, opacity: 0.8 * opacity, autoHide: false, keepColor: true },
  ];
  if (text) out.push({ kind: "label", at: [x, y - h / 2 - 0.02, 0], text, color, size: 13, dy: 13, opacity, keepColor: true, fixed: true });
  return out;
}

/** A fortified position (strongpoint): a circle with a dot, plus a name. `fallen` crosses it out. */
export function strongpoint(center: P, color: string, name: string, r = 0.16, fallen = false, label = true): Primitive[] {
  const [x, y] = center;
  const ring: Vec3[] = Array.from({ length: 17 }, (_, i) => [x + r * Math.cos((i / 16) * 2 * Math.PI), y + r * Math.sin((i / 16) * 2 * Math.PI), 0]);
  const out: Primitive[] = [
    { kind: "path", points: ring, color, width: 2.4, autoHide: false, keepColor: true },
    { kind: "ball", center: [x, y, 0], radius: r * 0.28, color, solid: true },
  ];
  if (fallen) out.push(
    { kind: "path", points: [[x - r, y - r, 0], [x + r, y + r, 0]], color: "#ef4444", width: 3, autoHide: false, keepColor: true },
    { kind: "path", points: [[x - r, y + r, 0], [x + r, y - r, 0]], color: "#ef4444", width: 3, autoHide: false, keepColor: true },
  );
  if (label && name) out.push({ kind: "label", at: [x, y, 0], text: name, color: "#e2e8f0", size: 13, dy: -26, keepColor: true, fixed: true });
  return out;
}

/** Text anchored to a map point. */
export const tag = (p: P, text: string, color = "#e2e8f0", size = 15, dy = 0): Primitive =>
  ({ kind: "label", at: at(p), text, color, size, dy, keepColor: true, fixed: true });

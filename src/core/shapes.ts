import type { Camera } from "./camera.js";
import { SceneObject, type Primitive } from "./object.js";
import { add, mid, mul, norm, type Vec3 } from "./vec3.js";

class Static extends SceneObject {
  constructor(private readonly list: Primitive[]) {
    super();
  }
  primitives(_camera: Camera): Primitive[] {
    return this.list;
  }
}

export interface LineStyle {
  color?: string;
  width?: number;
  dashed?: boolean;
}

export const segment = (a: Vec3, b: Vec3, style: LineStyle = {}): SceneObject =>
  new Static([{ kind: "path", points: [a, b], color: "#f8fafc", ...style }]);

export const arrow = (from: Vec3, to: Vec3, label = "", color = "#f97316"): SceneObject =>
  new Static([
    { kind: "path", points: [from, to], color, width: 4, arrow: true, autoHide: false },
    ...(label ? [{ kind: "label", at: to, text: label, color, dy: -22 } as const] : []),
  ]);

export const point = (at: Vec3, name: string, color = "#fbbf24"): SceneObject =>
  new Static([
    { kind: "ball", center: at, radius: 0.05, color },
    { kind: "label", at, text: name, color, dx: 18, dy: -16 },
  ]);

export const label = (at: Vec3, text: string, color = "#f8fafc", size = 24): SceneObject =>
  new Static([{ kind: "label", at, text, color, size }]);

export const curve = (fn: (t: number) => Vec3, from: number, to: number, color = "#38bdf8", steps = 120): SceneObject =>
  new Static([
    {
      kind: "path",
      points: Array.from({ length: steps + 1 }, (_, i) => fn(from + ((to - from) * i) / steps)),
      color,
      width: 3,
    },
  ]);

export const polygon = (points: Vec3[], color = "#f472b6", opacity = 0.35): SceneObject =>
  new Static([
    { kind: "face", points, color, opacity },
    { kind: "path", points: [...points, points[0]!], color, width: 3 },
  ]);

/** Dimension line between two points, pushed outward by `offset`. */
export const dimension = (a: Vec3, b: Vec3, text: string, offset: Vec3 = [0, 0, 0], color = "#fbbf24"): SceneObject => {
  const p = add(a, offset);
  const q = add(b, offset);
  const tick = mul(norm(offset), 0.1);
  const style = { kind: "path", color, width: 2, autoHide: false } as const;
  return new Static([
    { ...style, points: [p, q] },
    { ...style, points: [add(p, tick), add(p, mul(tick, -1))] },
    { ...style, points: [add(q, tick), add(q, mul(tick, -1))] },
    { kind: "label", at: add(mid(p, q), mul(norm(offset), 0.3)), text, color },
  ]);
};

/**
 * The point at a latitude (north) and longitude (east), in degrees, on a `globe` of this radius centred on the origin.
 * Use a radius slightly above the globe's to draw on its surface.
 */
export const latLon = (latitude: number, longitude: number, radius = 1): Vec3 => {
  const lat = (latitude * Math.PI) / 180, lon = (longitude * Math.PI) / 180;
  return [radius * Math.cos(lat) * Math.cos(lon), radius * Math.cos(lat) * Math.sin(lon), radius * Math.sin(lat)];
};

/** Oxyz coordinate axes. */
export const axes = (length = 3, color = "#94a3b8"): SceneObject =>
  new Static(
    (["x", "y", "z"] as const).flatMap((name, i): Primitive[] => {
      const end: Vec3 = [i === 0 ? length : 0, i === 1 ? length : 0, i === 2 ? length : 0];
      return [
        { kind: "path", points: [[0, 0, 0], end], color, width: 2, arrow: true },
        { kind: "label", at: mul(end, 1.08), text: name, color },
      ];
    }),
  );

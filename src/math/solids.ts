import type { Camera } from "../core/camera.js";
import { SceneObject, type Primitive } from "../core/object.js";
import { add, cross, dot, len, mul, norm, sub, type Vec3 } from "../core/vec3.js";

export interface SolidOptions {
  color?: string;
  edgeColor?: string;
  faceOpacity?: number;
  /** Vertex names, in the order of `vertices`. */
  names?: string[];
  /** Draws nothing itself, but still hides what is behind it: lines drawn later turn dashed there. */
  ghost?: boolean;
}

/** Convex solid. Hidden edges are drawn dashed automatically. */
export class Solid extends SceneObject {
  readonly faces: number[][];
  private readonly normals: Vec3[];
  private readonly edges: { a: number; b: number; faces: number[]; sharp: boolean }[];
  private readonly center: Vec3;

  constructor(
    readonly vertices: Vec3[],
    faces: number[][],
    readonly options: SolidOptions = {},
    private readonly exact?: { volume: number; surfaceArea: number },
  ) {
    super();
    this.center = mul(vertices.reduce(add, [0, 0, 0] as Vec3), 1 / vertices.length);
    this.pivot = this.center;
    // Normalize so that every normal points outward.
    this.faces = faces.map((f) => {
      const outward = dot(this.faceNormal(f), sub(vertices[f[0]!]!, this.center)) >= 0;
      return outward ? f : [...f].reverse();
    });
    this.normals = this.faces.map((f) => this.faceNormal(f));

    const map = new Map<string, { a: number; b: number; faces: number[] }>();
    this.faces.forEach((f, fi) => {
      f.forEach((a, i) => {
        const b = f[(i + 1) % f.length]!;
        const key = a < b ? `${a}-${b}` : `${b}-${a}`;
        const edge = map.get(key) ?? { a, b, faces: [] };
        edge.faces.push(fi);
        map.set(key, edge);
      });
    });
    this.edges = [...map.values()].map((e) => ({
      ...e,
      // An angle above 25° between faces is a real edge; otherwise the surface is curved.
      sharp: dot(this.normals[e.faces[0]!]!, this.normals[e.faces[1]!]!) < Math.cos((25 * Math.PI) / 180),
    }));
  }

  private faceNormal(f: number[]): Vec3 {
    // Newell's method: stable even when a face has duplicate vertices.
    let sum: Vec3 = [0, 0, 0];
    f.forEach((i, k) => {
      sum = add(sum, cross(this.vertices[i]!, this.vertices[f[(k + 1) % f.length]!]!));
    });
    return norm(sum);
  }

  /** Vertex position by name, e.g. `pyramid.vertex("S")`. */
  vertex(name: string): Vec3 {
    const i = this.options.names?.indexOf(name) ?? -1;
    if (i < 0) throw new Error(`No vertex named "${name}"`);
    return this.vertices[i]!;
  }

  private fan(f: number[]): number {
    let sum: Vec3 = [0, 0, 0];
    f.forEach((i, k) => {
      sum = add(sum, cross(this.vertices[i]!, this.vertices[f[(k + 1) % f.length]!]!));
    });
    return len(sum) / 2;
  }

  get surfaceArea(): number {
    return this.exact?.surfaceArea ?? this.faces.reduce((s, f) => s + this.fan(f), 0);
  }

  get volume(): number {
    return (
      this.exact?.volume ??
      this.faces.reduce(
        (s, f, i) => s + (this.fan(f) * dot(this.normals[i]!, sub(this.vertices[f[0]!]!, this.center))) / 3,
        0,
      )
    );
  }

  primitives(camera: Camera): Primitive[] {
    const { color = "#38bdf8", edgeColor = "#f8fafc", faceOpacity = 0.12, names } = this.options;
    const out: Primitive[] = this.faces.map((f) => ({
      kind: "face",
      points: f.map((i) => this.vertices[i]!),
      color,
      opacity: faceOpacity,
      occlude: true,
    }));
    if (this.options.ghost) return out.map((face) => ({ ...face, opacity: 0 }));

    const origin = this.place([0, 0, 0]);
    // A face is front-facing when its normal points towards the eye, seen from a point on that face.
    const front = this.normals.map((nm, f) => {
      const onFace = this.vertices[this.faces[f]![0]!]!;
      return dot(sub(this.place(nm), origin), camera.viewDirection(this.place(onFace))) > 1e-9;
    });
    for (const e of this.edges) {
      const silhouette = front[e.faces[0]!] !== front[e.faces[1]!];
      if (e.sharp || silhouette) {
        out.push({ kind: "path", points: [this.vertices[e.a]!, this.vertices[e.b]!], color: edgeColor });
      }
    }

    const c = camera.project(this.place(this.center));
    names?.forEach((name, i) => {
      if (!name) return;
      const p = camera.project(this.place(this.vertices[i]!));
      const d = Math.hypot(p.x - c.x, p.y - c.y) || 1;
      out.push({
        kind: "label",
        at: this.vertices[i]!,
        text: name,
        color: edgeColor,
        dx: ((p.x - c.x) / d) * 22,
        dy: ((p.y - c.y) / d) * 22,
      });
    });
    return out;
  }
}

function positive(values: Record<string, number>): void {
  for (const [name, value] of Object.entries(values)) {
    if (!(value > 0 && Number.isFinite(value))) throw new RangeError(`${name} must be a positive number, got ${value}`);
  }
}

const ring = (n: number, r: number, z: number, phase = 0): Vec3[] =>
  Array.from({ length: n }, (_, i) => {
    const a = phase + (2 * Math.PI * i) / n;
    return [r * Math.cos(a), r * Math.sin(a), z];
  });

const sides = (n: number): number[][] =>
  Array.from({ length: n }, (_, i) => [i, (i + 1) % n, ((i + 1) % n) + n, i + n]);

const range = (n: number, from = 0): number[] => Array.from({ length: n }, (_, i) => from + i);

/** Rectangular box with base ABCD, centered at the origin. */
export function box(a: number, b: number, h: number, options: SolidOptions = {}): Solid {
  positive({ a, b, h });
  const base: Vec3[] = [[a / 2, -b / 2, 0], [a / 2, b / 2, 0], [-a / 2, b / 2, 0], [-a / 2, -b / 2, 0]];
  const vertices = [...base, ...base.map((p) => add(p, [0, 0, h]))].map((p) => add(p, [0, 0, -h / 2]));
  return new Solid(vertices, [range(4), range(4, 4), ...sides(4)], {
    names: ["A", "B", "C", "D", "A'", "B'", "C'", "D'"],
    ...options,
  });
}

export const cube = (a: number, options?: SolidOptions): Solid => box(a, a, a, options);

/** Regular square pyramid S.ABCD with base edge a and height h. */
export function squarePyramid(a: number, h: number, options: SolidOptions = {}): Solid {
  positive({ a, h });
  const z = -h / 2;
  const vertices: Vec3[] = [
    [a / 2, -a / 2, z], [a / 2, a / 2, z], [-a / 2, a / 2, z], [-a / 2, -a / 2, z], [0, 0, h / 2],
  ];
  const faces = [range(4), ...range(4).map((i) => [i, (i + 1) % 4, 4])];
  return new Solid(vertices, faces, { names: ["A", "B", "C", "D", "S"], ...options });
}

/** Regular tetrahedron with edge a. */
export function tetrahedron(a: number, options: SolidOptions = {}): Solid {
  positive({ a });
  const h = a * Math.sqrt(2 / 3);
  const vertices: Vec3[] = [...ring(3, a / Math.sqrt(3), -h / 4), [0, 0, (3 * h) / 4]];
  return new Solid(vertices, [[0, 1, 2], [0, 1, 3], [1, 2, 3], [2, 0, 3]], {
    names: ["A", "B", "C", "D"],
    ...options,
  });
}

/** Right prism whose base is a regular n-gon with circumradius r. */
export function prism(n: number, r: number, h: number, options: SolidOptions = {}): Solid {
  positive({ r, h });
  if (!Number.isInteger(n) || n < 3) throw new RangeError("n must be an integer >= 3");
  return new Solid([...ring(n, r, -h / 2), ...ring(n, r, h / 2)], [range(n), range(n, n), ...sides(n)], options);
}

const SEGMENTS = 64;

export function cylinder(r: number, h: number, options: SolidOptions = {}): Solid {
  positive({ r, h });
  const n = SEGMENTS;
  return new Solid(
    [...ring(n, r, -h / 2), ...ring(n, r, h / 2)],
    [range(n), range(n, n), ...sides(n)],
    options,
    { volume: Math.PI * r * r * h, surfaceArea: 2 * Math.PI * r * (r + h) },
  );
}

export function cone(r: number, h: number, options: SolidOptions = {}): Solid {
  positive({ r, h });
  const n = SEGMENTS;
  return new Solid(
    [...ring(n, r, -h / 2), [0, 0, h / 2]],
    [range(n), ...range(n).map((i) => [i, (i + 1) % n, n])],
    options,
    { volume: (Math.PI * r * r * h) / 3, surfaceArea: Math.PI * r * (r + Math.hypot(r, h)) },
  );
}

/** Sphere: draws the silhouette and the equator. */
export class Sphere extends SceneObject {
  constructor(readonly radius: number, readonly color = "#38bdf8") {
    super();
    positive({ radius });
  }
  get volume(): number {
    return (4 / 3) * Math.PI * this.radius ** 3;
  }
  get surfaceArea(): number {
    return 4 * Math.PI * this.radius ** 2;
  }
  primitives(camera: Camera): Primitive[] {
    const r = this.radius;
    const d = camera.toViewer;
    const u = norm(cross([0, 0, 1], d));
    const w = cross(d, u);
    const circle = (x: Vec3, y: Vec3): Vec3[] =>
      range(97).map((i) => {
        const t = (2 * Math.PI * i) / 96;
        return add(mul(x, r * Math.cos(t)), mul(y, r * Math.sin(t)));
      });
    const equator = circle([1, 0, 0], [0, 1, 0]);
    const out: Primitive[] = [
      { kind: "face", points: circle(u, w), color: this.color, opacity: 0.15 },
      { kind: "path", points: circle(u, w), color: "#f8fafc", autoHide: false },
    ];
    // The back half of the equator is dashed.
    for (let i = 0; i < 96; i += 2) {
      const behind = dot(equator[i + 1]!, d) < 0;
      out.push({
        kind: "path",
        points: equator.slice(i, i + 3),
        color: "#f8fafc",
        autoHide: false,
        dashed: behind,
      });
    }
    return out;
  }
}

export const sphere = (r: number, color?: string): Sphere => new Sphere(r, color);

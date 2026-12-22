import { Dynamic, type Primitive } from "../core/object.js";
import type { Vec3 } from "../core/vec3.js";

/**
 * Line-art props for stories of war and daily life, drawn in side view in the x–z plane (look at them from
 * azimuth -90 so +x is to the right). Every prop is built around the point `at` on the ground.
 * What `state.param` means depends on the prop and is documented on each function.
 */
export interface PropOptions {
  /** Ground point under the middle of the prop. */
  at?: Vec3;
  /** 1 faces +x (right), -1 faces -x (left). */
  dir?: 1 | -1;
  scale?: number;
  /** Line color (kept even in the mono theme). Default white. */
  color?: string;
  width?: number;
  /** Tilts the whole prop in the x–z plane in degrees (positive lifts the front): a gun on a slope. */
  pitch?: number;
}

export interface Ctx {
  at: Vec3;
  dir: 1 | -1;
  scale: number;
  color: string;
  width: number;
  pitch: number;
}

export const context = (o: PropOptions, defaults: Partial<PropOptions> = {}): Ctx => ({
  at: o.at ?? defaults.at ?? [0, 0, 0],
  dir: o.dir ?? 1,
  scale: o.scale ?? defaults.scale ?? 1,
  color: o.color ?? "#ffffff",
  width: o.width ?? defaults.width ?? 3,
  pitch: o.pitch ?? 0,
});

/** Local (x forward, z up) to world coordinates. */
export const at2 = (c: Ctx, x: number, z: number): Vec3 => {
  const a = (c.pitch * Math.PI) / 180;
  const px = x * Math.cos(a) - z * Math.sin(a);
  const pz = x * Math.sin(a) + z * Math.cos(a);
  return [c.at[0] + c.dir * c.scale * px, c.at[1], c.at[2] + c.scale * pz];
};

export const line = (c: Ctx, points: [number, number][], closed = false, color = c.color): Primitive => ({
  kind: "path",
  points: (closed ? [...points, points[0]!] : points).map(([x, z]) => at2(c, x, z)),
  color, width: c.width, autoHide: false, keepColor: true,
});

export const circle = (c: Ctx, x: number, z: number, r: number, color = c.color, steps = 18): Primitive =>
  line(c, Array.from({ length: steps + 1 }, (_, i): [number, number] => [x + r * Math.cos((i / steps) * 2 * Math.PI), z + r * Math.sin((i / steps) * 2 * Math.PI)]), false, color);

/** A short bright flash (muzzle flame) for the first `duration` seconds after a shot. */
const flash = (c: Ctx, x: number, z: number, since: number, size = 0.35, duration = 0.09): Primitive[] =>
  since >= 0 && since < duration
    ? [{ kind: "ball", center: at2(c, x, z), radius: size * c.scale * (1 - since / duration * 0.5), color: "#fde68a", solid: true }]
    : [];

const recoil = (since: number, amount: number): number => (since >= 0 ? amount * Math.exp(-since * 7) : 0);

/**
 * A light tank (M24 Chaffee). `param` is the time in seconds since the last shot: the barrel recoils and
 * a flash appears at the muzzle (a negative or very large value means "not firing").
 */
export function tank(options: PropOptions = {}): Dynamic {
  const o = context(options);
  return new Dynamic((since): Primitive[] => {
    const c = o;
    const back = recoil(since, 0.3);
    return [
      line(c, [[-2.3, 0.05], [2.45, 0.05], [2.45, 0.58], [-2.3, 0.58]], true),
      ...[-1.8, -0.65, 0.5, 1.65].map((x) => circle(c, x, 0.31, 0.22)),
      line(c, [[-2.2, 0.58], [-2.45, 0.95], [-1.8, 1.3], [1.5, 1.3], [2.2, 0.95], [2.3, 0.58]]),
      line(c, [[-0.75, 1.3], [-0.55, 1.85], [0.8, 1.85], [1.1, 1.3]]),
      line(c, [[1.0 - back, 1.62], [3.5 - back, 1.66]]),
      line(c, [[-0.3, 1.85], [-0.3, 2.1], [0.1, 2.1], [0.1, 1.85]]),
      ...flash(c, 3.65 - back, 1.66, since, 0.4),
    ];
  });
}

/**
 * A field howitzer (105 mm) with a shield and trails. `param`: seconds since the last shot (recoil and flash).
 */
export function howitzer(options: PropOptions = {}): Dynamic {
  const o = context(options);
  return new Dynamic((since): Primitive[] => {
    const c = o;
    const back = recoil(since, 0.35);
    return [
      circle(c, 0, 0.55, 0.55, c.color, 22),
      ...[0, 1, 2, 3].map((i) => line(c, [[0.55 * Math.cos((i * Math.PI) / 4), 0.55 + 0.55 * Math.sin((i * Math.PI) / 4)], [-0.55 * Math.cos((i * Math.PI) / 4), 0.55 - 0.55 * Math.sin((i * Math.PI) / 4)]])),
      line(c, [[0.05, 0.75], [0.12, 1.55], [0.3, 1.55], [0.25, 0.75]], true),
      line(c, [[-0.3 - back * 0.6, 0.95], [2.7 - back, 1.65]]),
      line(c, [[-0.1 - back * 0.6, 0.85], [0.6, 0.95]]),
      line(c, [[0, 0.5], [-2.5, 0.06]]),
      line(c, [[0, 0.5], [-2.2, 0.28]]),
      ...flash(c, 2.85 - back, 1.67, since, 0.35),
    ];
  });
}

/** An anti-aircraft gun (37 mm) pointing up at `elevation` degrees. `param`: seconds since the last shot. */
export function antiAircraft(options: PropOptions & { elevation?: number } = {}): Dynamic {
  const o = context(options);
  const elevation = ((options.elevation ?? 60) * Math.PI) / 180;
  return new Dynamic((since): Primitive[] => {
    const c = o;
    const back = recoil(since, 0.2);
    const tip: [number, number] = [(1.9 - back) * Math.cos(elevation), 1.1 + (1.9 - back) * Math.sin(elevation)];
    return [
      line(c, [[-1, 0.15], [1, 0.15]]),
      circle(c, -0.8, 0.28, 0.2),
      circle(c, 0.8, 0.28, 0.2),
      line(c, [[-0.6, 0.45], [0.6, 0.45], [0.3, 1.0], [-0.3, 1.0]], true),
      line(c, [[0, 1.1], tip]),
      line(c, [[-0.15, 1.0], [0.1, 1.15], [0.0, 1.35]]),
      ...flash(c, tip[0] + 0.1 * Math.cos(elevation), tip[1] + 0.1 * Math.sin(elevation), since, 0.3),
    ];
  });
}

export interface PlaneOptions extends PropOptions {
  /** `"transport"` is a twin-engine cargo plane (C-47 Dakota), `"fighter"` a single-engine fighter. */
  type?: "transport" | "fighter";
  /** Nose pitch over time in degrees (positive = nose up), e.g. a dive. */
  tilt?: (t: number) => number;
}

/** An aircraft. `param` is time in seconds: the propeller blurs and the tilt function is evaluated with it. */
export function plane(options: PlaneOptions = {}): Dynamic {
  const type = options.type ?? "transport";
  const o = context(options, { scale: type === "fighter" ? 0.65 : 1 });
  return new Dynamic((t): Primitive[] => {
    const c: Ctx = { ...o, pitch: o.pitch + (options.tilt ? options.tilt(t) : 0) };
    const blur = 0.2 + 0.8 * Math.abs(Math.cos(t * 55));
    const out: Primitive[] = [
      line(c, [[-4.8, 0.95], [-3.4, 0.55], [2.2, 0.25], [4.4, 0.55], [4.9, 0.8], [4.4, 1.1], [2.2, 1.45], [-3.4, 1.35]], true),
      line(c, [[-0.8, 0.8], [0.9, 0.8], [0.9, 0.95], [-0.8, 0.95]], true),
      line(c, [[-4.4, 1.3], [-5.0, 2.5], [-3.9, 1.38]], true),
      line(c, [[-4.6, 0.95], [-3.7, 0.95]]),
      line(c, [[4.95, 0.78 - 0.95 * blur], [4.95, 0.78 + 0.95 * blur]]),
    ];
    if (type === "transport") {
      out.push(...[0.3, 0.7, 1.1, 1.5, 1.9, 2.3].map((x) => circle(c, x, 1.15, 0.07, c.color, 8)));
      out.push(line(c, [[0.3, 0.55], [0.3, 0.2], [0.9, 0.2], [0.9, 0.55]]));
      out.push(circle(c, 0.6, 0.12, 0.12, c.color, 8));
    }
    return out;
  });
}

/** A truck. `param`: time in seconds (the wheels turn). */
export function truck(options: PropOptions = {}): Dynamic {
  const o = context(options);
  return new Dynamic((t): Primitive[] => {
    const c = o;
    const spin = (x: number): Primitive[] => [circle(c, x, 0.42, 0.42, c.color, 20), line(c, [[x + 0.3 * Math.cos(t * 9), 0.42 + 0.3 * Math.sin(t * 9)], [x - 0.3 * Math.cos(t * 9), 0.42 - 0.3 * Math.sin(t * 9)]])];
    return [
      line(c, [[-3, 0.5], [-3, 2.1], [0.9, 2.1], [0.9, 0.5]]),
      line(c, [[0.9, 0.5], [0.9, 2.2], [2.0, 2.2], [2.5, 1.5], [3.0, 1.45], [3.0, 0.5]]),
      line(c, [[1.1, 2.0], [1.9, 2.0], [2.2, 1.55], [1.1, 1.55]], true),
      line(c, [[-3.1, 0.5], [3.1, 0.5]]),
      ...spin(-2.0), ...spin(-0.6), ...spin(2.2),
    ];
  });
}

/**
 * A bicycle loaded high with supplies, as used to carry rice and ammunition along jungle tracks.
 * `param`: time in seconds (the wheels turn). Use `load` for the height of the pile.
 */
export function loadedBicycle(options: PropOptions & { load?: number } = {}): Dynamic {
  const o = context(options, { width: 2.5 });
  const load = options.load ?? 0.9;
  return new Dynamic((t): Primitive[] => {
    const c = o;
    const wheel = (x: number): Primitive[] => [circle(c, x, 0.34, 0.34, c.color, 20), line(c, [[x + 0.3 * Math.cos(t * 8), 0.34 + 0.3 * Math.sin(t * 8)], [x - 0.3 * Math.cos(t * 8), 0.34 - 0.3 * Math.sin(t * 8)]])];
    return [
      ...wheel(-0.7), ...wheel(0.7),
      line(c, [[-0.7, 0.34], [-0.15, 0.75], [0.55, 0.75], [0.7, 0.34]]),
      line(c, [[-0.15, 0.75], [0.0, 0.34], [-0.7, 0.34]]),
      line(c, [[0.55, 0.75], [0.5, 1.05], [0.65, 1.1]]),
      line(c, [[-0.2, 0.75], [-0.2, 0.85], [-0.5, 0.85]]),
      line(c, [[-1.15, 0.9], [0.35, 0.9], [0.35, 0.9 + load], [-1.15, 0.9 + load]], true),
      line(c, [[-1.15, 0.9], [0.35, 0.9 + load]]),
      line(c, [[-1.15, 0.9 + load], [0.35, 0.9]]),
    ];
  });
}

/** A fortified post: log roof, sandbags, a firing slit, and barbed wire in front. */
export function bunker(options: PropOptions & { wire?: boolean } = {}): Dynamic {
  const o = context(options);
  const wire = options.wire ?? true;
  return new Dynamic((): Primitive[] => {
    const c = o;
    const out: Primitive[] = [
      line(c, [[-1.6, 0], [-1.6, 1.0], [1.6, 1.0], [1.6, 0]]),
      line(c, [[-1.9, 1.0], [-1.6, 1.3], [1.6, 1.3], [1.9, 1.0], [-1.9, 1.0]]),
      line(c, [[-0.6, 0.55], [0.6, 0.55]]),
      line(c, [[-0.6, 0.7], [0.6, 0.7]]),
      ...[-1.5, -0.9, -0.3, 0.3, 0.9, 1.5].map((x) => circle(c, x, 1.4, 0.18, c.color, 8)),
    ];
    if (wire) {
      for (let i = 0; i < 6; i++) {
        const x = 2.3 + i * 0.5;
        out.push(line(c, [[x, 0], [x, 0.7]]));
        out.push(line(c, [[x, 0.5], [x + 0.25, 0.65], [x + 0.5, 0.5]]));
        out.push(line(c, [[x, 0.3], [x + 0.25, 0.15], [x + 0.5, 0.3]]));
      }
    }
    return out;
  });
}

const star = (c: Ctx, cx: number, cz: number, radius: number): Vec3[] =>
  Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 === 0 ? radius : radius * 0.4;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    return at2(c, cx + r * Math.cos(a), cz + r * Math.sin(a));
  });

export interface FlagOptions extends PropOptions {
  /** Height of the pole in meters. */
  height?: number;
  /** Cloth color. Default red. */
  cloth?: string;
  /** Star color (a yellow star on red is the flag of Vietnam). Use `null` for a plain flag, e.g. a white flag. */
  star?: string | null;
}

/** A flag on a pole, waving. `param`: time in seconds. Cloth and star keep their colors in the mono theme. */
export function flag(options: FlagOptions = {}): Dynamic {
  const o = context(options);
  const height = options.height ?? 3;
  const cloth = options.cloth ?? "#dc2626";
  const starColor = options.star === undefined ? "#facc15" : options.star;
  return new Dynamic((t): Primitive[] => {
    const c = o;
    const width = height * 0.62;
    const drop = width * 0.66;
    const top = height;
    const segments = 14;
    const wave = (i: number) => Math.sin(i * 0.8 - t * 5) * 0.05 * width * (i / segments);
    const upper = Array.from({ length: segments + 1 }, (_, i) => at2(c, 0.05 + (i / segments) * width, top + wave(i)));
    const lower = Array.from({ length: segments + 1 }, (_, i) => at2(c, 0.05 + (i / segments) * width, top - drop + wave(i))).reverse();
    const mid = Math.round(segments / 2);
    const out: Primitive[] = [
      line(c, [[0, 0], [0, top + 0.15]]),
      { kind: "face", points: [...upper, ...lower], color: cloth, opacity: 1, keepColor: true },
    ];
    if (starColor) out.push({ kind: "face", points: star(c, 0.05 + width / 2, top - drop / 2 + wave(mid), drop * 0.32).map(([x, y, z]): Vec3 => [x, y - 0.02, z]), color: starColor, opacity: 1, keepColor: true });
    return out;
  });
}

/**
 * An explosion seen from the side. `param` is the time in seconds since the blast (nothing is drawn before):
 * a flash, a shock ring, flying debris and a column of smoke that rises and fades.
 */
export function explosion(options: PropOptions & { size?: number } = {}): Dynamic {
  const o = context(options);
  const size = options.size ?? 1;
  return new Dynamic((t): Primitive[] => {
    if (t < 0 || t > 3) return [];
    const c = o;
    const out: Primitive[] = [];
    if (t < 0.22) out.push({ kind: "ball", center: at2(c, 0, 0.5 * size), radius: size * c.scale * (0.3 + 1.6 * t) * (1 - t / 0.25), color: "#fde68a", solid: true });
    const ring = size * (1 - Math.exp(-t * 7)) * 2.6;
    if (t < 0.9) out.push({ ...circle(c, 0, 0.4 * size, ring, c.color, 28), opacity: 1 - t / 0.9 } as Primitive);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.3;
      const speed = size * (2.2 + ((i * 37) % 10) / 6);
      const x = Math.cos(a) * speed * t;
      const z = 0.4 * size + Math.sin(a) * speed * t - 4.5 * t * t;
      if (z < 0) continue;
      out.push({ ...line(c, [[x, z], [x - Math.cos(a) * 0.25 * size, z - Math.sin(a) * 0.25 * size]]), opacity: Math.max(0, 1 - t / 1.4) } as Primitive);
    }
    for (let i = 0; i < 6; i++) {
      const rise = size * (0.5 + t * (0.7 + i * 0.12));
      out.push({ kind: "ball", center: at2(c, ((i % 3) - 1) * 0.35 * size * (1 + t), rise), radius: size * c.scale * (0.18 + 0.25 * t), color: "#94a3b8", opacity: Math.max(0, 0.5 - t * 0.17) });
    }
    return out;
  });
}

/**
 * A trail of smoke or fire puffs behind something that moves, e.g. a burning plane.
 * `position(t)` is where the source was at time `t`; `param` is the current time in seconds.
 */
export function puffTrail(position: (t: number) => Vec3, options: { count?: number; step?: number; size?: number } = {}): Dynamic {
  const { count = 16, step = 0.09, size = 0.35 } = options;
  return new Dynamic((now): Primitive[] =>
    Array.from({ length: count }, (_, i): Primitive => {
      const age = i * step;
      const p = position(Math.max(0, now - age));
      return { kind: "ball", center: [p[0], p[1], p[2] + age * 0.5], radius: size * (0.5 + age * 1.1) * 0.18, color: i < 3 ? "#fde68a" : "#94a3b8", solid: i < 3, opacity: Math.max(0, 0.7 - i / count) };
    }),
  );
}

/** A parachute with its lines, centered above the ground point `at` (the line ends at `at`). */
export function parachute(options: PropOptions & { height?: number } = {}): Dynamic {
  const o = context(options);
  const height = options.height ?? 2.6;
  return new Dynamic((t): Primitive[] => {
    const c = o;
    const sway = Math.sin(t * 2.2) * 0.1;
    const canopy = Array.from({ length: 13 }, (_, i): [number, number] => {
      const a = Math.PI - (i / 12) * Math.PI;
      return [Math.cos(a) * 1.3 + sway, height + Math.sin(a) * 0.8];
    });
    return [
      line(c, canopy),
      line(c, [[-1.3 + sway, height], [1.3 + sway, height]]),
      ...[-1.3, -0.65, 0.65, 1.3].map((x) => line(c, [[x + sway, height], [0, 1.1]])),
    ];
  });
}

/**
 * Builds a prop afresh every frame so it can move at a steady speed (animations such as `moveBy` ease in and out).
 * `position(t)` is where the prop stands at time `t`; `param(t)` is the value given to the prop (default: not firing).
 * The returned object's own `state.param` is the time `t`.
 */
export function moving(make: (at: Vec3) => Dynamic, position: (t: number) => Vec3, param: (t: number) => number = () => -1): Dynamic {
  return new Dynamic((t, camera) => {
    const prop = make(position(t));
    prop.state.param = param(t);
    return prop.primitives(camera);
  });
}

/** Seconds since the last of the given shot times (or -1 before the first), for the `param` of guns. */
export const sinceShot = (shots: number[]) => (t: number): number => {
  let last = -Infinity;
  for (const s of shots) if (s <= t && s > last) last = s;
  return last === -Infinity ? -1 : t - last;
};

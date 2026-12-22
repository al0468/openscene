import { clamp01 } from "../core/ease.js";
import { Dynamic, type Primitive } from "../core/object.js";
import { smooth } from "../core/animation.js";
import { integrate } from "../physics/integrate.js";
import type { Vec3 } from "../core/vec3.js";

export interface GravityWellOptions {
  /** How deep the well is at its center (world units). */
  depth?: number;
  /** Width of the well: larger values give a broader, gentler dip. */
  width?: number;
  /** Half the side length of the sheet (world units); the well is shifted to be flat at its rim. */
  halfSize?: number;
}

/**
 * Height of the sheet at horizontal distance `radius` from the mass, scaled by `strength` (0..1).
 * This is an illustration of curvature (an analogy), not a measured embedding of a real spacetime.
 */
export function gravityWellHeight(radius: number, strength: number, options: GravityWellOptions = {}): number {
  const { depth = 2, width = 1.1, halfSize = 5 } = options;
  const profile = (r: number) => 1 / Math.sqrt(1 + (r / width) ** 2);
  return -strength * depth * (profile(radius) - profile(halfSize));
}

export interface SpacetimeGridOptions extends GravityWellOptions {
  /** Number of cells along each side. */
  divisions?: number;
  color?: string;
  lineWidth?: number;
  /** Points used to draw each grid line. */
  samples?: number;
  /**
   * How strongly the mass changes the look of the grid (0 = not at all, 1 = default):
   * lines near the mass become brighter, thicker and haloed, lines far away fade.
   */
  focusStrength?: number;
  /** Highest opacity any grid line reaches, 0..1 (default 0.7). */
  maxOpacity?: number;
  /**
   * Where the grid starts to fade out, as a fraction of `halfSize` (default 0.3). It fades smoothly
   * to nothing at `halfSize`, so the sheet has no visible edge, like an endless space.
   */
  fadeStart?: number;
}



/**
 * A square grid in the x-y plane. `state.param` (0..1) is how strongly the mass bends it:
 * animate it with `animateParam(grid, 0, 1, seconds)`. As the mass grows, the lines close to it
 * glow brighter and thicker while the far parts fade, so the eye is pulled into the well. The lines
 * are a soft gray and melt into the dark at the rim instead of ending at a visible edge.
 */
export function spacetimeGrid(options: SpacetimeGridOptions = {}): Dynamic {
  const {
    divisions = 20, color = "#bdbdbd", lineWidth = 1.6, samples = 96, halfSize = 6.25, width = 1.1,
    focusStrength = 1, maxOpacity = 0.7, fadeStart = 0.3,
  } = options;
  const wellOptions = { ...options, halfSize };
  const chunk = 2;
  return new Dynamic((param) => {
    const strength = smooth(clamp01(param));
    const focusMix = strength * focusStrength;
    const lines: Primitive[] = [];
    const halos: Primitive[] = [];

    /** Splits one grid line into short pieces so brightness can change along it. */
    const addLine = (points: Vec3[], radiusAt: (point: Vec3) => number): void => {
      for (let start = 0; start < points.length - 1; start += chunk) {
        const piece = points.slice(start, Math.min(points.length, start + chunk + 1));
        const middle = piece[Math.floor(piece.length / 2)]!;
        const radius = radiusAt(middle);
        const focus = 1 / (1 + (radius / (width * 1.5)) ** 2);
        const edge = clamp01(radius / halfSize);
        // Fades to nothing at the rim (always, with or without the mass): no visible border.
        const fade = 1 - smooth(clamp01((edge - fadeStart) / (1 - fadeStart)));
        if (fade < 0.02) continue;
        // Never brighter than `maxOpacity`; far pieces fade a little more as the mass grows.
        const opacity = clamp01(maxOpacity - focusMix * 0.25 * edge) * fade;
        const thickness = lineWidth * (1 + focusMix * 1.0 * focus);
        lines.push({ kind: "path", points: piece, color, width: thickness, autoHide: false, opacity, keepColor: true });
        if (focus * focusMix > 0.12) {
          halos.push({
            kind: "path", points: piece, color, width: thickness * 2.6, autoHide: false,
            opacity: 0.1 * focus * focusMix * fade, keepColor: true,
          });
        }
      }
    };

    for (let i = 0; i <= divisions; i++) {
      const fixed = -halfSize + (2 * halfSize * i) / divisions;
      const alongX: Vec3[] = [];
      const alongY: Vec3[] = [];
      for (let k = 0; k <= samples; k++) {
        const moving = -halfSize + (2 * halfSize * k) / samples;
        alongX.push([moving, fixed, gravityWellHeight(Math.hypot(moving, fixed), strength, wellOptions)]);
        alongY.push([fixed, moving, gravityWellHeight(Math.hypot(fixed, moving), strength, wellOptions)]);
      }
      addLine(alongX, (p) => Math.hypot(p[0], p[1]));
      addLine(alongY, (p) => Math.hypot(p[0], p[1]));
    }
    return [...halos, ...lines];
  });
}

export interface HeavyMassOptions extends GravityWellOptions {
  /** Radius of the drawn sphere (world units). */
  radius?: number;
  color?: string;
}

/** A sphere resting at the bottom of the well. Animate `state.param` together with the grid. */
export function heavyMass(options: HeavyMassOptions = {}): Dynamic {
  const { radius = 0.32, color = "#f8fafc" } = options;
  return new Dynamic((param) => {
    const strength = smooth(Math.min(1, Math.max(0, param)));
    const floor = gravityWellHeight(0, strength, options);
    const center: Vec3 = [0, 0, floor + radius];
    // Soft halos behind the sphere: the heavier the mass, the more light gathers around it.
    return [
      { kind: "ball", center, radius: radius * 3.4, color, solid: true, opacity: 0.03 * strength },
      { kind: "ball", center, radius: radius * 2.3, color, solid: true, opacity: 0.05 * strength },
      { kind: "ball", center, radius: radius * 1.5, color, solid: true, opacity: 0.08 * strength },
      { kind: "ball", center, radius, color },
    ];
  });
}

export interface RollingBodyOptions extends GravityWellOptions {
  /** Starting position on the sheet (x, y). */
  start: [number, number];
  /** Starting velocity (vx, vy). */
  velocity: [number, number];
  /** Strength of the attraction toward the center (world units³/s²). */
  attraction?: number;
  /** Softening length that keeps the force finite near the center. */
  softening?: number;
  /** Seconds of motion computed. */
  duration: number;
  /** Radius of the drawn ball (world units). */
  radius?: number;
  color?: string;
  trailColor?: string;
}

/**
 * A small body following a path that bends toward the mass, drawn on the curved sheet with a
 * trail behind it. `state.param` is the elapsed time in seconds: animate it with
 * `animateParam(body, 0, duration, seconds)`.
 */
export function rollingBody(options: RollingBodyOptions): Dynamic {
  const {
    start, velocity, duration, attraction = 3, softening = 0.8, radius = 0.12,
    color = "#fbbf24", trailColor = "#fbbf24",
  } = options;
  const path = integrate(
    [start[0], start[1], velocity[0], velocity[1]],
    (_t, [x, y, vx, vy]) => {
      const denominator = (x! * x! + y! * y! + softening * softening) ** 1.5;
      return [vx!, vy!, (-attraction * x!) / denominator, (-attraction * y!) / denominator];
    },
    duration,
    0.002,
  );
  const lift = (x: number, y: number): Vec3 => [x, y, gravityWellHeight(Math.hypot(x, y), 1, options)];
  return new Dynamic((elapsed) => {
    const time = Math.min(duration, Math.max(0, elapsed));
    const trailSteps = Math.max(2, Math.ceil(time * 40));
    const trail: Vec3[] = [];
    for (let i = 0; i <= trailSteps; i++) {
      const [x, y] = path.at((time * i) / trailSteps) as [number, number];
      const point = lift(x, y);
      trail.push([point[0], point[1], point[2] + radius]);
    }
    const head = trail[trail.length - 1]!;
    return [
      { kind: "path", points: trail, color: trailColor, width: 2.5, autoHide: false, opacity: 0.9 },
      { kind: "ball", center: head, radius, color, solid: true },
    ];
  });
}

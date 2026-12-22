import { integrate } from "./integrate.js";

const rad = (d: number) => (d * Math.PI) / 180;

// ───────────── Pendulum ─────────────
export interface PendulumOptions {
  /** Length in meters. */
  length: number;
  /** Starting angle from the vertical, in degrees. */
  angle: number;
  g?: number;
  /** Viscous damping coefficient (1/s); 0 for none. */
  damping?: number;
  /** How long the motion is computed (seconds). */
  duration?: number;
}

/**
 * Pendulum solved without the small-angle approximation (numeric), so large swings are right.
 * Positions are relative to the pivot in the Oxz plane (z up).
 */
export function pendulum({ length, angle, g = 9.81, damping = 0, duration = 60 }: PendulumOptions) {
  if (length <= 0 || g <= 0 || damping < 0) throw new RangeError("length and g must be positive, damping >= 0");
  const sim = integrate([rad(angle), 0], (_t, [theta, omega]) => [omega!, -(g / length) * Math.sin(theta!) - damping * omega!], duration);
  const theta0 = Math.abs(rad(angle));
  // Exact period without damping: T = T0 / AGM(1, cos(θ0/2)).
  let [a, b] = [1, Math.cos(theta0 / 2)];
  for (let i = 0; i < 30; i++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
  const smallAnglePeriod = 2 * Math.PI * Math.sqrt(length / g);
  return {
    length, g, duration: sim.duration,
    smallAnglePeriod,
    /** Exact period of the undamped swing at this amplitude. */
    period: smallAnglePeriod / a,
    angleAt: (t: number): number => sim.at(t)[0]!,
    position(t: number): [number, number] {
      const theta = sim.at(t)[0]!;
      return [length * Math.sin(theta), -length * Math.cos(theta)];
    },
    /** Kinetic and potential energy per kilogram (J/kg), potential measured from the lowest point. */
    energy(t: number): { kinetic: number; potential: number } {
      const [theta, omega] = sim.at(t) as [number, number];
      return { kinetic: 0.5 * (length * omega) ** 2, potential: g * length * (1 - Math.cos(theta)) };
    },
  };
}

// ───────────── Mass on a spring ─────────────
export interface SpringOptions {
  mass: number;
  /** Spring constant (N/m). */
  stiffness: number;
  /** Damping coefficient c in N·s/m. */
  damping?: number;
  /** Starting displacement (m) and velocity (m/s). */
  displacement?: number;
  velocity?: number;
}

/** Mass on a spring with optional viscous damping, solved exactly (under-, critically and over-damped). */
export function spring({ mass, stiffness, damping = 0, displacement = 1, velocity = 0 }: SpringOptions) {
  if (mass <= 0 || stiffness <= 0 || damping < 0) throw new RangeError("mass and stiffness must be positive, damping >= 0");
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const wd = w0 * Math.sqrt(Math.max(0, 1 - zeta * zeta));
  const x0 = displacement;
  const v0 = velocity;
  function at(t: number): { x: number; v: number } {
    if (zeta < 1) {
      const decay = Math.exp(-zeta * w0 * t);
      const b = (v0 + zeta * w0 * x0) / wd;
      const c = Math.cos(wd * t), s = Math.sin(wd * t);
      return {
        x: decay * (x0 * c + b * s),
        v: decay * (-zeta * w0 * (x0 * c + b * s) + wd * (-x0 * s + b * c)),
      };
    }
    if (zeta === 1) {
      const decay = Math.exp(-w0 * t);
      const b = v0 + w0 * x0;
      return { x: (x0 + b * t) * decay, v: (b - w0 * (x0 + b * t)) * decay };
    }
    const root = w0 * Math.sqrt(zeta * zeta - 1);
    const [r1, r2] = [-zeta * w0 + root, -zeta * w0 - root];
    const c1 = (v0 - r2 * x0) / (r1 - r2);
    const c2 = x0 - c1;
    return { x: c1 * Math.exp(r1 * t) + c2 * Math.exp(r2 * t), v: c1 * r1 * Math.exp(r1 * t) + c2 * r2 * Math.exp(r2 * t) };
  }
  return {
    naturalFrequency: w0,
    dampingRatio: zeta,
    /** Period of the oscillation (undefined when over-damped, which does not oscillate). */
    period: zeta < 1 ? (2 * Math.PI) / wd : undefined,
    at,
    /** Kinetic and elastic energy (J). */
    energy(t: number): { kinetic: number; elastic: number } {
      const { x, v } = at(t);
      return { kinetic: 0.5 * mass * v * v, elastic: 0.5 * stiffness * x * x };
    },
  };
}

// ───────────── Collisions ─────────────
export interface CollisionInput {
  m1: number; v1: number; m2: number; v2: number;
  /** Coefficient of restitution: 1 elastic, 0 the bodies stick together. */
  e?: number;
}

/** Velocities right after a head-on collision (momentum is always conserved). */
export function collide({ m1, v1, m2, v2, e = 1 }: CollisionInput): { v1: number; v2: number; lostEnergy: number } {
  if (m1 <= 0 || m2 <= 0 || e < 0 || e > 1) throw new RangeError("masses must be positive and e between 0 and 1");
  const total = m1 + m2;
  const n1 = (m1 * v1 + m2 * v2 + m2 * e * (v2 - v1)) / total;
  const n2 = (m1 * v1 + m2 * v2 + m1 * e * (v1 - v2)) / total;
  const before = 0.5 * m1 * v1 * v1 + 0.5 * m2 * v2 * v2;
  return { v1: n1, v2: n2, lostEnergy: before - (0.5 * m1 * n1 * n1 + 0.5 * m2 * n2 * n2) };
}

export interface CollisionCourse extends CollisionInput {
  /** Centers at time 0. */
  x1: number; x2: number;
  /** Half the width of each body: they touch when the centers are `half1 + half2` apart. */
  half1?: number; half2?: number;
}

/** Two bodies on a line that collide once. Positions are exact for every time. */
export function collision(course: CollisionCourse) {
  const { m1, m2, v1, v2, x1, x2, half1 = 0, half2 = 0 } = course;
  const gap = x2 - x1 - half1 - half2;
  const closing = v1 - v2;
  const contact = gap <= 0 || closing <= 0 ? Infinity : gap / closing;
  const after = collide(course);
  return {
    contactTime: contact,
    before: { v1, v2 },
    after,
    momentum: m1 * v1 + m2 * v2,
    at(t: number): { x1: number; x2: number; v1: number; v2: number } {
      if (t <= contact) return { x1: x1 + v1 * t, x2: x2 + v2 * t, v1, v2 };
      const s = t - contact;
      const [c1, c2] = [x1 + v1 * contact, x2 + v2 * contact];
      return { x1: c1 + after.v1 * s, x2: c2 + after.v2 * s, v1: after.v1, v2: after.v2 };
    },
  };
}

// ───────────── Orbit ─────────────
export interface GravityOrbitOptions {
  /** Gravitational parameter G·M of the central body (the body sits at the origin). */
  mu: number;
  position: [number, number];
  velocity: [number, number];
  duration: number;
  step?: number;
}

/** Orbit around a fixed central mass in the Oxz plane (numeric, so any ellipse, parabola or hyperbola works). */
export function gravityOrbit({ mu, position, velocity, duration, step = 0.001 }: GravityOrbitOptions) {
  const sim = integrate([...position, ...velocity], (_t, [x, z, vx, vz]) => {
    const r3 = Math.hypot(x!, z!) ** 3;
    return [vx!, vz!, (-mu * x!) / r3, (-mu * z!) / r3];
  }, duration, step);
  const r0 = Math.hypot(...position);
  const speed2 = velocity[0] ** 2 + velocity[1] ** 2;
  const energy = speed2 / 2 - mu / r0;
  const semiMajor = energy < 0 ? -mu / (2 * energy) : Infinity;
  return {
    /** Specific mechanical energy (J/kg); negative means a closed orbit. */
    energy,
    semiMajorAxis: semiMajor,
    period: energy < 0 ? 2 * Math.PI * Math.sqrt(semiMajor ** 3 / mu) : Infinity,
    angularMomentum: position[0] * velocity[1] - position[1] * velocity[0],
    duration: sim.duration,
    at(t: number): { x: number; z: number; vx: number; vz: number } {
      const [x, z, vx, vz] = sim.at(t) as [number, number, number, number];
      return { x, z, vx, vz };
    },
  };
}

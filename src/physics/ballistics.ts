/** One uninterrupted flight under gravity, between two bounces. */
export interface Hop {
  /** Start time (seconds) and duration. */
  t0: number;
  duration: number;
  x0: number;
  z0: number;
  vx: number;
  vz: number;
}

export interface BallisticOptions {
  /** Start position (x, z) of the ball's center, in meters. */
  position: [number, number];
  /** Start velocity (vx, vz) in m/s. */
  velocity: [number, number];
  g?: number;
  /** Height of the ball's center when it rests on the ground (the ball's radius). */
  ground?: number;
  /** Fraction of the vertical speed kept after each bounce (0 = no bounce). */
  restitution?: number;
  /** Fraction of the horizontal speed kept after each bounce. */
  friction?: number;
  /** The ball stops once a bounce would leave it slower than this (m/s). */
  stopBelow?: number;
}

export interface BallState {
  x: number;
  z: number;
  vx: number;
  vz: number;
}

/**
 * Exact motion of a bouncing ball in the Oxz plane (no air resistance). Every hop is a parabola,
 * so any time can be evaluated directly, which keeps frames independent of each other.
 */
export class Trajectory {
  readonly hops: Hop[] = [];
  readonly g: number;
  readonly ground: number;

  constructor({ position, velocity, g = 9.81, ground = 0, restitution = 0, friction = 1, stopBelow = 0.4 }: BallisticOptions) {
    if (g <= 0) throw new RangeError("g must be positive");
    if (restitution < 0 || restitution > 1) throw new RangeError("restitution must be between 0 and 1");
    this.g = g;
    this.ground = ground;
    let [x0, z0] = position;
    let [vx, vz] = velocity;
    let t0 = 0;
    for (let i = 0; i < 40; i++) {
      const duration = (vz + Math.sqrt(vz * vz + 2 * g * Math.max(0, z0 - ground))) / g;
      this.hops.push({ t0, duration, x0, z0, vx, vz });
      const impact = vz - g * duration;
      x0 += vx * duration;
      z0 = ground;
      t0 += duration;
      vz = -impact * restitution;
      vx *= friction;
      if (vz < stopBelow) break;
    }
  }

  /** Time at which the ball comes to rest. */
  get duration(): number {
    const last = this.hops[this.hops.length - 1]!;
    return last.t0 + last.duration;
  }

  at(t: number): BallState {
    const time = Math.max(0, t);
    const last = this.hops[this.hops.length - 1]!;
    if (time >= this.duration) {
      return { x: last.x0 + last.vx * last.duration, z: this.ground, vx: 0, vz: 0 };
    }
    const hop = this.hops.find((h) => time < h.t0 + h.duration)!;
    const s = time - hop.t0;
    return { x: hop.x0 + hop.vx * s, z: hop.z0 + hop.vz * s - (this.g * s * s) / 2, vx: hop.vx, vz: hop.vz - this.g * s };
  }

  /** Highest point of every hop that goes upward. */
  get apexes(): { t: number; x: number; z: number }[] {
    return this.hops.filter((h) => h.vz > 0).map((h) => {
      const s = h.vz / this.g;
      return { t: h.t0 + s, x: h.x0 + h.vx * s, z: h.z0 + (h.vz * h.vz) / (2 * this.g) };
    });
  }

  /** Moments the ball touches the ground (the first is the end of the first flight). */
  get landings(): { t: number; x: number; speed: number }[] {
    return this.hops.map((h) => ({
      t: h.t0 + h.duration,
      x: h.x0 + h.vx * h.duration,
      speed: Math.hypot(h.vx, h.vz - this.g * h.duration),
    }));
  }
}

export const ballistic = (options: BallisticOptions): Trajectory => new Trajectory(options);

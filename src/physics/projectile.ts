import { Dynamic, type Primitive } from "../core/object.js";
import type { Vec3 } from "../core/vec3.js";

export interface ProjectileOptions {
  speed: number;
  angle: number;
  height?: number;
  g?: number;
}

/** Projectile motion (no air resistance) in the Oxz plane. */
export function projectile({ speed, angle, height = 0, g = 9.81 }: ProjectileOptions) {
  if (speed < 0 || height < 0 || g <= 0) throw new RangeError("Require speed >= 0, height >= 0, g > 0");
  const rad = (angle * Math.PI) / 180;
  const vx = speed * Math.cos(rad);
  const vz = speed * Math.sin(rad);
  const flightTime = (vz + Math.sqrt(vz * vz + 2 * g * height)) / g;
  const peakTime = Math.max(0, vz / g);
  return {
    flightTime,
    range: vx * flightTime,
    maxHeight: height + vz * peakTime - (g * peakTime ** 2) / 2,
    position: (t: number): Vec3 => [vx * t, 0, height + vz * t - (g * t * t) / 2],
    velocity: (t: number): Vec3 => [vx, 0, vz - g * t],
  };
}

/** Flying body with its path and velocity vectors; `param` is time (seconds). */
export function projectileBody(p: ReturnType<typeof projectile>, scale = 1, vectorScale = 0.15): Dynamic {
  const s = (a: Vec3): Vec3 => [a[0] * scale, a[1] * scale, a[2] * scale];
  return new Dynamic((t) => {
    const at = s(p.position(t));
    const vel = p.velocity(t);
    const arrowTo = (dx: number, dz: number, color: string): Primitive => ({
      kind: "path",
      points: [at, [at[0] + dx * vectorScale, 0, at[2] + dz * vectorScale]],
      color,
      width: 3.5,
      arrow: true,
    });
    return [
      { kind: "path", points: Array.from({ length: 81 }, (_, i) => s(p.position((t * i) / 80))), color: "#94a3b8", dashed: true },
      arrowTo(vel[0], 0, "#4ade80"),
      arrowTo(0, vel[2], "#f472b6"),
      arrowTo(vel[0], vel[2], "#fbbf24"),
      { kind: "ball", center: at, radius: 0.14, color: "#ef4444" },
    ];
  });
}

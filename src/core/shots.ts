import { Vector3 } from "three";
import type { CameraState } from "./camera.js";
import type { Animation } from "./animation.js";
import type { Vec3 } from "./vec3.js";

export interface ShotKey {
  azimuth: number; elevation: number; scale: number; target: Vec3; fov?: number; roll?: number;
}

export interface TimedShot {
  /** The shot lasts from `start` until the next shot (hard cut). */
  start: number;
  from: ShotKey;
  /** Camera move during the shot (orbit, dolly, track). */
  to?: Partial<ShotKey>;
}

export interface Shake { at: number; strength: number; duration?: number }

/** The camera at time `t` for an edit made of cuts, moves and impact shakes. */
export function shotAt(shots: readonly TimedShot[], end: number, t: number, shakes: readonly Shake[] = []): CameraState {
  if (!shots.length) throw new RangeError("shotAt needs at least one shot");
  let i = 0;
  while (i < shots.length - 1 && shots[i + 1]!.start <= t) i++;
  const s = shots[i]!;
  const next = shots[i + 1]?.start ?? end;
  const u = Math.max(0, Math.min(1, (t - s.start) / Math.max(1e-6, next - s.start)));
  const e = u * 0.6 + u * u * (3 - 2 * u) * 0.4;
  const a = s.from, b = { ...s.from, ...s.to };
  const mix = (x: number, y: number) => x + (y - x) * e;
  const target: Vec3 = [mix(a.target[0], b.target[0]), mix(a.target[1], b.target[1]), mix(a.target[2], b.target[2])];
  return shakeCamera({
    azimuth: mix(a.azimuth, b.azimuth), elevation: mix(a.elevation, b.elevation), scale: mix(a.scale, b.scale),
    target, fov: mix(a.fov ?? 40, b.fov ?? 40), roll: mix(a.roll ?? 0, b.roll ?? 0),
  }, t, shakes);
}

/** Adds the decaying jolts of impacts that happened before `t`. */
export function shakeCamera(state: ShotKey, t: number, shakes: readonly Shake[]): CameraState {
  let dx = 0, dz = 0, dr = 0;
  for (const k of shakes) {
    const age = t - k.at, d = k.duration ?? 0.3;
    if (age < 0 || age > d) continue;
    const amp = k.strength * (1 - age / d) ** 2;
    dx += Math.sin(age * 97) * amp; dz += Math.cos(age * 131) * amp; dr += Math.sin(age * 73) * amp * 12;
  }
  return { ...state, target: [state.target[0] + dx, state.target[1], state.target[2] + dz], roll: (state.roll ?? 0) + dr };
}

/** Scene animation that moves the camera along any function of time. */
export const cameraPath = (duration: number, at: (time: number) => CameraState): Animation => ({
  duration,
  apply: (p, camera) => void Object.assign(camera, at(p * duration)),
});

export interface Framing {
  azimuth: number;
  elevation: number;
  /** Lens angle (degrees, above 0). */
  fov?: number;
  roll?: number;
  /** How much of the frame the points should fill (0..1). */
  fill?: number;
  width?: number;
  height?: number;
}

/** Frames a set of world points: looks at their middle from the given direction, just close enough to hold them. */
export function fitShot(points: readonly Vec3[], { azimuth, elevation, fov = 40, roll = 0, fill = 0.85, width = 1280, height = 720 }: Framing): ShotKey {
  if (!points.length) throw new RangeError("fitShot needs at least one point");
  const a = (azimuth * Math.PI) / 180, e = (elevation * Math.PI) / 180;
  const toViewer = new Vector3(Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e));
  const forward = toViewer.clone().negate();
  const up0 = new Vector3(0, 0, 1).applyAxisAngle(toViewer, (roll * Math.PI) / 180);
  const right = forward.clone().cross(up0).normalize();
  const up = right.clone().cross(forward);
  const local = points.map((p) => { const v = new Vector3(...p); return [v.dot(right), v.dot(up), v.dot(forward)] as const; });
  const middle = (i: 0 | 1 | 2) => (Math.min(...local.map((p) => p[i])) + Math.max(...local.map((p) => p[i]))) / 2;
  let cx = middle(0), cy = middle(1);
  const cz = middle(2);
  const focal = height / (2 * Math.tan((fov * Math.PI) / 360));
  let distance = 0.1;
  // Fit, then re-centre on what is seen (perspective makes near things bigger), twice.
  for (let pass = 0; pass < 3; pass++) {
    distance = Math.max(0.1, ...local.map(([x, y, z]) => Math.max((focal * Math.abs(x - cx)) / ((fill * width) / 2), (focal * Math.abs(y - cy)) / ((fill * height) / 2)) - (z - cz)));
    if (pass === 2) break;
    const seen = local.map(([x, y, z]) => { const d = Math.max(0.1, distance + z - cz); return [(focal * (x - cx)) / d, (focal * (y - cy)) / d] as const; });
    cx += ((Math.min(...seen.map((p) => p[0])) + Math.max(...seen.map((p) => p[0]))) / 2) * (distance / focal);
    cy += ((Math.min(...seen.map((p) => p[1])) + Math.max(...seen.map((p) => p[1]))) / 2) * (distance / focal);
  }
  const target = right.clone().multiplyScalar(cx).addScaledVector(up, cy).addScaledVector(forward, cz);
  return { azimuth, elevation, fov, roll, scale: focal / distance, target: [target.x, target.y, target.z] };
}

/** The average of several framings (used to smooth a camera that follows its subjects). */
export function averageShot(keys: readonly ShotKey[]): ShotKey {
  const n = keys.length;
  const mean = (of: (k: ShotKey) => number) => keys.reduce((s, k) => s + of(k), 0) / n;
  return {
    azimuth: mean((k) => k.azimuth), elevation: mean((k) => k.elevation), scale: mean((k) => k.scale), fov: mean((k) => k.fov ?? 40), roll: mean((k) => k.roll ?? 0),
    target: [mean((k) => k.target[0]), mean((k) => k.target[1]), mean((k) => k.target[2])],
  };
}

/**
 * Maps video time to animation time along straight segments `[video, animation]`: keep the animation still for a
 * hit-stop, slow it for slow motion, then let it catch up so later beats stay on the music.
 */
export function timeWarp(points: readonly (readonly [number, number])[]): (time: number) => number {
  if (!points.length) throw new RangeError("timeWarp needs at least one point");
  for (let i = 1; i < points.length; i++) if (!(points[i]![0] > points[i - 1]![0] && points[i]![1] >= points[i - 1]![1])) throw new RangeError("timeWarp points must move forward");
  return (t) => {
    const first = points[0]!, last = points[points.length - 1]!;
    if (t <= first[0]) return t - first[0] + first[1];
    if (t >= last[0]) return t - last[0] + last[1];
    let i = 1;
    while (points[i]![0] < t) i++;
    const [v0, a0] = points[i - 1]!, [v1, a1] = points[i]!;
    return a0 + ((a1 - a0) * (t - v0)) / (v1 - v0);
  };
}

/** Scene animation that drives the camera from a shot list; start it at time 0. */
export const cameraTrack = (shots: readonly TimedShot[], duration: number, shakes: readonly Shake[] = []): Animation => ({
  duration,
  apply: (p, camera) => void Object.assign(camera, shotAt(shots, duration, p * duration, shakes)),
});

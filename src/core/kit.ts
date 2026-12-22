import { SceneObject } from "./object.js";
import { setCamera, type Animation } from "./animation.js";
import { clamp01, smooth } from "./ease.js";
import type { Scene } from "./scene.js";
import type { Camera } from "./camera.js";
import type { Primitive } from "./object.js";
import type { Vec3 } from "./vec3.js";

export { clamp01, smooth };

/** Part of the way through something: 0 before `from`, 1 after `to`. */
export const between = (v: number, from: number, to: number): number => clamp01((v - from) / (to - from));

const mix = (a: number, b: number, u: number): number => a + (b - a) * u;

/**
 * An object whose numbers (`f`) are animated (for example with `tween`) and restored before every frame,
 * so a frame depends only on its time. Extend it and implement `primitives(camera)`.
 */
export abstract class Rig extends SceneObject {
  f: Record<string, number> = {};
  constructor(private readonly defaults: Record<string, number>) {
    super();
    this.f = { ...defaults };
  }
  override reset(): void {
    super.reset();
    this.f = { ...this.defaults };
  }
}

/** Moves numbers of a rig from one value to another. Several keys can move together. */
export const tween = (rig: Rig, changes: Record<string, [number, number]>, duration: number, shape: (p: number) => number = smooth): Animation => ({
  duration,
  apply: (p) => { for (const [key, [from, to]] of Object.entries(changes)) rig.f[key] = mix(from, to, shape(p)); },
});

export interface Shot { azimuth: number; elevation: number; scale: number; target: Vec3; fov?: number }

/** Moves the camera between two shots (absolute values, so frames never depend on earlier frames). */
export const dolly = (from: Shot, to: Shot, duration: number): Animation => ({
  duration,
  apply: (p, camera) => {
    const u = smooth(p);
    camera.azimuth = mix(from.azimuth, to.azimuth, u);
    camera.elevation = mix(from.elevation, to.elevation, u);
    camera.scale = mix(from.scale, to.scale, u);
    camera.target = [mix(from.target[0], to.target[0], u), mix(from.target[1], to.target[1], u), mix(from.target[2], to.target[2], u)];
  },
});

/** Sets the camera at once. */
export const setShot = (shot: Shot): Animation => setCamera({ roll: 0, fov: 30, ...shot });

/**
 * A rig that draws whatever `build` returns, multiplied by its own opacity `op`.
 * `op` starts at 0 (hidden), so a layer shows nothing until `show()` or a tween raises it; pass `op: 1` in
 * `defaults` for a layer that should be visible from the start. Set `op` only through `defaults` or `f`, never outside.
 */
export class Layer extends Rig {
  constructor(defaults: Record<string, number>, private readonly build: (f: Record<string, number>, camera: Camera) => Primitive[]) {
    super({ op: 0, ...defaults });
  }
  override primitives(camera: Camera): Primitive[] {
    const op = this.f.op!;
    if (op < 0.004) return [];
    return this.build(this.f, camera).map((p) => ({ ...p, opacity: (p.opacity ?? 1) * op }) as Primitive);
  }
}

/** A script clock for long scenes: every call moves the clock forward to its time (never back) before it acts. */
export function timeline(scene: Scene) {
  const goto = (t: number): void => void (t > scene.duration + 1e-9 && scene.wait(t - scene.duration));
  return {
    goto,
    run: (t: number, ...animations: Animation[]): void => { goto(t); for (const a of animations) scene.start(a); },
    say: (t: number, text: string): void => { goto(t); scene.caption(text); },
    sound: (name: Parameters<Scene["sfx"]>[0], t: number, volume = 0.5, pitch?: number) => scene.sfx(name, { start: t, volume, ...(pitch ? { pitch } : {}) }),
  };
}

/**
 * Shows a layer from `from` to `to` seconds, fading in and out over 0.5 s. Its number `t` counts the seconds since it appeared.
 * It does not move the script clock. The layer is gone after `to`, so it cannot leak into later scenes.
 */
export function show(scene: Scene, layer: Layer, from: number, to: number): void {
  if (!(to > from)) throw new RangeError(`show(): "to" (${to}) must be after "from" (${from}).`);
  scene.add(layer);
  const length = to - from;
  const clock = timeline(scene);
  clock.run(from, {
    duration: length,
    apply: (p) => {
      const seconds = p * length;
      layer.f.op = Math.min(1, seconds / 0.5, (length - seconds) / 0.5);
      layer.f.t = seconds;
    },
  });
}

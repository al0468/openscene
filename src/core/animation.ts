import type { CameraState } from "./camera.js";
import type { SceneObject } from "./object.js";
import { add, mul, type Vec3 } from "./vec3.js";
import { smooth } from "./ease.js";

export interface Animation {
  duration: number;
  /** `p` goes from 0 to 1. */
  apply(p: number, camera: CameraState): void;
  /** The object stays hidden until this animation starts. */
  introduces?: SceneObject;
  /** Labels of this object are typed during the animation (used for typing sounds). */
  typing?: SceneObject;
}

export { smooth };

/** Draws strokes progressively. */
export const create = (o: SceneObject, duration = 1.5): Animation => ({
  duration,
  introduces: o,
  apply: (p) => void (o.state.progress = smooth(p)),
});

export const fadeIn = (o: SceneObject, duration = 0.8): Animation => ({
  duration,
  introduces: o,
  apply: (p) => void (o.state.opacity = smooth(p)),
});

export const fadeOut = (o: SceneObject, duration = 0.8): Animation => ({
  duration,
  apply: (p) => void (o.state.opacity *= 1 - smooth(p)),
});

export const moveBy = (o: SceneObject, delta: Vec3, duration = 1): Animation => ({
  duration,
  apply: (p) => void (o.state.offset = add(o.state.offset, mul(delta, smooth(p)))),
});

export const rotate = (o: SceneObject, degrees: number, duration = 2): Animation => ({
  duration,
  apply: (p) => void (o.state.angle += degrees * smooth(p)),
});

/** Rotates the camera around the scene. */
export const orbit = (degrees: number, duration = 4, elevationDelta = 0): Animation => ({
  duration,
  apply: (p, camera) => {
    camera.azimuth += degrees * smooth(p);
    camera.elevation += elevationDelta * smooth(p);
  },
});

export const zoom = (factor: number, duration = 1): Animation => ({
  duration,
  apply: (p, camera) => void (camera.scale *= 1 + (factor - 1) * smooth(p)),
});

/** Changes the lens angle (degrees). 0 = orthographic. With `scale` unchanged the subject at the target keeps its size (dolly zoom). */
export const lens = (fov: number, duration = 2): Animation => ({
  duration,
  apply: (p, camera) => void (camera.fov = (camera.fov ?? 0) * (1 - smooth(p)) + fov * smooth(p)),
});

/** Rotates the frame around the viewing direction (degrees, added to the current roll). */
export const roll = (degrees: number, duration = 1): Animation => ({
  duration,
  apply: (p, camera) => void (camera.roll = (camera.roll ?? 0) + degrees * smooth(p)),
});

/** Moves `state.param` from `from` to `to` at a constant rate. */
export const animateParam = (o: SceneObject, from: number, to: number, duration: number): Animation => ({
  duration,
  apply: (p) => void (o.state.param = from + (to - from) * p),
});

/** Types text one character at a time (constant rate). */
export const typeIn = (o: SceneObject, duration = 1): Animation => ({
  duration,
  introduces: o,
  typing: o,
  apply: (p) => void (o.state.progress = p),
});

/** Gradually blurs the whole drawing. */
export const defocus = (duration = 0.6, amount = 16): Animation => ({
  duration,
  apply: (p, camera) => void (camera.blur = amount * smooth(p)),
});

/** Gradually brings a blurred drawing into focus. */
export const focus = (duration = 0.8, amount = 16): Animation => ({
  duration,
  apply: (p, camera) => void (camera.blur = amount * (1 - smooth(p))),
});

/** Resets the camera instantly (scene cut). */
export const setCamera = (next: Partial<CameraState>): Animation => ({
  duration: 0,
  apply: (_p, camera) => void Object.assign(camera, next),
});

import type { VoxelBlock } from "./blocks.js";
import type { SoundName } from "../audio/synth.js";
import type { SoundOptions } from "../audio/mix.js";
import type { Camera } from "./camera.js";
import type { GeometrySpec, MaterialSpec, SpriteTexture } from "../render/spec.js";
import { add, rotateZ, type Vec3 } from "./vec3.js";

export type Primitive =
  | {
      kind: "path";
      points: Vec3[];
      color: string;
      width?: number;
      dashed?: boolean;
      /** Becomes dashed where a solid hides it (default: true). */
      autoHide?: boolean;
      arrow?: boolean;
      opacity?: number;
      /** Keeps this color even in the mono theme. */
      keepColor?: boolean;
    }
  /** A real 3D shape: sphere, box, cylinder, torus. Solids with `edges` are drawn as textbook line art. */
  | {
      kind: "mesh";
      geometry: Exclude<GeometrySpec, { kind: "polygon" }>;
      at: Vec3;
      /** Euler angles in radians (XYZ order). */
      rotation?: Vec3;
      scale?: Vec3;
      color: string;
      opacity?: number;
      shading?: "lit" | "flat";
      edges?: { color: string; width?: number; hiddenOpacity?: number };
      /** With `shading: "flat"`: hides what is behind it even when invisible (`opacity: 0`), so lines drawn on its far side turn dashed. */
      occlude?: boolean;
      keepColor?: boolean;
      /** Procedural texture, glow, shadows. */
      material?: MaterialSpec;
    }
  /** A group of textured cubes (Minecraft-style). Blocks fill whole grid cells; `at` moves the whole group, `size` is the world length of one block. */
  | { kind: "voxels"; blocks: readonly VoxelBlock[]; at: Vec3; size?: number; opacity?: number }
  /** A smooth rounded shape swept through points, cel shaded. */
  | { kind: "tube"; points: Vec3[]; radii: number | number[]; color: string; opacity?: number; keepColor?: boolean }
  /** SVG markup drawn flat on the screen, pinned to the world point `at`, or to the frame position `screen` (design pixels) when given. `scale` is pixels per SVG unit. */
  | { kind: "svg"; at: Vec3; body: string; scale: number; color: string; opacity?: number; keepColor?: boolean; screen?: readonly [number, number] }
  /** A generated picture facing the camera, or lying on the ground with `flat`. `size` is in world units. */
  | { kind: "sprite"; at: Vec3; size: number | readonly [number, number]; texture: SpriteTexture; color: string; opacity?: number; rotation?: number; intensity?: number; additive?: boolean; flat?: boolean; depthTest?: boolean; keepColor?: boolean }
  /** A strip between two polylines; `alphas` fades it along its length. */
  | { kind: "ribbon"; left: Vec3[]; right: Vec3[]; color: string; opacity?: number; alphas?: number[]; intensity?: number; additive?: boolean; depthTest?: boolean; keepColor?: boolean }
  /** `occlude`: the face hides what is behind it (faces of solids). */
  | { kind: "face"; points: Vec3[]; color: string; opacity: number; keepColor?: boolean; occlude?: boolean }
  /** `solid`: filled (light sources, particles) even in the mono theme. */
  | { kind: "ball"; center: Vec3; radius: number; color: string; solid?: boolean; opacity?: number; keepColor?: boolean }
  | {
      kind: "label";
      at: Vec3;
      text: string;
      color: string;
      size?: number;
      /** Screen-space offset (pixels). */
      dx?: number;
      dy?: number;
      /** Own opacity, multiplied with the object's. */
      opacity?: number;
      keepColor?: boolean;
      /** Show all characters regardless of the object's progress (the object does its own typing). */
      fixed?: boolean;
    };

export interface ObjectState {
  opacity: number;
  /** Fraction of the strokes already drawn, 0..1. */
  progress: number;
  offset: Vec3;
  /** Rotation around the vertical axis through `pivot` (degrees). */
  angle: number;
  /** Free parameter for dynamic objects. */
  param: number;
}

const initialState = (): ObjectState => ({
  opacity: 1,
  progress: 1,
  offset: [0, 0, 0],
  angle: 0,
  param: 0,
});

export abstract class SceneObject {
  state: ObjectState = initialState();
  pivot: Vec3 = [0, 0, 0];
  /** Sounds that play while this object is on screen. */
  readonly sounds: ({ name: SoundName } & SoundOptions)[] = [];

  /** Called before every frame so that state depends only on time. */
  reset(): void {
    this.state = initialState();
  }

  /** Converts the object's local coordinates to world coordinates. */
  place(p: Vec3): Vec3 {
    return add(rotateZ(p, this.state.angle, this.pivot), this.state.offset);
  }

  abstract primitives(camera: Camera): Primitive[];
}

/** An object whose shape is recomputed from `state.param`. */
export class Dynamic extends SceneObject {
  constructor(private readonly build: (param: number, camera: Camera) => Primitive[]) {
    super();
  }
  primitives(camera: Camera): Primitive[] {
    return this.build(this.state.param, camera);
  }
}

/** Attaches a sound to an object: it starts when the object appears and stops when it is cleared. */
export function withSound<T extends SceneObject>(object: T, name: SoundName, options: SoundOptions = {}): T {
  object.sounds.push({ name, ...options });
  return object;
}

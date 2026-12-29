/**
 * Everything the browser needs to draw one frame. It is plain JSON: the Node side evaluates the scene at a
 * time, and the page (three.js) only draws what it is told. Coordinates are world units (x right, z up).
 */
import type { TextureImage } from "./image.js";

export type V3 = readonly [number, number, number];

export interface CameraSpec {
  orthographic: boolean;
  position: V3;
  target: V3;
  up: V3;
  /** Vertical field of view in degrees (perspective only). */
  fov: number;
  /** Half of the visible world height at the target (orthographic only). */
  halfHeight: number;
  near: number;
  far: number;
}

export type GeometrySpec =
  | { kind: "sphere"; radius: number }
  /** A smooth sphere with its poles on the z axis, for latitude–longitude maps: longitude 0 faces +x, 90° east faces +y. */
  | { kind: "globe"; radius: number }
  | { kind: "box"; size: V3 }
  | { kind: "cylinder"; radiusTop: number; radiusBottom: number; height: number }
  | { kind: "torus"; radius: number; tube: number }
  /** A flat convex polygon with its corners given in world space (position/rotation/scale are ignored). */
  | { kind: "polygon"; points: V3[] };

export interface LineSpec {
  type: "line";
  id: string;
  points: V3[];
  color: string;
  /** Width in design pixels. */
  width: number;
  opacity: number;
  dashed?: boolean;
  /** Draws an arrow head at the last point. */
  arrow?: boolean;
  /** Set false for strokes that must stay visible in front of solids. */
  depthTest?: boolean;
  /** Also draws the parts hidden behind solids, dashed. */
  hiddenDashed?: boolean;
}

/** Surface detail for a mesh. Textures are generated in code, so there is nothing to license. */
export interface MaterialSpec {
  texture?: "paper" | "layers" | "wood" | "earth" | "moon" | "windows";
  /** How many times the texture repeats across a face. */
  repeat?: readonly [number, number];
  roughness?: number;
  /** 0..1: how much the surface glows with its own color, regardless of lights. */
  emissive?: number;
  /** A soft rim of light around a sphere (an atmosphere). */
  halo?: boolean;
  /** Casts and receives shadows (needs `environment.shadow`). */
  shadow?: boolean;
  /** Your own picture wrapped onto the mesh, made with `textureImage()`. Replaces `texture`; `color` tints it. */
  image?: TextureImage;
}

/** The content of a `TextureImage`: a PNG, JPEG or WebP picture as a data URI. */
export interface ImageSpec {
  url: string;
}


/** A smooth rounded shape swept through `points` (limbs, ropes, tentacles). Two close points give an egg-shaped ball. */
export interface TubeSpec {
  type: "tube";
  id: string;
  points: V3[];
  radii: number[];
  color: string;
  opacity: number;
}

export type SpriteTexture = "glow" | "flame" | "puff" | "ring" | "shadow" | "crack" | "star";

/** A picture generated in code that faces the camera (or lies on the ground with `flat`). */
export interface SpriteSpec {
  type: "sprite";
  id: string;
  position: V3;
  size: readonly [number, number];
  /** Radians. */
  rotation: number;
  texture: SpriteTexture;
  color: string;
  opacity: number;
  /** Brightness multiplier; above 1 it glows with bloom. */
  intensity: number;
  additive: boolean;
  flat: boolean;
  depthTest: boolean;
}

/** A strip between two polylines with its own opacity along the way: slashes, trails, light spikes. */
export interface RibbonSpec {
  type: "ribbon";
  id: string;
  left: V3[];
  right: V3[];
  alphas: number[];
  color: string;
  opacity: number;
  intensity: number;
  additive: boolean;
  depthTest: boolean;
}

/** Full-frame finishing applied after the 3D picture is drawn. */
export interface PostSpec {
  /** Blend towards a color (0..1). */
  flash?: { color: string; amount: number };
  /** Two-tone "impact frame": dark ink against `color` (0..1). */
  impact?: { color: string; amount: number };
  /** Zoom blur away from a point given in design pixels; strength about 0.02..0.15. */
  radial?: { x: number; y: number; strength: number };
  /** Color fringing in design pixels at the frame edge. */
  aberration?: number;
  /** 0..1 darkening of the corners. */
  vignette?: number;
  saturation?: number;
  contrast?: number;
}

/** Sky and lights for one moment. Without it the default rig (a lamp that follows the camera) is used. */
export interface EnvironmentSpec {
  sky?: { top: string; bottom: string; stars?: number };
  /** A painted 360° sky that turns with the camera: gradient, smoke clouds and a distant skyline. Replaces `sky`. */
  panorama?: { top: string; horizon: string; ground: string; smoke?: string; skyline?: string; stars?: number; seed?: number };
  /** Distance haze on solid meshes. */
  fog?: { color: string; near: number; far: number };
  ambient?: { color: string; intensity: number };
  /** Directional lights; `from` points from the scene towards the light. */
  lights?: { color: string; intensity: number; from: V3 }[];
  /** Soft shadows from the first light, covering a sphere around `center`. */
  shadow?: { center: V3; radius: number };
  /** Depth of field: distance from the camera that stays sharp, and how fast the rest blurs. */
  focus?: { distance: number; aperture: number; maxBlur?: number };
}

export interface MeshSpec {
  type: "mesh";
  id: string;
  geometry: GeometrySpec;
  position: V3;
  /** Euler angles (radians, XYZ order). */
  rotation?: V3;
  scale?: V3;
  color: string;
  opacity: number;
  /** "lit" reacts to light (spheres look round); "flat" is a plain tint. */
  shading: "lit" | "flat";
  /** Writes depth so that things behind it can be hidden (solids). */
  occlude?: boolean;
  /** `image` is a key of `FrameSpec.images`. */
  material?: Omit<MaterialSpec, "image"> & { image?: string };
  /** Line-art outline: visible edges solid, hidden edges dashed. */
  edges?: { color: string; width: number; hiddenOpacity: number };
}

/** A group of textured cubes drawn as one mesh. */
export interface VoxelSpec {
  type: "voxels";
  id: string;
  blocks: readonly (readonly [number, number, number, string])[];
  position: V3;
  size: number;
  opacity: number;
}

/** Text placed on the screen (already projected by the Node side): x is the left edge and y the vertical centre, in design pixels. */
export interface TextSpec {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  opacity: number;
}

export type NodeSpec = LineSpec | MeshSpec | VoxelSpec | TubeSpec | SpriteSpec | RibbonSpec;

export interface CaptionSpec {
  /** The visible (already typed) lines. */
  lines: string[];
  /** Full length of each line in characters: the line is positioned as if completely typed, so it does not shift. */
  columns: number[];
  position: "title" | "bottom";
  color: string;
  size: number;
  /** Baseline of the first line, design pixels. */
  top: number;
  /** Caret after this line index and character count, or undefined when hidden. */
  caret?: { line: number; column: number };
}

export interface FrameSpec {
  /** Pictures used by the meshes of this frame, by key. */
  images?: Record<string, ImageSpec>;
  nodes: NodeSpec[];
  texts: TextSpec[];
  captions: CaptionSpec[];
  camera: CameraSpec;
  /** Extra SVG drawn over everything in design coordinates (logo, timeline bars). */
  overlay: string;
  /** Blur of the 3D layer in design pixels. */
  blur: number;
  environment?: EnvironmentSpec;
  post?: PostSpec;
}

export interface StageOptions {
  /** Design size; the output is `width * pixelRatio` by `height * pixelRatio`. */
  width: number;
  height: number;
  pixelRatio: number;
  background: string;
  /** Soft glow around bright strokes: 0 = off. */
  glow: number;
  font: string;
  /** Anti-aliasing samples (default 4). Fewer is much faster without a GPU. */
  samples?: number;
}

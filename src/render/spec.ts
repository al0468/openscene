/**
 * Everything the browser needs to draw one frame. It is plain JSON: the Node side evaluates the scene at a
 * time, and the page (three.js) only draws what it is told. Coordinates are world units (x right, z up).
 */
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
}

/** Sky and lights for one moment. Without it the default rig (a lamp that follows the camera) is used. */
export interface EnvironmentSpec {
  sky?: { top: string; bottom: string; stars?: number };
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
  material?: MaterialSpec;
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
  nodes: (LineSpec | MeshSpec | VoxelSpec)[];
  texts: TextSpec[];
  captions: CaptionSpec[];
  camera: CameraSpec;
  /** Extra SVG drawn over everything in design coordinates (logo, timeline bars). */
  overlay: string;
  /** Blur of the 3D layer in design pixels. */
  blur: number;
  environment?: EnvironmentSpec;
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
}

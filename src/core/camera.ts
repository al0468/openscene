import { OrthographicCamera, PerspectiveCamera, Vector3 } from "three";
import { dot, sub, type Vec3 } from "./vec3.js";
import type { CameraSpec } from "../render/spec.js";

export interface CameraState {
  /** Rotation around the z axis (degrees). */
  azimuth: number;
  /** Viewing angle from above (degrees). */
  elevation: number;
  /** Pixels per world unit. */
  scale: number;
  /** The point shown at the center of the frame. */
  target: Vec3;
  /** Lens angle in degrees (vertical field of view). `0` or unset = orthographic (parallel projection). */
  fov?: number;
  /** Rotation of the frame around the viewing direction (degrees). */
  roll?: number;
  /** Blur applied to the drawing (pixels), used for transitions. */
  blur?: number;
}

export interface Projected {
  x: number;
  y: number;
  /** Larger values are closer to the viewer. */
  depth: number;
}

/** Offscreen position used for points behind a perspective camera. */
const FAR_AWAY = 1e7;

/**
 * The scene camera. three.js does all the maths: an orthographic lens by default (like textbook figures),
 * a perspective lens when `fov > 0`. `scale` always means pixels per world unit at the target, so changing
 * `fov` while keeping `scale` gives a dolly zoom.
 */
export class Camera {
  /** Unit vector from the target towards the camera. */
  readonly toViewer: Vec3;
  private readonly lens: PerspectiveCamera | OrthographicCamera;
  /** Nearest visible distance in front of a perspective lens (points closer than this are not drawn). */
  private readonly near: number;
  private readonly perspective: boolean;

  constructor(readonly state: CameraState, readonly width: number, readonly height: number) {
    const a = (state.azimuth * Math.PI) / 180;
    const e = (state.elevation * Math.PI) / 180;
    const direction = new Vector3(Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e));
    this.toViewer = [direction.x, direction.y, direction.z];

    const fov = state.fov ?? 0;
    if (fov >= 179) throw new RangeError("camera.fov must be below 179 degrees");
    this.perspective = fov > 0;
    const visibleHeight = height / state.scale;
    const distance = this.perspective ? visibleHeight / (2 * Math.tan((fov * Math.PI) / 360)) : 1000;
    this.near = distance * 0.05;
    this.lens = this.perspective
      ? new PerspectiveCamera(fov, width / height, this.near, distance * 60)
      : new OrthographicCamera((-width / 2) / state.scale, width / 2 / state.scale, height / 2 / state.scale, (-height / 2) / state.scale, 0.1, distance * 2);

    // Camera "up" starts as world z (the scene's vertical), then rolls around the viewing direction.
    const up = new Vector3(0, 0, 1);
    // Looking straight down (or up) z cannot be up, so take what it tends to as the elevation approaches ±90°.
    if (Math.abs(direction.z) > 0.999999) up.set(Math.cos(a), Math.sin(a), 0).multiplyScalar(-Math.sign(direction.z));
    up.applyAxisAngle(direction, ((state.roll ?? 0) * Math.PI) / 180);
    const target = new Vector3(...state.target);
    this.lens.up.copy(up);
    this.lens.position.copy(target).addScaledVector(direction, distance);
    this.lens.lookAt(target);
    this.lens.updateMatrixWorld(true);
    this.lens.updateProjectionMatrix();
  }

  /** The camera as plain data for the browser renderer. */
  toSpec(): CameraSpec {
    const lens = this.lens;
    const orthographic = !this.perspective;
    return {
      orthographic,
      position: [lens.position.x, lens.position.y, lens.position.z],
      target: [...this.state.target],
      up: [lens.up.x, lens.up.y, lens.up.z],
      fov: this.state.fov ?? 0,
      halfHeight: this.height / this.state.scale / 2,
      near: lens.near,
      far: lens.far,
    };
  }

  get isPerspective(): boolean {
    return this.perspective;
  }

  /** Unit vector from point `p` towards the eye: constant for orthographic, converging for perspective. */
  viewDirection(p: Vec3): Vec3 {
    if (!this.perspective) return this.toViewer;
    const e = this.lens.position;
    const d = new Vector3(e.x - p[0], e.y - p[1], e.z - p[2]).normalize();
    return [d.x, d.y, d.z];
  }

  /** How much bigger than `scale` one unit looks at point `p` (1 for orthographic; above 1 when closer than the target). */
  magnification(p: Vec3): number {
    if (!this.perspective) return 1;
    const right = new Vector3().setFromMatrixColumn(this.lens.matrixWorld, 0);
    const a = this.project(p);
    const b = this.project([p[0] + right.x, p[1] + right.y, p[2] + right.z]);
    const m = Math.hypot(b.x - a.x, b.y - a.y) / this.state.scale;
    return Number.isFinite(m) && m < 1e4 ? m : 0;
  }

  project(p: Vec3): Projected {
    const depth = dot(sub(p, this.state.target), this.toViewer);
    const v = new Vector3(p[0], p[1], p[2]);
    if (this.perspective && v.clone().applyMatrix4(this.lens.matrixWorldInverse).z > -this.near) {
      return { x: FAR_AWAY, y: FAR_AWAY, depth }; // behind the camera
    }
    v.project(this.lens);
    return { x: this.width / 2 + (v.x * this.width) / 2, y: this.height / 2 - (v.y * this.height) / 2, depth };
  }
}

import { Dynamic, SceneObject, type Primitive } from "../core/object.js";
import { type Camera } from "../core/camera.js";
import { add, type Vec3 } from "../core/vec3.js";
import { ballistic } from "../physics/ballistics.js";
import { type Pose, type Human } from "./human.js";

/** Applies a point-to-point mapping to every point of some primitives. */
export function mapPoints(primitives: Primitive[], map: (p: Vec3) => Vec3): Primitive[] {
  return primitives.map((p): Primitive => {
    switch (p.kind) {
      case "path":
      case "face":
        return { ...p, points: p.points.map(map) };
      case "ball":
        return { ...p, center: map(p.center) };
      case "mesh":
      case "voxels":
        return { ...p, at: map(p.at) };
      case "label":
      case "sprite":
      case "svg":
        return { ...p, at: map(p.at) };
      case "tube":
        return { ...p, points: p.points.map(map) };
      case "ribbon":
        return { ...p, left: p.left.map(map), right: p.right.map(map) };
    }
  });
}

/** Moves every point of some primitives by `d`. */
export const translate = (primitives: Primitive[], d: Vec3): Primitive[] => mapPoints(primitives, (q) => add(q, d));

/**
 * Turns a thing built along +x (blade, staff, pointer) so that +x follows `direction`, keeping its local z
 * as close to "up" as possible, then moves its origin to `origin`.
 */
function aim(primitives: Primitive[], direction: Vec3, origin: Vec3): Primitive[] {
  const length = Math.hypot(...direction) || 1;
  const x: Vec3 = [direction[0] / length, direction[1] / length, direction[2] / length];
  let up: Vec3 = [0, 0, 1];
  if (Math.abs(x[2]) > 0.98) up = [0, 1, 0];
  const dot = x[0] * up[0] + x[1] * up[1] + x[2] * up[2];
  let z: Vec3 = [up[0] - dot * x[0], up[1] - dot * x[1], up[2] - dot * x[2]];
  const zl = Math.hypot(...z);
  z = [z[0] / zl, z[1] / zl, z[2] / zl];
  const y: Vec3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  return mapPoints(primitives, (q) => [
    origin[0] + x[0] * q[0] + y[0] * q[1] + z[0] * q[2],
    origin[1] + x[1] * q[0] + y[1] * q[1] + z[1] * q[2],
    origin[2] + x[2] * q[0] + y[2] * q[1] + z[2] * q[2],
  ]);
}

/** A plain ball centered on the origin, a handy thing to carry or throw. */
export const ballObject = (radius = 0.15, color = "#ffffff"): SceneObject =>
  new Dynamic((): Primitive[] => [{ kind: "ball", center: [0, 0, 0], radius, color, solid: true }]);

type Hand = "L" | "R";
const handOf = (man: Human, pose: Pose, at: Vec3, hand: Hand): Vec3 => man.joints(pose, at)[hand === "R" ? "handR" : "handL"];

export interface CarryOptions {
  /** Which hand holds the thing. Default `"R"`. */
  hand?: Hand;
  /** Where the hand grips the thing, in the thing's own coordinates (its origin by default). */
  grip?: Vec3;
  /**
   * `"forearm"` also turns the thing with the forearm, so that its +x axis points from the elbow to the hand:
   * build a sword, staff or pointer along +x and it follows every swing of the arm.
   */
  align?: "forearm";
}

/**
 * Makes any object follow a figure's hand, whatever the pose is. The object is drawn with its origin
 * (or its `grip` point) in the hand, so build it around the origin: a ball centered on `[0, 0, 0]`,
 * a book lying flat from the origin, a flag whose pole starts at the origin.
 * Add the result to the scene instead of the object itself.
 */
export function carry(man: Human, thing: SceneObject, { hand = "R", grip = [0, 0, 0], align }: CarryOptions = {}): Dynamic {
  return new Dynamic((_, camera: Camera): Primitive[] => {
    const at = man.place(handOf(man, man.pose, man.at, hand));
    const primitives = thing.primitives(camera);
    if (align === "forearm") {
      const joints = man.joints(man.pose, man.at);
      const elbow = man.place(hand === "R" ? joints.elbowR : joints.elbowL);
      const moved = mapPoints(primitives, (q) => [q[0] - grip[0], q[1] - grip[1], q[2] - grip[2]]);
      return aim(moved, [at[0] - elbow[0], at[1] - elbow[1], at[2] - elbow[2]], at);
    }
    return translate(primitives, [at[0] - grip[0], at[1] - grip[1], at[2] - grip[2]]);
  });
}

export interface ThrownOptions extends CarryOptions {
  /** The pose the figure is in when the thing leaves the hand. It starts from that hand position. */
  release: Pose;
  /** Launch velocity `[forward, up]` in m/s. `forward` follows the figure's facing; a negative `up` slams it down. */
  velocity: [forward: number, up: number];
  /** Where the thing's origin rests on the ground (a ball's radius). Default 0. */
  ground?: number;
  /** Fraction of the vertical speed kept after each bounce. Default 0.7. */
  restitution?: number;
  /** Fraction of the horizontal speed kept after each bounce. Default 0.8. */
  friction?: number;
  /** Gravity in m/s². Default 9.81. */
  g?: number;
  /** Where the figure stands when it lets go (default: where it was created). Set it if the figure walked before the throw. */
  at?: Vec3;
}

/**
 * Any object held in a hand and then thrown. Its parameter is the time since release (drive it with
 * `animateParam`): for `t < 0` the thing follows the hand; from `t = 0` it leaves the hand position of the
 * `release` pose and flies and bounces in the direction the figure faces. Things do not spin.
 */
export function thrown(man: Human, thing: SceneObject, options: ThrownOptions): Dynamic {
  const { hand = "R", grip = [0, 0, 0], release, velocity, ground = 0, restitution = 0.7, friction = 0.8, g = 9.81, at = man.at } = options;
  const start = handOf(man, release, at, hand);
  const yaw = (man.facing * Math.PI) / 180;
  const forward: [number, number] = [Math.cos(yaw), Math.sin(yaw)];
  const flight = ballistic({ position: [0, start[2]], velocity, ground, restitution, friction, g });
  return new Dynamic((t, camera: Camera): Primitive[] => {
    let origin: Vec3;
    if (t < 0) {
      origin = man.place(handOf(man, man.pose, man.at, hand));
    } else {
      const { x, z } = flight.at(t);
      origin = [start[0] + forward[0] * x, start[1] + forward[1] * x, z];
    }
    return translate(thing.primitives(camera), [origin[0] - grip[0], origin[1] - grip[1], origin[2] - grip[2]]);
  });
}

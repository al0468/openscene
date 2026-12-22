import { lerpNumber as lerp } from "../core/ease.js";
import { smooth, type Animation } from "../core/animation.js";
import { SceneObject, type Primitive } from "../core/object.js";
import type { Camera } from "../core/camera.js";
import { add, cross, mul, norm, type Vec3 } from "../core/vec3.js";

/**
 * Joint angles in degrees. Limbs hang straight down at 0 and swing forward (toward the facing direction)
 * when positive. The forearm points at `shoulder + elbow`; the shin points at `hip - knee`.
 * The optional third number of a limb raises it sideways (away from the body) by that angle, so `[90, 0, 90]`
 * is an arm held out to the side. An optional fourth number gives the lower segment (forearm, shin) its own
 * sideways angle; without it the whole limb spreads together. `legL: [0, 0, 50, 0]` is a horse stance:
 * thighs out, shins straight down.
 */
export interface Pose {
  /** Torso lean, forward positive. */
  lean: number;
  armL: [shoulder: number, elbow: number, side?: number, forearmSide?: number];
  armR: [shoulder: number, elbow: number, side?: number, forearmSide?: number];
  legL: [hip: number, knee: number, side?: number, shinSide?: number];
  legR: [hip: number, knee: number, side?: number, shinSide?: number];
  /** Sideways tilt of the upper body, toward the figure's left when positive (for dives and cartwheels). Default 0. */
  tilt?: number;
  /** Turns the shoulders about the spine, toward the figure's left when positive (wind-ups, throws). Default 0. */
  twist?: number;
  /** Head nod, forward (down) positive. The head is a ball, so a nod moves it forward and down. Default 0. */
  nod?: number;
  /** Head tilt toward the figure's left shoulder when positive. Default 0. */
  headTilt?: number;
  /** Jump height of the whole body as a fraction of the figure's height (0 = feet on the ground). Default 0. */
  hop?: number;
  /** Slides the whole body sideways toward the figure's left, as a fraction of its height (weight shifts, side steps). Default 0. */
  sway?: number;
}

export const REST: Pose = { lean: 0, armL: [4, 6], armR: [-4, 6], legL: [3, 0], legR: [-3, 0] };

export interface Joints {
  head: Vec3;
  neck: Vec3;
  hip: Vec3;
  shoulderL: Vec3; shoulderR: Vec3; hipL: Vec3; hipR: Vec3;
  elbowL: Vec3; handL: Vec3; elbowR: Vec3; handR: Vec3;
  kneeL: Vec3; footL: Vec3; kneeR: Vec3; footR: Vec3;
  /** Tips of the feet (the ankle is `footL` / `footR`). */
  toeL: Vec3; toeR: Vec3;
}

export interface HumanOptions {
  /** Where the feet stand (x, y, z). */
  at?: Vec3;
  /** Height in meters, or in your world units. */
  height?: number;
  /** Color of the whole figure (default white). Kept even in the mono theme. */
  color?: string;
  width?: number;
  /** Direction the figure faces, in degrees around the vertical axis: 0 looks toward +x, 90 toward +y. */
  facing?: number;
  /**
   * `"flat"` (default) draws a figure in one vertical plane, ideal for side views.
   * `"3d"` gives it shoulders and hips and a head that always faces the camera, so it reads well from any angle.
   */
  body?: "flat" | "3d";
  /** `"ball"` (default) is a solid ball; `"ring"` is a hollow circle with the same line width as the limbs, always facing the camera. */
  head?: "ball" | "ring";
}

const rad = (d: number) => (d * Math.PI) / 180;

const flatten = (p: Pose): number[] => [
  p.lean, p.tilt ?? 0, p.twist ?? 0, p.nod ?? 0, p.headTilt ?? 0, p.hop ?? 0, p.sway ?? 0,
  ...[p.armL, p.armR, p.legL, p.legR].flatMap((l) => [l[0], l[1], l[2] ?? 0, l[3] ?? l[2] ?? 0]),
];
const unflatten = (v: number[]): Pose => {
  const limb = (i: number): [number, number, number, number] => [v[i]!, v[i + 1]!, v[i + 2]!, v[i + 3]!];
  return { lean: v[0]!, tilt: v[1]!, twist: v[2]!, nod: v[3]!, headTilt: v[4]!, hop: v[5]!, sway: v[6]!, armL: limb(7), armR: limb(11), legL: limb(15), legR: limb(19) };
};
/** Mixes two poses: `0` gives `a`, `1` gives `b`. Handy for rebounds and for softer or stronger versions of a move. */
export const blendPoses = (a: Pose, b: Pose, u: number): Pose => {
  const [x, y] = [flatten(a), flatten(b)];
  return unflatten(x.map((v, i) => lerp(v, y[i]!, u)));
};

/**
 * Two-bone reach: the angles `[a, k]` of a limb whose two segments of length `first` and `second` (equal
 * lengths assumed) must end `dx` forward and `dz` up from its root. Unreachable targets are clamped to
 * a straight limb pointing at the target.
 */
function reachAngles(length: number, dx: number, dz: number): { direction: number; bend: number } {
  const distance = Math.min(Math.hypot(dx, dz), 2 * length * 0.9999);
  return { direction: (Math.atan2(dx, -dz) * 180) / Math.PI, bend: (2 * Math.acos(distance / (2 * length)) * 180) / Math.PI };
}

/**
 * A human figure drawn as simple lines and a round head. The hip height is solved so the lower foot always touches the ground, whatever the pose.
 * Move it with animations; change its pose with `act` and `walkBy`.
 */
export class Human extends SceneObject {
  pose: Pose = { ...REST };
  readonly height: number;
  readonly at: Vec3;
  readonly facing: number;
  readonly body: "flat" | "3d";

  constructor(private readonly options: HumanOptions = {}) {
    super();
    this.height = options.height ?? 1.75;
    this.at = options.at ?? [0, 0, 0];
    this.facing = options.facing ?? 0;
    this.body = options.body ?? "flat";
  }

  override reset(): void {
    super.reset();
    this.pose = { ...REST };
  }

  /**
   * Leg angles `[hip, knee]` that put the ankle `dx` forward and `dz` up from the hip (both in the figure's own
   * frame, meters). Use it to land a foot exactly on a ball or a step.
   */
  reachLeg(dx: number, dz: number): [hip: number, knee: number] {
    const { direction, bend } = reachAngles(0.25 * this.height, dx, dz);
    return [direction + bend / 2, bend];
  }

  /** Arm angles `[shoulder, elbow]` that put the hand `dx` forward and `dz` up from the shoulder. */
  reachArm(dx: number, dz: number): [shoulder: number, elbow: number] {
    const { direction, bend } = reachAngles(0.17 * this.height, dx, dz);
    return [direction - bend / 2, bend];
  }

  /** The head ball sits 1.6 radii from the neck; nod and tilt swing it around the neck. */
  private headPosition(pose: Pose, neck: [number, number, number], radius: number, upperBody: (x: number, y: number, z: number) => Vec3): Vec3 {
    const pitch = rad(pose.lean + (pose.nod ?? 0));
    const side = rad(pose.headTilt ?? 0);
    const reach = radius * 1.6;
    return upperBody(neck[0] + Math.sin(pitch) * Math.cos(side) * reach, Math.sin(side) * reach, neck[2] + Math.cos(pitch) * Math.cos(side) * reach);
  }

  /** Height of the hip above the ground for a pose (the lowest foot touches the ground). */
  hipHeight(pose: Pose): number {
    const j = this.joints(pose, [0, 0, 0]);
    return j.hip[2];
  }

  /** Joint positions for a pose, in world coordinates, with the hip above `origin` (default: `at`). */
  joints(pose: Pose = this.pose, origin: Vec3 = this.at): Joints {
    const h = this.height;
    const [thigh, shin, torso, upper, lower, headR, foot] = [0.25 * h, 0.25 * h, 0.3 * h, 0.17 * h, 0.17 * h, 0.07 * h, 0.09 * h];
    const hipW = 0; // arms hang from one point at the neck and legs from one point at the hip: a classic simple figure
    const yaw = rad(this.facing);
    const forward: Vec3 = [Math.cos(yaw), Math.sin(yaw), 0];
    const left: Vec3 = [-Math.sin(yaw), Math.cos(yaw), 0];
    // Local coordinates: x forward, y left, z up. `to` turns them into world offsets.
    const to = (x: number, y: number, z: number): Vec3 => add(add(mul(forward, x), mul(left, y)), [0, 0, z]);
    const swing = (angle: number, length: number): [number, number] => [Math.sin(rad(angle)) * length, -Math.cos(rad(angle)) * length];
    type V = [number, number, number];
    // Raises a limb vector sideways by `ab` degrees, away from the body on `side` (+1 left, -1 right).
    const spread = (v: V, side: number, ab: number): V => [v[0], v[1] - side * v[2] * Math.sin(rad(ab)), v[2] * Math.cos(rad(ab))];

    const plus = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    const leg = (side: number, hipAngle: number, knee: number, ab = 0, ab2 = ab) => {
      const [kx, kz] = swing(hipAngle, thigh);
      const shinAngle = hipAngle - knee;
      const [fx, fz] = swing(shinAngle, shin);
      // The toes drop away from a swinging shin (pointed foot) and lie flat when the leg is under the body.
      const pitch = -Math.min(40, 0.5 * Math.abs(shinAngle));
      const kneeP = spread([kx, 0, kz], side, ab);
      const ankleP = plus(kneeP, spread([fx, 0, fz], side, ab2));
      const toeP = plus(ankleP, spread([Math.cos(rad(pitch)) * foot, 0, Math.sin(rad(pitch)) * foot], side, ab2));
      const rel = (r: V): V => [r[0], r[1] + side * hipW, r[2]];
      return { knee: rel(kneeP), foot: rel(ankleP), toe: rel(toeP) };
    };
    const legL = leg(1, ...pose.legL);
    const legR = leg(-1, ...pose.legR);
    const lift = -Math.min(legL.foot[2], legL.toe[2], legR.foot[2], legR.toe[2]);
    const hip: Vec3 = add([origin[0], origin[1], origin[2] + lift + (pose.hop ?? 0) * h], mul(left, (pose.sway ?? 0) * h));

    // Upper body is tilted sideways about the forward axis through the hip.
    const tilt = rad(pose.tilt ?? 0);
    const upperBody = (x: number, y: number, z: number): Vec3 =>
      add(hip, to(x, y * Math.cos(tilt) + z * Math.sin(tilt), z * Math.cos(tilt) - y * Math.sin(tilt)));
    const lean = rad(pose.lean);
    const twist = rad(pose.twist ?? 0);
    const turn = (x: number, y: number): [number, number] => [x * Math.cos(twist) - y * Math.sin(twist), x * Math.sin(twist) + y * Math.cos(twist)];
    const neckLocal: V = [Math.sin(lean) * torso, 0, Math.cos(lean) * torso];
    const arm = (side: number, shoulder: number, elbow: number, ab = 0, ab2 = ab) => {
      const start: V = [neckLocal[0], 0, neckLocal[2]];
      const [ex, ez] = swing(shoulder, upper);
      const [hx, hz] = swing(shoulder + elbow, lower);
      const elbowP = spread([ex, 0, ez], side, ab);
      const handP = plus(elbowP, spread([hx, 0, hz], side, ab2));
      const at = (v: V): Vec3 => {
        const [x, y] = turn(v[0], v[1]);
        return upperBody(start[0] + x, start[1] + y, start[2] + v[2]);
      };
      return { shoulder: upperBody(...start), elbow: at(elbowP), hand: at(handP) };
    };
    const armL = arm(1, ...pose.armL);
    const armR = arm(-1, ...pose.armR);
    const lower3 = (p: readonly [number, number, number]): Vec3 => add(hip, to(...p));
    return {
      head: this.headPosition(pose, neckLocal, headR, upperBody),
      neck: upperBody(...neckLocal),
      hip,
      shoulderL: armL.shoulder, shoulderR: armR.shoulder,
      hipL: lower3([0, hipW, 0]), hipR: lower3([0, -hipW, 0]),
      elbowL: armL.elbow, handL: armL.hand, elbowR: armR.elbow, handR: armR.hand,
      kneeL: lower3(legL.knee), footL: lower3(legL.foot), toeL: lower3(legL.toe),
      kneeR: lower3(legR.knee), footR: lower3(legR.foot), toeR: lower3(legR.toe),
    };
  }

  primitives(camera?: Camera): Primitive[] {
    const j = this.joints();
    const color = this.options.color ?? "#ffffff";
    const width = this.options.width ?? 6;
    const keepColor = this.options.color !== undefined;
    const line = (...points: Vec3[]): Primitive => ({
      kind: "path", points, color, width, autoHide: false, keepColor,
    });
    const r = 0.07 * this.height;
    let head: Primitive;
    if (this.options.head === "ring") {
      // A hollow circle that faces the camera, drawn with the same line as the limbs.
      let [a, b]: [Vec3, Vec3] = [[Math.cos(rad(this.facing)), Math.sin(rad(this.facing)), 0], [0, 0, 1]];
      if (camera) {
        a = norm(cross([0, 0, 1], camera.toViewer));
        b = norm(cross(camera.toViewer, a));
      }
      head = {
        kind: "path", color, width, autoHide: false, keepColor,
        points: Array.from({ length: 33 }, (_, i): Vec3 => {
          const t = (i / 32) * 2 * Math.PI;
          return add(j.head, add(mul(a, Math.cos(t) * r), mul(b, Math.sin(t) * r)));
        }),
      };
    } else {
      // A solid white ball, lit like a real sphere.
      head = { kind: "mesh", geometry: { kind: "sphere", radius: r }, at: j.head, color, opacity: 1, shading: "lit", keepColor };
    }
    if (this.body === "flat") {
      return [
        head,
        line(j.neck, j.hip),
        line(j.neck, j.elbowL, j.handL),
        line(j.neck, j.elbowR, j.handR),
        line(j.hip, j.kneeL, j.footL, j.toeL),
        line(j.hip, j.kneeR, j.footR, j.toeR),
      ];
    }
    return [
      head,
      line(j.neck, j.hip),
      line(j.neck, j.elbowL, j.handL),
      line(j.neck, j.elbowR, j.handR),
      line(j.hip, j.kneeL, j.footL, j.toeL),
      line(j.hip, j.kneeR, j.footR, j.toeR),
    ];
  }
}

export const human = (options?: HumanOptions): Human => new Human(options);

export interface ActOptions {
  /**
   * `"smooth"` (default) eases to a stop at every key pose. `"spline"` flows through the keys without
   * stopping, which suits fast moves such as a kick or a throw.
   */
  curve?: "smooth" | "spline";
  /** Seconds that the arms and head trail behind the body (follow-through). Try 0.06 to 0.12 for loose, cartoon-like motion. Default 0. */
  follow?: number;
}

/**
 * Moves through poses. `keys` are spread over the animation by their `at` (0..1); the last pose is kept afterwards.
 * If the first key is after 0, the figure starts from the pose it already has, so moves chain without a jump.
 */
export function act(man: Human, keys: { at: number; pose: Pose }[], duration: number, { curve = "smooth", follow = 0 }: ActOptions = {}): Animation {
  if (!keys.length) throw new Error("act needs at least one key pose");
  const sorted = [...keys].sort((a, b) => a.at - b.at);
  const sample = (list: { at: number; pose: Pose }[], p: number): Pose => {
    if (p >= list[list.length - 1]!.at) return list[list.length - 1]!.pose;
    if (p <= list[0]!.at) return list[0]!.pose;
    const next = list.findIndex((k) => k.at > p);
    const [a, b] = [list[next - 1]!, list[next]!];
    const u = (p - a.at) / (b.at - a.at);
    if (curve === "smooth") return blendPoses(a.pose, b.pose, smooth(u));
    // Hermite spline with finite-difference velocities (zero at the two ends).
    const vec = list.map((k) => flatten(k.pose));
    const slope = (i: number): number[] =>
      i === 0 || i === list.length - 1
        ? vec[i]!.map(() => 0)
        : vec[i]!.map((_, c) => (vec[i + 1]![c]! - vec[i - 1]![c]!) / (list[i + 1]!.at - list[i - 1]!.at));
    const [m0, m1, h] = [slope(next - 1), slope(next), b.at - a.at];
    const [u2, u3] = [u * u, u * u * u];
    return unflatten(vec[next - 1]!.map((p0, c) => {
      const p1 = vec[next]![c]!;
      return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * h * m0[c]! + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * h * m1[c]!;
    }));
  };
  return {
    duration,
    apply: (p) => {
      const list = sorted[0]!.at > 0 ? [{ at: 0, pose: man.pose }, ...sorted] : sorted;
      const now = sample(list, p);
      if (follow <= 0) return void (man.pose = now);
      // Follow-through: arms and head trail the body a little, like loose parts catching up with it.
      const late = sample(list, p - follow / duration);
      man.pose = { ...now, armL: late.armL, armR: late.armR, nod: late.nod, headTilt: late.headTilt };
    },
  };
}

export interface WalkOptions {
  /** Stride and swing size: 1 walks, around 1.7 or more runs (bent elbows, high knees). Default 1. */
  swing?: number;
  /** End in the rest pose (default). With `false` the figure stays mid-stride, ready for a kick or jump that follows. */
  settle?: boolean;
}

/**
 * Walks `dx` along x (use `swing` above 1 to run) with swinging arms and legs.
 * The figure moves along x whatever its facing.
 */
export function walkBy(man: Human, dx: number, duration: number, { swing: amount = 1, settle = true }: WalkOptions = {}): Animation {
  const steps = Math.max(1, Math.round(Math.abs(dx) / (0.45 * man.height * amount)));
  const run = Math.min(1, Math.max(0, (amount - 1) / 0.8)); // 0 = walk, 1 = run
  return {
    duration,
    apply: (p) => {
      man.state.offset = add(man.state.offset, [dx * p, 0, 0]);
      if (settle && p >= 1) return void (man.pose = { ...REST });
      const fade = (x: number) => Math.sin((Math.PI / 2) * Math.min(1, Math.max(0, x)));
      const envelope = settle ? fade(p * 6) * fade((1 - p) * 6) : fade(p * 6);
      const phase = 2 * Math.PI * steps * p;
      const s = Math.sign(dx) * (man.facing === 180 ? -1 : 1) || 1;
      const reach = (28 + 14 * run) * amount ** 0.5;
      const knee = (a: number) => envelope * (14 + 70 * run) * Math.max(0, Math.cos(a + 0.4)); // swing leg folds up
      const elbow = 25 + 60 * run;
      man.pose = {
        lean: (3 + 7 * run) * s * envelope,
        armL: [-envelope * reach * Math.sin(phase), elbow * envelope],
        armR: [envelope * reach * Math.sin(phase), elbow * envelope],
        legL: [envelope * reach * Math.sin(phase), knee(phase)],
        legR: [-envelope * reach * Math.sin(phase), knee(phase + Math.PI)],
      };
    },
  };
}

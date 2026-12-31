import { Vector3 } from "three";
import { SceneObject, type Primitive } from "../core/object.js";
import type { Vec3 } from "../core/vec3.js";
import { clamp01, lerpNumber } from "../core/ease.js";

/** Offsets in the fighter's own frame: [forward, right, up]. */
export type Local = [number, number, number];

export interface FighterPose {
  /** Pelvis height above the root. */
  hip: number;
  /** Forward lean of the torso (degrees). */
  lean: number;
  /** Torso turn around the vertical axis (degrees, positive = right shoulder back). */
  twist: number;
  /** Torso tilt towards the fighter's right (degrees). */
  side: number;
  /** Extra forward bend of the upper back (degrees). */
  curl: number;
  /** Head forward (positive) or thrown back (degrees). */
  nod: number;
  /** Hand targets relative to the chest. */
  lh: Local; rh: Local;
  /** Foot targets relative to the root (on the ground at up = 0). */
  lf: Local; rf: Local;
  /** Whole-body pitch around the pelvis (degrees, positive = forward somersault). */
  flip: number;
}

const P = (hip: number, lean: number, twist: number, lh: Local, rh: Local, lf: Local, rf: Local, more: Partial<FighterPose> = {}): FighterPose =>
  ({ hip, lean, twist, side: 0, curl: 0, nod: 0, flip: 0, lh, rh, lf, rf, ...more });

/** Reusable combat poses: stances, wind-ups, strikes and reactions. */
export const FIGHT_POSES = {
  stand: P(0.93, 4, 0, [0.04, -0.24, -0.56], [0.04, 0.24, -0.56], [0.02, -0.18, 0], [-0.02, 0.18, 0]),
  guard: P(0.8, 14, 25, [0.4, -0.06, 0.06], [0.22, 0.14, -0.02], [0.34, -0.2, 0], [-0.36, 0.24, 0], { nod: 6 }),
  low: P(0.52, 32, 35, [0.5, -0.35, -0.25], [-0.4, 0.42, 0.12], [0.6, -0.32, 0], [-0.62, 0.4, 0]),
  windup: P(0.7, 2, 62, [0.56, -0.1, 0.08], [-0.42, 0.28, 0.06], [0.42, -0.25, 0], [-0.44, 0.3, 0]),
  punch: P(0.68, 30, -45, [-0.2, -0.26, -0.08], [0.72, -0.02, 0.04], [0.62, -0.22, 0], [-0.64, 0.24, 0], { nod: 4 }),
  punchL: P(0.68, 30, 45, [0.72, 0.02, 0.06], [-0.18, 0.28, -0.08], [0.58, -0.22, 0], [-0.55, 0.24, 0]),
  uppercut: P(1.0, -10, -35, [-0.12, -0.38, -0.28], [0.34, 0, 0.66], [0.22, -0.2, 0], [-0.28, 0.24, 0.18], { curl: -10, nod: -15 }),
  kick: P(0.9, -34, -25, [0.2, -0.5, -0.05], [-0.4, 0.42, -0.15], [-0.04, -0.1, 0], [0.88, 0.04, 1.2]),
  sweep: P(0.4, 30, 45, [0.3, -0.45, -0.5], [-0.2, 0.5, -0.2], [-0.1, -0.2, 0], [0.86, 0.35, 0.08]),
  block: P(0.68, 10, 0, [0.36, 0.1, 0.14], [0.4, -0.08, 0.04], [0.32, -0.3, 0], [-0.44, 0.3, 0], { nod: 10 }),
  hit: P(0.84, -34, 15, [-0.15, -0.55, 0.05], [-0.25, 0.5, 0.22], [0.38, -0.2, 0.14], [-0.24, 0.24, 0], { nod: -35, curl: -15 }),
  leap: P(0.95, 18, 20, [0.28, -0.5, 0.26], [-0.32, 0.48, 0.4], [0.34, -0.2, 0.52], [-0.4, 0.24, 0.28]),
  dive: P(0.95, 42, -25, [-0.38, -0.4, 0.08], [0.68, 0.08, -0.32], [-0.52, -0.2, 0.6], [-0.18, 0.24, 0.34]),
  tuck: P(0.9, 46, 0, [0.28, -0.22, -0.3], [0.28, 0.22, -0.3], [0.3, -0.14, 0.55], [0.3, 0.14, 0.55], { curl: 25, nod: 20 }),
  charge: P(0.6, 8, 0, [0.06, -0.55, -0.32], [0.06, 0.55, -0.32], [0.05, -0.46, 0], [-0.05, 0.46, 0], { curl: 8, nod: 12 }),
  land: P(0.44, 40, 0, [0.42, -0.48, -0.42], [-0.28, 0.5, -0.08], [0.36, -0.36, 0], [-0.44, 0.36, 0], { nod: -20 }),
  down: P(0.38, -55, 10, [-0.42, -0.5, -0.18], [-0.38, 0.5, -0.28], [0.62, -0.24, 0.04], [0.4, 0.28, 0], { nod: 25 }),
  leapWind: P(0.95, -6, 55, [0.5, -0.2, 0.14], [-0.44, 0.42, 0.22], [0.3, -0.2, 0.5], [-0.42, 0.22, 0.36], { nod: 8 }),
  airPunch: P(0.95, 34, -42, [-0.42, -0.36, 0], [0.72, 0, 0.06], [-0.55, -0.2, 0.36], [0.2, 0.2, 0.56], { nod: 4 }),
  airKick: P(0.92, -32, -18, [-0.1, -0.52, 0.12], [-0.42, 0.42, 0.06], [0.12, -0.14, 0.42], [0.9, 0.04, 0.7], { nod: 22 }),
  recoil: P(0.86, -16, 0, [0.15, -0.6, 0.2], [0.15, 0.6, 0.25], [0.42, -0.22, 0.3], [0.14, 0.22, 0.12], { curl: -8 }),
  skid: P(0.52, 8, 30, [0.36, -0.48, -0.68], [-0.42, 0.5, 0.14], [0.62, -0.24, 0], [-0.46, 0.36, 0], { nod: 5 }),
  hookWind: P(0.7, -4, 72, [0.5, -0.14, 0.06], [-0.3, 0.66, 0.16], [0.4, -0.3, 0], [-0.46, 0.34, 0], { side: 8 }),
  hook: P(0.62, 24, -52, [-0.3, -0.36, -0.06], [0.5, -0.42, 0.14], [0.66, -0.26, 0], [-0.6, 0.3, 0], { side: -10 }),
  hookThrough: P(0.58, 32, -78, [-0.36, -0.2, -0.1], [0.06, -0.66, -0.1], [0.66, -0.26, 0], [-0.55, 0.32, 0], { side: -14 }),
  duck: P(0.42, 44, 20, [0.34, -0.14, 0.14], [0.2, 0.18, 0.06], [0.5, -0.34, 0], [-0.5, 0.36, 0], { curl: 24, nod: -10 }),
  bodyWind: P(0.52, 34, 50, [0.44, -0.1, 0], [-0.48, 0.3, -0.24], [0.56, -0.24, 0], [-0.5, 0.3, 0]),
  bodyShot: P(0.56, 36, -44, [-0.36, -0.36, 0.04], [0.7, 0, -0.22], [0.66, -0.24, 0], [-0.62, 0.28, 0], { nod: 2 }),
  gutHit: P(0.76, 30, 8, [0.42, -0.2, -0.42], [0.36, 0.22, -0.46], [0.22, -0.22, 0], [-0.34, 0.24, 0.06], { curl: 22, nod: 14 }),
  upperWind: P(0.44, 32, 38, [0.38, -0.14, 0.08], [0.02, 0.3, -0.62], [0.42, -0.3, 0], [-0.44, 0.32, 0]),
  /** A rising punch at the moment it connects, before the arm carries on upwards. */
  upper: P(0.82, 4, -28, [-0.1, -0.36, -0.25], [0.42, 0, 0.35], [0.3, -0.2, 0], [-0.35, 0.24, 0.02], { nod: -8 }),
  chinHit: P(1.0, -38, -10, [-0.2, -0.6, 0.18], [-0.26, 0.6, 0.26], [0.36, -0.2, 0.26], [0.1, 0.2, 0.1], { curl: -24, nod: -48 }),
  flail: P(0.92, -26, 20, [0.25, -0.55, 0.38], [-0.38, 0.52, 0.42], [0.55, -0.24, 0.42], [0.06, 0.26, 0.12], { curl: -12, nod: -20 }),
  roar: P(0.62, -8, 0, [-0.1, -0.58, -0.28], [-0.1, 0.58, -0.28], [0.12, -0.5, 0], [-0.12, 0.5, 0], { curl: -14, nod: -22 }),
  stomp: P(0.46, 36, -10, [0.1, -0.6, -0.2], [0.58, 0.2, -0.66], [0.44, -0.42, 0], [-0.5, 0.42, 0], { nod: -16 }),
  dashWind: P(0.52, 48, 34, [0.46, -0.18, -0.06], [-0.52, 0.28, -0.08], [0.5, -0.2, 0], [-0.66, 0.22, 0.02], { nod: -22 }),
  dash: P(0.74, 56, 10, [-0.48, -0.3, 0.1], [-0.52, 0.3, 0.06], [0.46, -0.14, 0.14], [-0.62, 0.14, 0.34], { nod: -30 }),
  heavyWind: P(0.66, -6, 68, [0.5, -0.16, 0.06], [-0.5, 0.34, 0.24], [0.36, -0.28, 0], [-0.5, 0.32, 0]),
  heavyPunch: P(0.58, 40, -56, [-0.46, -0.4, 0.06], [0.72, -0.04, 0.04], [0.76, -0.26, 0], [-0.74, 0.3, 0]),
  crossBlock: P(0.62, 6, 0, [0.4, 0.12, 0.2], [0.44, -0.12, 0.08], [0.3, -0.36, 0], [-0.52, 0.36, 0], { nod: 16 }),
  spinKick: P(0.92, -24, 10, [0.1, -0.55, 0.1], [-0.2, 0.55, -0.1], [-0.05, -0.12, 0.1], [0.5, 0.7, 1.05]),
} satisfies Record<string, FighterPose>;

export type FightPoseName = keyof typeof FIGHT_POSES;
export type Limb = "lh" | "rh" | "lf" | "rf";

/**
 * How a key is approached. `snap`: late and fast (a strike). `strike`: draws back a little first, then whips in.
 * `out`: fast then settling. `in`: gathering speed. `linear`: constant (flight).
 */
export type KeyEase = "smooth" | "snap" | "strike" | "linear" | "out" | "in";

export interface FighterKey {
  t: number;
  pose: FightPoseName;
  /** Root position; up > 0 means airborne. */
  at: Vec3;
  /** Facing direction around z (degrees; 0 = +x). Turns are not wrapped, so 360 is a full spin. */
  yaw: number;
  /** Extra somersault (degrees), accumulated like yaw. */
  flip?: number;
  ease?: KeyEase;
  /** World points that a hand or foot must touch at this key (a contact with the opponent). */
  reach?: Partial<Record<Limb, Vec3>>;
  /** Extra height at the middle of the way to this key (a jump or hop). */
  arc?: number;
}

export type JointName =
  | "pelvis" | "waist" | "chest" | "neck" | "head" | "lShoulder" | "rShoulder" | "lElbow" | "rElbow" | "lHand" | "rHand"
  | "lHip" | "rHip" | "lKnee" | "rKnee" | "lFoot" | "rFoot" | "lToe" | "rToe";
export type FighterJoints = Record<JointName, Vec3>;

export const BONE = { lowerBack: 0.28, upperBack: 0.28, neck: 0.22, upperArm: 0.37, foreArm: 0.37, thigh: 0.49, shin: 0.49 } as const;

const EASE: Record<KeyEase, (u: number) => number> = {
  smooth: (u) => u * u * (3 - 2 * u),
  snap: (u) => u * u * u,
  strike: (u) => u * u * (2.4 * u - 1.4),
  linear: (u) => u,
  out: (u) => 1 - (1 - u) ** 3,
  in: (u) => u * u,
};
const mix3 = <T extends Vec3>(a: T, b: T, u: number): T => [lerpNumber(a[0], b[0], u), lerpNumber(a[1], b[1], u), lerpNumber(a[2], b[2], u)] as unknown as T;
const UP = new Vector3(0, 0, 1);
/** Height of a foot joint resting on the floor (world z = 0 is the floor surface). */
const GROUND = 0.055;

/** Two-bone inverse kinematics: bone lengths never change, out-of-reach targets are clamped. */
export function twoBone(root: Vector3, target: Vector3, l1: number, l2: number, pole: Vector3): { mid: Vector3; end: Vector3 } {
  const dir = target.clone().sub(root);
  const d = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, dir.length()));
  if (dir.lengthSq() < 1e-10) dir.set(0, 0, -1);
  dir.normalize();
  const side = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (side.lengthSq() < 1e-8) side.set(0, 1, 0).addScaledVector(dir, -dir.y);
  side.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const mid = root.clone().addScaledVector(dir, x).addScaledVector(side, Math.sqrt(Math.max(0, l1 * l1 - x * x)));
  return { mid, end: root.clone().addScaledVector(dir, d) };
}

const heading = (yaw: number) => {
  const y = (yaw * Math.PI) / 180;
  return { f: new Vector3(Math.cos(y), Math.sin(y), 0), r: new Vector3(Math.sin(y), -Math.cos(y), 0) };
};
const offset = (origin: Vector3, l: Local, f: Vector3, r: Vector3) => origin.clone().addScaledVector(f, l[0]).addScaledVector(r, l[1]).addScaledVector(UP, l[2]);

/** A smooth bend through a joint, instead of a sharp elbow or knee. */
function bend(a: Vec3, b: Vec3, c: Vec3): Vec3[] {
  const p = mix3(a, b, 0.76), q = mix3(b, c, 0.24);
  const curve = [0.25, 0.5, 0.75].map((s) => mix3(mix3(p, b, s), mix3(b, q, s), s));
  return [a, p, ...curve, q, c];
}
const taper = (from: number, joint: number, to: number) => [from, (from + joint) / 2, joint, joint, joint, (joint + to) / 2, to];

export interface FighterOptions {
  /** Thickness multiplier. */
  build?: number;
}

/**
 * A keyframed 3D stick fighter. Poses blend with separate timing for hips, hands and head, strikes overshoot
 * and settle, planted feet step instead of sliding, and `reach` puts a fist exactly on its target.
 */
export class Fighter extends SceneObject {
  private time = 0;
  constructor(readonly keys: readonly FighterKey[], readonly color: string, readonly options: FighterOptions = {}) {
    super();
    if (!keys.length) throw new RangeError("Fighter needs at least one key");
    for (let i = 1; i < keys.length; i++) if (!(keys[i]!.t > keys[i - 1]!.t)) throw new RangeError(`Fighter keys must be in increasing time (key ${i})`);
  }

  /** Sets the moment to draw (seconds). */
  setTime(t: number): void { this.time = t; }

  private segment(t: number) {
    const k = this.keys;
    let i = 0;
    while (i < k.length - 1 && k[i + 1]!.t <= t) i++;
    const a = k[i]!, b = k[Math.min(i + 1, k.length - 1)]!;
    const raw = a === b ? 0 : clamp01((t - a.t) / (b.t - a.t));
    return { i, a, b, raw, u: EASE[b.ease ?? "smooth"](raw) };
  }

  private blend(t: number): FighterPose {
    const { a, b, u } = this.segment(t);
    const p = FIGHT_POSES[a.pose], q = FIGHT_POSES[b.pose];
    return {
      hip: lerpNumber(p.hip, q.hip, u), lean: lerpNumber(p.lean, q.lean, u), twist: lerpNumber(p.twist, q.twist, u), side: lerpNumber(p.side, q.side, u),
      curl: lerpNumber(p.curl, q.curl, u), nod: lerpNumber(p.nod, q.nod, u), flip: lerpNumber(p.flip, q.flip, u),
      lh: mix3(p.lh, q.lh, u), rh: mix3(p.rh, q.rh, u), lf: mix3(p.lf, q.lf, u), rf: mix3(p.rf, q.rf, u),
    };
  }

  /** Blended pose, root, yaw and flip at time `t`. */
  sample(t: number): { pose: FighterPose; at: Vec3; yaw: number; flip: number } {
    const { i, a, b, raw, u } = this.segment(t);
    const pose = this.blend(t);
    // Hips and spine lead the hands a little, the head trails behind: the body moves as a chain, not all at once.
    const core = this.blend(t + 0.028), late = this.blend(t - 0.04);
    Object.assign(pose, { hip: core.hip, lean: core.lean, twist: core.twist, side: core.side, curl: core.curl, nod: late.nod });
    // Follow-through: after a fast arrival, carry on past the pose and settle back.
    const since = t - a.t, settle = 0.17;
    if (i > 0 && (a.ease === "snap" || a.ease === "strike") && since < settle) {
      const before = FIGHT_POSES[this.keys[i - 1]!.pose], reached = FIGHT_POSES[a.pose];
      const k = Math.sin((Math.PI * since) / settle) * (1 - since / settle) * 0.3;
      pose.lean += (reached.lean - before.lean) * k;
      pose.twist += (reached.twist - before.twist) * k;
      for (const limb of ["lh", "rh"] as const) if (!a.reach?.[limb]) pose[limb] = mix3(pose[limb], mix3(before[limb], reached[limb], 1 + k), since < settle / 2 ? k * 2 : k);
    }
    const at = mix3(a.at, b.at, u);
    const lift = (b.arc ?? 0) * Math.sin(Math.PI * raw);
    return { pose, at: [at[0], at[1], at[2] + lift], yaw: lerpNumber(a.yaw, b.yaw, u), flip: lerpNumber(a.flip ?? 0, b.flip ?? 0, u) };
  }

  /** Where a limb is at a key, in the world, and whether it rests on the floor there. */
  private keyLimb(key: FighterKey, limb: "lf" | "rf"): { p: Vec3; planted: boolean } {
    const target = key.reach?.[limb];
    if (target) return { p: target, planted: false };
    const l = FIGHT_POSES[key.pose][limb];
    const { f, r } = heading(key.yaw);
    const p = offset(new Vector3(key.at[0], key.at[1], key.at[2] + GROUND), l, f, r);
    return { p: [p.x, p.y, p.z], planted: key.at[2] < 0.03 && l[2] < 0.03 && (key.flip ?? 0) % 360 === 0 };
  }

  /** World positions of every joint at time `t`. */
  joints(t: number): FighterJoints {
    const { pose, at, yaw, flip } = this.sample(t);
    const { a, b, u } = this.segment(t);
    const { f, r } = heading(yaw);
    const root = new Vector3(at[0], at[1], at[2] + GROUND);

    const foot = (limb: "lf" | "rf"): { p: Vector3; planted: boolean } => {
      const from = this.keyLimb(a, limb), to = this.keyLimb(b, limb);
      if (from.planted && to.planted) {
        // Stay planted, or take one quick step with a little lift.
        const w = EASE.smooth(clamp01((u - 0.06) / 0.88));
        const p = new Vector3(...mix3(from.p, to.p, w));
        const distance = Math.hypot(to.p[0] - from.p[0], to.p[1] - from.p[1]);
        p.z += Math.min(0.2, distance * 0.22) * Math.sin(Math.PI * w);
        return { p, planted: true };
      }
      if (a.reach?.[limb] || b.reach?.[limb]) return { p: new Vector3(...mix3(from.p, to.p, u)), planted: false };
      return { p: offset(root, pose[limb], f, r), planted: false };
    };
    const lf = foot("lf"), rf = foot("rf");

    const pelvis = root.clone().addScaledVector(UP, pose.hip);
    // Sink the hips when a planted foot would otherwise be out of reach.
    for (const [leg, side] of [[lf, -1], [rf, 1]] as const) {
      if (!leg.planted) continue;
      const hipPoint = pelvis.clone().addScaledVector(r, side * 0.065);
      const flat = Math.hypot(hipPoint.x - leg.p.x, hipPoint.y - leg.p.y), length = BONE.thigh + BONE.shin - 0.015;
      const highest = leg.p.z + Math.sqrt(Math.max(0, length * length - flat * flat));
      pelvis.z = Math.max(pelvis.z - 0.3, Math.min(pelvis.z, highest));
    }

    const tw = (-pose.twist * Math.PI) / 180;
    const cf = f.clone().applyAxisAngle(UP, tw), cr = r.clone().applyAxisAngle(UP, tw);
    const spineAt = (lean: number, side: number) => {
      const l = (lean * Math.PI) / 180, s = (side * Math.PI) / 180;
      return UP.clone().multiplyScalar(Math.cos(l)).addScaledVector(f, Math.sin(l)).multiplyScalar(Math.cos(s)).addScaledVector(r, Math.sin(s)).normalize();
    };
    const lower = spineAt(pose.lean - pose.curl / 2, pose.side / 2), upper = spineAt(pose.lean + pose.curl / 2, pose.side);
    const waist = pelvis.clone().addScaledVector(lower, BONE.lowerBack);
    const chest = waist.clone().addScaledVector(upper, BONE.upperBack);
    const neck = chest.clone().addScaledVector(upper, 0.035);
    const head = neck.clone().addScaledVector(spineAt(pose.lean + pose.curl / 2 + pose.nod, pose.side), BONE.neck);
    const shoulder = (side: number) => chest.clone().addScaledVector(upper, -0.035).addScaledVector(cr, side * 0.085);
    const lShoulder = shoulder(-1), rShoulder = shoulder(1);
    const hipR = r.clone().applyAxisAngle(UP, tw * 0.3);
    const lHip = pelvis.clone().addScaledVector(hipR, -0.065), rHip = pelvis.clone().addScaledVector(hipR, 0.065);

    const hand = (limb: "lh" | "rh"): Vector3 => {
      const local = offset(chest, pose[limb], cf, cr);
      const from = a.reach?.[limb], to = b.reach?.[limb];
      if (!from && !to) return local;
      const p = from ? new Vector3(...from) : offset(chest, FIGHT_POSES[a.pose][limb], cf, cr);
      const q = to ? new Vector3(...to) : offset(chest, FIGHT_POSES[b.pose][limb], cf, cr);
      return p.lerp(q, clamp01(u));
    };
    const arm = (s: Vector3, limb: "lh" | "rh", side: number) =>
      twoBone(s, hand(limb), BONE.upperArm, BONE.foreArm, cr.clone().multiplyScalar(side).addScaledVector(cf, -0.55).addScaledVector(UP, -0.65));
    const leg = (h: Vector3, p: Vector3, side: number) => twoBone(h, p, BONE.thigh, BONE.shin, f.clone().addScaledVector(r, side * 0.32));
    const la = arm(lShoulder, "lh", -1), ra = arm(rShoulder, "rh", 1);
    const ll = leg(lHip, lf.p, -1), rl = leg(rHip, rf.p, 1);
    const toe = (end: Vector3, knee: Vector3, planted: boolean, side: number) => {
      const ahead = f.clone().addScaledVector(r, side * 0.25).normalize();
      if (!planted && end.z > 0.12) {
        const shin = end.clone().sub(knee).normalize();
        ahead.addScaledVector(shin, -ahead.dot(shin)).normalize().addScaledVector(shin, 0.45).normalize();
      }
      return end.clone().addScaledVector(ahead, 0.13);
    };

    const all: Record<JointName, Vector3> = {
      pelvis, waist, chest, neck, head, lShoulder, rShoulder, lElbow: la.mid, rElbow: ra.mid, lHand: la.end, rHand: ra.end,
      lHip, rHip, lKnee: ll.mid, rKnee: rl.mid, lFoot: ll.end, rFoot: rl.end,
      lToe: toe(ll.end, ll.mid, lf.planted, -1), rToe: toe(rl.end, rl.mid, rf.planted, 1),
    };
    const total = ((pose.flip + flip) * Math.PI) / 180;
    const pivot = pelvis.clone(); // pelvis is in the list below, so keep the centre separate
    if (total) for (const v of Object.values(all)) v.sub(pivot).applyAxisAngle(r, -total).add(pivot);
    // Never sink through the floor.
    const floor = Math.min(...Object.values(all).map((v) => v.z)) - GROUND;
    if (floor < 0) for (const v of Object.values(all)) v.z -= floor;
    return Object.fromEntries(Object.entries(all).map(([n, v]) => [n, [v.x, v.y, v.z] as Vec3])) as FighterJoints;
  }

  primitives(): Primitive[] {
    const j = this.joints(this.time);
    const w = this.options.build ?? 1;
    const out: Primitive[] = [];
    const tube = (points: Vec3[], radii: number[]) =>
      out.push({ kind: "tube", points, radii: radii.map((r) => r * w), color: this.color, opacity: this.state.opacity });
    const along = (from: Vec3, to: Vec3, before: number, after: number): Vec3[] => {
      const d = new Vector3(...to).sub(new Vector3(...from)).normalize();
      return [[to[0] - d.x * before, to[1] - d.y * before, to[2] - d.z * before], [to[0] + d.x * after, to[1] + d.y * after, to[2] + d.z * after]];
    };
    tube(bend(j.pelvis, j.waist, j.chest).concat([j.neck]), [...taper(0.082, 0.072, 0.088), 0.056]);
    for (const s of ["l", "r"] as const) {
      tube(bend(j[`${s}Shoulder`], j[`${s}Elbow`], j[`${s}Hand`]), taper(0.064, 0.05, 0.046));
      tube(along(j[`${s}Elbow`], j[`${s}Hand`], 0.03, 0.035), [0.072, 0.076]);
      tube(bend(j[`${s}Hip`], j[`${s}Knee`], j[`${s}Foot`]), taper(0.082, 0.062, 0.05));
      tube([j[`${s}Foot`], j[`${s}Toe`]], [0.062, 0.05]);
    }
    tube(along(j.neck, j.head, 0.014, 0.014), [0.182, 0.182]);
    return out;
  }
}

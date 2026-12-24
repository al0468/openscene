import { test } from "node:test";
import assert from "node:assert/strict";
import { Fighter, FIGHT_POSES, BONE, burst, shotAt } from "../src/index.js";

const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

test("fighter limbs keep their length and stay above the floor in every pose", () => {
  const names = Object.keys(FIGHT_POSES) as (keyof typeof FIGHT_POSES)[];
  const fighter = new Fighter(names.map((pose, i) => ({ t: i, pose, at: [0, 0, 0], yaw: i * 40 })), "#fff");
  for (let t = 0; t < names.length; t += 0.1) {
    const j = fighter.joints(t);
    for (const s of ["l", "r"] as const) {
      assert.ok(Math.abs(dist(j[`${s}Shoulder`], j[`${s}Elbow`]) - BONE.upperArm) < 1e-6);
      assert.ok(Math.abs(dist(j[`${s}Knee`], j[`${s}Foot`]) - BONE.shin) < 1e-6);
    }
    for (const p of Object.values(j)) assert.ok(p[2] >= 0.054);
  }
  assert.ok(fighter.primitives().every((p) => p.kind === "tube"));
});

test("fighter rejects unordered keys; effects and shots depend only on time", () => {
  assert.throws(() => new Fighter([{ t: 1, pose: "guard", at: [0, 0, 0], yaw: 0 }, { t: 1, pose: "punch", at: [0, 0, 0], yaw: 0 }], "#fff"));
  assert.deepEqual(burst(1.1, 1, [0, 0, 1]), burst(1.1, 1, [0, 0, 1]));
  assert.equal(burst(0.5, 1, [0, 0, 1]).length, 0);
  const shots = [{ start: 0, from: { azimuth: 0, elevation: 0, scale: 100, target: [0, 0, 0] as [number, number, number] } }, { start: 1, from: { azimuth: 90, elevation: 0, scale: 100, target: [0, 0, 0] as [number, number, number] } }];
  assert.equal(shotAt(shots, 2, 0.999).azimuth, 0);
  assert.equal(shotAt(shots, 2, 1).azimuth, 90);
});

test("a somersault rotates around the pelvis without moving it", () => {
  const still = new Fighter([{ t: 0, pose: "tuck", at: [2, 1, 3], yaw: 0 }], "#fff").joints(0);
  const turned = new Fighter([{ t: 0, pose: "tuck", at: [2, 1, 3], yaw: 0, flip: 137 }], "#fff").joints(0);
  assert.ok(dist(still.pelvis, turned.pelvis) < 1e-9);
  assert.ok(Math.abs(dist(turned.pelvis, turned.waist) - BONE.lowerBack) < 1e-9);
});

test("planted feet do not slide while the body moves", () => {
  const fighter = new Fighter([{ t: 0, pose: "guard", at: [0, 0, 0], yaw: 0 }, { t: 1, pose: "block", at: [0.06, 0, 0], yaw: 0 }], "#fff");
  const still = new Fighter([{ t: 0, pose: "stand", at: [0, 0, 0], yaw: 0 }, { t: 1, pose: "stand", at: [0, 0, 0], yaw: 0 }], "#fff");
  assert.ok(dist(still.joints(0.2).lFoot, still.joints(0.8).lFoot) < 1e-9);
  assert.ok(Math.abs(fighter.joints(0.02).lFoot[2] - fighter.joints(0).lFoot[2]) < 0.02);
});

test("reach puts the fist on its target at the key, when it is within arm length", () => {
  const target: [number, number, number] = [0.85, -0.05, 1.3];
  const fighter = new Fighter([{ t: 0, pose: "windup", at: [0, 0, 0], yaw: 0 }, { t: 0.2, pose: "punch", at: [0, 0, 0], yaw: 0, ease: "snap", reach: { rh: target } }], "#fff");
  assert.ok(dist(fighter.joints(0.2).rHand, target) < 0.02);
});

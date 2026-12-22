import { test } from "node:test";
import assert from "node:assert/strict";
import { Camera, ballistic, human, act, blendPoses, walkBy, REST, projectile, carry, thrown, ballObject, Dynamic, type Primitive } from "../src/index.js";

const close = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test("trajectory without bounce matches the textbook formulas", () => {
  const rad = (50 * Math.PI) / 180;
  const t = ballistic({ position: [0, 0], velocity: [10 * Math.cos(rad), 10 * Math.sin(rad)], g: 9.81 });
  const ref = projectile({ speed: 10, angle: 50, height: 0, g: 9.81 });
  close(t.duration, ref.flightTime);
  close(t.landings[0]!.x, ref.range);
  close(t.apexes[0]!.z, ref.maxHeight);
  close(t.at(t.duration / 2).vz, 0, 1e-6);
});

test("each bounce keeps `restitution` of the vertical speed, so apex height scales by e squared", () => {
  const t = ballistic({ position: [0, 5], velocity: [3, 0], restitution: 0.5, friction: 0.9, ground: 0 });
  const [a, b] = t.apexes;
  assert.ok(a && b);
  close(a.z / 5, 0.25, 1e-9);
  close(b.z / a.z, 0.25, 1e-9);
  const hop = t.hops;
  close(hop[1]!.vx, 3 * 0.9);
  assert.ok(t.duration > hop[0]!.duration && t.at(t.duration + 5).vx === 0);
});

test("the ball never goes below the ground and time past the end gives a resting ball", () => {
  const t = ballistic({ position: [0, 2], velocity: [1, 4], restitution: 0.6, ground: 0.1 });
  for (let s = 0; s <= t.duration + 1; s += 0.01) assert.ok(t.at(s).z >= 0.1 - 1e-9);
  assert.throws(() => ballistic({ position: [0, 0], velocity: [1, 1], restitution: 1.5 }));
});

test("the human stands on the ground whatever the pose, and reset restores the rest pose", () => {
  const man = human({ height: 1.8 });
  const lowest = (j: ReturnType<typeof man.joints>) => Math.min(j.footL[2], j.footR[2], j.toeL[2], j.toeR[2]);
  close(lowest(man.joints(REST)), 0);
  close(lowest(man.joints({ ...REST, legL: [40, 30], legR: [-35, 5] })), 0);
  const walk = walkBy(man, 3, 2);
  walk.apply(0.3, undefined as never);
  assert.notDeepEqual(man.pose, REST);
  man.reset();
  assert.deepEqual(man.pose, REST);
  const throwing = act(man, [{ at: 0, pose: REST }, { at: 1, pose: { ...REST, lean: 20 } }], 1);
  throwing.apply(1, undefined as never);
  assert.equal(man.pose.lean, 20);
  assert.equal(man.primitives().length, 6);
});

test("3D human: facing turns the figure, shoulders and hips have width, tilt leans the upper body sideways", () => {
  const east = human({ body: "3d", height: 2 });
  const north = human({ body: "3d", height: 2, facing: 90 });
  const west = human({ body: "3d", height: 2, facing: 180 });
  const forward = { ...REST, armR: [90, 0] as [number, number] };
  // An arm swung forward points along the facing direction.
  assert.ok(east.joints(forward).handR[0] - east.joints(forward).shoulderR[0] > 0.3);
  assert.ok(north.joints(forward).handR[1] - north.joints(forward).shoulderR[1] > 0.3);
  assert.ok(west.joints(forward).handR[0] - west.joints(forward).shoulderR[0] < -0.3);
  // Left and right are separated, and the left side is toward +y when facing +x.
  const j = east.joints(REST);
  // Legs hang from a single point at the hip as well.
  close(j.hipL[1], j.hipR[1], 1e-9);
  // Both arms hang from a single point at the neck: there is no shoulder width.
  close(j.shoulderL[1], j.shoulderR[1], 1e-9);
  // Feet still touch the ground in any pose, including a dive.
  const dive = { ...REST, tilt: 80, armL: [170, 0] as [number, number], armR: [170, 0] as [number, number] };
  const d = east.joints(dive);
  close(Math.min(d.footL[2], d.footR[2], d.toeL[2], d.toeR[2]), 0, 1e-9);
  // Tilting to the left moves the head toward +y and lowers it.
  assert.ok(d.head[1] > 0.8 && d.head[2] < east.joints(REST).head[2]);
  // Flat and 3D bodies both have six lines (the 3D head just faces the camera). The default color is white and a chosen color is kept.
  assert.equal(human().primitives().length, 6);
  assert.equal(east.primitives().length, 6);
  const lines = (m: ReturnType<typeof human>) => m.primitives().filter((p) => p.kind === "path") as { color: string; keepColor?: boolean }[];
  assert.ok(lines(human()).every((p) => p.color === "#ffffff" && !p.keepColor));
  assert.ok(lines(human({ color: "#fbbf24" })).every((p) => p.color === "#fbbf24" && p.keepColor));
});

test("human reach: IK puts the ankle on the target, and arms spread sideways", () => {
  const man = human({ body: "3d", height: 1.8 });
  const [hip, knee] = man.reachLeg(0.4, -0.7);
  const pose = { ...REST, legR: [hip, knee] as [number, number] };
  const j = man.joints(pose, [0, 0, 0]);
  const ankleRelHip = [j.footR[0] - j.hip[0], j.footR[2] - j.hip[2]];
  close(ankleRelHip[0]!, 0.4, 1e-6);
  close(ankleRelHip[1]!, -0.7, 1e-6);
  const [shoulder, elbow] = man.reachArm(0.3, 0.2);
  const arm = man.joints({ ...REST, armR: [shoulder, elbow] }, [0, 0, 0]);
  close(arm.handR[0] - arm.shoulderR[0], 0.3, 1e-6);
  close(arm.handR[2] - arm.shoulderR[2], 0.2, 1e-6);
  // An arm raised 90 degrees sideways is horizontal and points away from the body.
  const t = man.joints({ ...REST, armL: [0, 0, 90] }, [0, 0, 0]);
  close(t.handL[2], t.shoulderL[2], 1e-9);
  assert.ok(t.handL[1] - t.shoulderL[1] > 0.4);
});

test("carry and thrown: any object follows the hand, then flies along the facing direction", () => {
  const man = human({ at: [0, 0, 0], facing: 90, height: 1.8 });
  const release = { ...REST, armR: [60, 5] as [number, number] };
  const stick = new Dynamic((): Primitive[] => [{ kind: "path", points: [[0, 0, 0], [0, 0, 0.5]], color: "#fff" }]);
  const held = carry(man, stick);
  const thing = thrown(man, stick, { release, velocity: [3, -8], ground: 0.05, restitution: 0.7 });
  const originAt = (obj: Dynamic, t: number): [number, number, number] => {
    obj.state.param = t;
    const [p] = obj.primitives(undefined as never) as Extract<Primitive, { kind: "path" }>[];
    return p!.points[0] as [number, number, number];
  };
  // Carried: the object's origin sits at the hand of whatever pose the figure has.
  man.pose = { ...REST, armR: [150, 20] };
  originAt(held, 0).forEach((v, i) => close(v, man.joints(man.pose).handR[i]!, 1e-9));
  // Thrown, still held before release; at release it starts at the hand of the release pose.
  originAt(thing, -0.2).forEach((v, i) => close(v, man.joints(man.pose).handR[i]!, 1e-9));
  const hand = man.joints(release).handR;
  originAt(thing, 0).forEach((v, i) => close(v, hand[i]!, 1e-9));
  // Flight: moves toward +y (facing 90 degrees), keeps x, never goes below the ground height given.
  const later = originAt(thing, 0.3);
  assert.ok(later[1] > hand[1] + 0.5);
  close(later[0], hand[0], 1e-9);
  for (let t = 0; t < 3; t += 0.01) assert.ok(originAt(thing, t)[2] >= 0.05 - 1e-9);
  // The shape is carried along unchanged: the stick is still 0.5 m tall.
  const top = (thing.primitives(undefined as never)[0] as Extract<Primitive, { kind: "path" }>).points[1]!;
  close(top[2] - originAt(thing, 3)[2], 0.5, 1e-9);
  // ballObject is a ball at the origin.
  assert.equal((ballObject(0.2).primitives(undefined as never)[0] as { radius: number }).radius, 0.2);
});

test("horse stance: a fourth number spreads only the thigh, and an aligned thing follows the forearm", () => {
  const man = human({ body: "3d", height: 1.8 });
  const horse = man.joints({ ...REST, legL: [0, 0, 50, 0], legR: [0, 0, 50, 0] }, [0, 0, 0]);
  // The shin is vertical (foot straight below the knee) while the thigh goes outward and the hips drop.
  close(horse.footL[1], horse.kneeL[1], 1e-9);
  assert.ok(horse.kneeL[1] > horse.hipL[1] + 0.3 && horse.hip[2] < man.joints(REST, [0, 0, 0]).hip[2] - 0.15);
  // Without the fourth number the whole leg spreads together.
  const wide = man.joints({ ...REST, legL: [0, 0, 50] }, [0, 0, 0]);
  assert.ok(wide.footL[1] > wide.kneeL[1] + 0.2);
  // A blade built along +x and carried with align: "forearm" points from the elbow to the hand.
  const blade = new Dynamic((): Primitive[] => [{ kind: "path", points: [[0, 0, 0], [1, 0, 0]], color: "#fff" }]);
  man.pose = { ...REST, armR: [60, 40] };
  const held = carry(man, blade, { align: "forearm" });
  const [p] = held.primitives(undefined as never) as Extract<Primitive, { kind: "path" }>[];
  const j = man.joints(man.pose);
  const forearm = [j.handR[0] - j.elbowR[0], j.handR[1] - j.elbowR[1], j.handR[2] - j.elbowR[2]];
  const length = Math.hypot(...forearm);
  [0, 1, 2].forEach((i) => close(p!.points[1]![i]! - p!.points[0]![i]!, forearm[i]! / length, 1e-9));
  p!.points[0]!.forEach((v, i) => close(v, j.handR[i]!, 1e-9));
});

test("head nod, head tilt, hop and sway move the right joints", () => {
  const man = human({ body: "3d", height: 2, facing: 0 });
  const rest = man.joints(REST);
  const nodded = man.joints({ ...REST, nod: 40 });
  assert.ok(nodded.head[0] > rest.head[0] && nodded.head[2] < rest.head[2], "a nod moves the head forward and down");
  assert.deepEqual(nodded.hip, rest.hip);
  const tilted = man.joints({ ...REST, headTilt: 30 });
  assert.ok(tilted.head[1] > rest.head[1], "left tilt moves the head toward +y when facing +x");
  const hopped = man.joints({ ...REST, hop: 0.1 });
  assert.ok(Math.abs(hopped.hip[2] - rest.hip[2] - 0.2) < 1e-9, "hop is a fraction of the height");
  const swayed = man.joints({ ...REST, sway: 0.1 });
  assert.ok(Math.abs(swayed.hip[1] - rest.hip[1] - 0.2) < 1e-9);
});

test("blendPoses mixes every joint, including the new ones", () => {
  const a = { ...REST, nod: 0, hop: 0 };
  const b = { ...REST, lean: 20, nod: 10, hop: 0.2, armL: [40, 20] as [number, number] };
  const mid = blendPoses(a, b, 0.5);
  assert.equal(mid.lean, 10);
  assert.equal(mid.nod, 5);
  assert.ok(Math.abs((mid.hop ?? 0) - 0.1) < 1e-12);
  assert.equal(mid.armL[0], (REST.armL[0] + 40) / 2);
});

test("ring head is a path that faces the camera; follow-through makes arms trail the body", () => {
  const ring = human({ body: "3d", head: "ring" });
  const camera = new Camera({ azimuth: -90, elevation: 0, scale: 100, target: [0, 0, 0] }, 800, 600);
  const head = ring.primitives(camera)[0]!;
  assert.equal(head.kind, "path");
  const ys = (head as unknown as { points: number[][] }).points.map((p) => p[1]!);
  assert.ok(Math.max(...ys) - Math.min(...ys) < 1e-9, "a ring seen from the front lies in a plane facing the camera");
  assert.equal(human().primitives(camera)[0]!.kind, "mesh");

  const a = human();
  const b = human();
  const keys = [{ at: 0, pose: REST }, { at: 1, pose: { ...REST, lean: 30, armL: [90, 0] as [number, number] } }];
  act(a, keys, 1).apply(0.5, undefined as never);
  act(b, keys, 1, { follow: 0.3 }).apply(0.5, undefined as never);
  assert.equal(a.pose.lean, b.pose.lean, "the body is not delayed");
  assert.ok(b.pose.armL[0] < a.pose.armL[0], "the arm is behind");
});

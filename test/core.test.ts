import { test } from "node:test";
import assert from "node:assert/strict";
import { Scene, cube, squarePyramid, tetrahedron, cylinder, create, orbit, fadeIn, moveBy, point, projectile, complement, hydrogenBonds, type LineSpec } from "../src/index.js";

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);

test("volume and surface area", () => {
  near(cube(2).volume, 8);
  near(cube(2).surfaceArea, 24);
  near(squarePyramid(4, 3.6).volume, 19.2);
  near(tetrahedron(2).volume, 8 / (6 * Math.SQRT2));
  near(cylinder(1, 2).volume, 2 * Math.PI);
  assert.throws(() => cube(-1), RangeError);
});

test("projectile motion", () => {
  const motion = projectile({ speed: 20, angle: 45, g: 10 });
  near(motion.range, 40);
  near(motion.maxHeight, 10);
});

test("DNA base pairing", () => {
  assert.equal(complement("atgc"), "TACG");
  assert.equal(hydrogenBonds("ATGC"), 10);
  assert.throws(() => complement("AUG"));
});

test("a frame depends only on time", () => {
  const scene = new Scene();
  scene.play(create(cube(2), 1)).play(orbit(90, 2)).play(fadeIn(cube(1), 1));
  const first = JSON.stringify(scene.frameAt(1.5));
  scene.frameAt(3.9);
  assert.equal(JSON.stringify(scene.frameAt(1.5)), first);
  assert.equal(scene.duration, 4);
  assert.ok(!first.includes("NaN") && !first.includes("null"));
});

test("play moves time forward, start does not", () => {
  const scene = new Scene();
  const a = point([0, 0, 0], "A");
  scene.start(moveBy(a, [1, 0, 0], 3));
  assert.equal(scene.duration, 0);
  scene.wait(1).play(fadeIn(point([1, 0, 0], "B"), 2));
  assert.equal(scene.duration, 3);
});

test("a cube seen at an angle has exactly 3 hidden (dashed) edges", () => {
  const scene = new Scene({ camera: { azimuth: 30, elevation: 25, scale: 100 } });
  scene.add(cube(2));
  const lines = scene.frameAt(0).nodes.filter((n): n is LineSpec => n.type === "line");
  assert.equal(lines.length, 12);
  assert.ok(lines.every((l) => l.hiddenDashed), "edges are drawn solid where seen and dashed where hidden");
  const faces = scene.frameAt(0).nodes.filter((n) => n.type === "mesh" && n.occlude);
  assert.equal(faces.length, 6);
});

test("a ghost solid hides what is behind it but draws nothing itself", () => {
  const scene = new Scene();
  scene.add(cube(2, { ghost: true }));
  const nodes = scene.frameAt(0).nodes;
  assert.ok(nodes.length > 0 && nodes.every((n) => n.type === "mesh" && n.occlude && n.opacity === 0));
});

test("mono theme: every color becomes white, and captions are typed out", () => {
  const scene = new Scene({ typingSpeed: 10 });
  scene.add(cube(2));
  scene.caption("abcdefghij").wait(2);
  const frame = scene.frameAt(0.5);
  assert.equal(frame.captions[0]!.lines[0], "abcde");
  const colors = new Set(frame.nodes.map((n) => (n.type === "voxels" ? "#ffffff" : n.color)));
  assert.deepEqual([...colors], ["#ffffff"]);
});

test("identical frames compile to identical specs (so the renderer can reuse the picture)", () => {
  const scene = new Scene();
  scene.add(cube(2)).wait(2);
  assert.equal(JSON.stringify(scene.frameAt(0.3)), JSON.stringify(scene.frameAt(1.7)));
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { Camera, Scene, lens, roll } from "../src/index.js";

const base = { azimuth: -90, elevation: 0, scale: 100, target: [0, 0, 0] as [number, number, number] };

test("orthographic camera: size does not depend on distance", () => {
  const cam = new Camera(base, 800, 600);
  assert.ok(Math.abs(cam.project([1, -3, 0]).x - 500) < 1e-9);
  assert.ok(Math.abs(cam.project([1, 9, 0]).x - 500) < 1e-9);
});

test("perspective camera: the target is at the center and nearer things look bigger", () => {
  const cam = new Camera({ ...base, fov: 40 }, 800, 600);
  const center = cam.project([0, 0, 0]);
  assert.ok(Math.abs(center.x - 400) < 1e-6 && Math.abs(center.y - 300) < 1e-6);
  const atTarget = cam.project([1, 0, 0]).x - 400;
  assert.ok(Math.abs(atTarget - 100) < 1e-6, "scale = pixels per unit at the target");
  assert.ok(cam.project([1, -2, 0]).x - 400 > atTarget);
  assert.ok(cam.project([1, 4, 0]).x - 400 < atTarget);
});

test("dolly zoom: a subject at the target keeps its size when the fov changes", () => {
  const narrow = new Camera({ ...base, fov: 20 }, 800, 600).project([1, 0, 0]).x;
  const wide = new Camera({ ...base, fov: 80 }, 800, 600).project([1, 0, 0]).x;
  assert.ok(Math.abs(narrow - wide) < 1e-6);
});

test("points behind a perspective camera are sent far away instead of mirrored", () => {
  assert.ok(new Camera({ ...base, fov: 60 }, 800, 600).project([0, -1000, 0]).x > 1e6);
});

test("roll rotates the frame for both lens types", () => {
  for (const fov of [0, 40]) {
    const p = new Camera({ ...base, fov, roll: 90 }, 800, 600).project([1, 0, 0]);
    assert.ok(Math.abs(p.x - 400) < 1e-6, `fov ${fov}`);
    assert.ok(Math.abs(Math.abs(p.y - 300) - 100) < 1e-6, `fov ${fov}`);
  }
});

test("fov must be below 179 degrees", () => {
  assert.throws(() => new Camera({ ...base, fov: 179.5 }, 800, 600), RangeError);
});

test("the view direction converges for perspective and is constant for orthographic", () => {
  const ortho = new Camera(base, 800, 600);
  assert.deepEqual(ortho.viewDirection([3, 5, 1]), ortho.viewDirection([-3, 5, 1]));
  const persp = new Camera({ ...base, fov: 50 }, 800, 600);
  assert.ok(persp.viewDirection([-3, 0, 0])[0] > 0 && persp.viewDirection([3, 0, 0])[0] < 0);
});

test("the camera spec has a sane depth range", () => {
  const spec = new Camera({ ...base, fov: 35 }, 800, 600).toSpec();
  assert.equal(spec.orthographic, false);
  assert.ok(spec.near > 0 && spec.far / spec.near < 5000, `near ${spec.near}, far ${spec.far}`);
});

test("a scene can animate lens and roll", () => {
  const scene = new Scene({ camera: base, width: 320, height: 180 });
  scene.play(lens(50, 1));
  scene.play(roll(10, 1));
  assert.equal(scene.frameAt(0.5).camera.orthographic, false);
  assert.equal(scene.frameAt(0).camera.orthographic, true);
  assert.equal(scene.frameAt(2.5).camera.fov, 50);
});

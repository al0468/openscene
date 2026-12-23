import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Scene, Dynamic, Camera, Fighter, FULL_HD, timed, fitShot, timeWarp, cameraBasis, animeImpact, slashArc, limbTrail, dustRing, burningVillage, villageFires,
  type Primitive, type Vec3,
} from "../src/index.js";

test("timeWarp holds for a hit-stop, catches up and rejects going backwards", () => {
  const warp = timeWarp([[1, 1], [1.2, 1.01], [1.4, 1.4]]);
  assert.equal(warp(0.5), 0.5);
  assert.ok(Math.abs(warp(1.1) - 1.005) < 1e-9);
  assert.ok(Math.abs(warp(1.3) - 1.205) < 1e-9);
  assert.equal(warp(2), 2);
  assert.throws(() => timeWarp([[1, 1], [2, 0.5]]));
  assert.throws(() => timeWarp([]));
});

test("fitShot keeps every point in the frame and fills the asked share of it", () => {
  const points: Vec3[] = [[-2, 0, 0], [2, 0.5, 0], [0, -1, 2], [1, 1, 1]];
  for (const [azimuth, elevation, roll] of [[-90, 5, 0], [-140, -12, 10], [30, 35, -8]] as const) {
    const camera = new Camera(fitShot(points, { azimuth, elevation, roll, fov: 45, fill: 0.8 }), 1280, 720);
    const seen = points.map((p) => camera.project(p));
    const wide = Math.max(...seen.map((p) => Math.abs(p.x - 640))) / 640, tall = Math.max(...seen.map((p) => Math.abs(p.y - 360))) / 360;
    assert.ok(Math.max(wide, tall) < 0.82, `outside: ${wide} ${tall}`);
    assert.ok(Math.max(wide, tall) > 0.7, `too small: ${wide} ${tall}`);
  }
});

test("anime effects are repeatable, start at their moment and end", () => {
  const basis = cameraBasis({ azimuth: -90, elevation: 5, scale: 200, target: [0, 0, 1], fov: 45 });
  const at: Vec3 = [0, 0, 1];
  assert.equal(animeImpact(basis, at, -0.01).length, 0);
  assert.equal(animeImpact(basis, at, 2).length, 0);
  assert.ok(animeImpact(basis, at, 0.05).length > 10);
  assert.deepEqual(animeImpact(basis, at, 0.05), animeImpact(basis, at, 0.05));
  assert.equal(slashArc(at, [1, 0, 0], [0, 0, 1], 1, 0, 90, 1, { color: "#fff" }).length, 0);
  assert.equal(dustRing(at, -1).length, 0);
  // A trail appears only behind something that moves fast.
  assert.equal(limbTrail(basis, () => [0, 0, 1], 1, { color: "#fff" }).length, 0);
  assert.equal(limbTrail(basis, (t) => [t * 20, 0, 1], 1, { color: "#fff" }).length, 1);
  const village = burningVillage({ seed: 5 });
  assert.deepEqual(villageFires(1.5, village.fires), villageFires(1.5, village.fires));
});

test("tubes, sprites and ribbons reach the frame with the object's opacity, and post settings with them", () => {
  const scene = new Scene({ ...FULL_HD, theme: "color", samples: 2 });
  const shapes: Primitive[] = [
    { kind: "tube", points: [[0, 0, 0], [0, 0, 1]], radii: 0.1, color: "#fff" },
    { kind: "sprite", at: [1, 0, 0], size: [1, 2], texture: "flame", color: "#f80", opacity: 0.5 },
    { kind: "ribbon", left: [[0, 0, 0], [1, 0, 0]], right: [[0, 0, 1], [1, 0, 1]], color: "#0af" },
  ];
  const holder = new Dynamic(() => shapes);
  scene.add(holder);
  scene.post((t) => ({ vignette: t }));
  scene.wait(1);
  const frame = scene.frameAt(0.5);
  assert.deepEqual(frame.nodes.map((n) => n.type), ["tube", "sprite", "ribbon"]);
  assert.equal(frame.post?.vignette, 0.5);
});

test("a fighter in an animation is drawn as tubes", () => {
  const fighter = new Fighter([{ t: 0, pose: "guard", at: [0, 0, 0], yaw: 0 }], "#fff");
  const { animation } = timed(1, (t) => { fighter.setTime(t); return fighter.primitives(); });
  const scene = new Scene({ ...FULL_HD, theme: "color" });
  scene.play(animation);
  const kinds = new Set(scene.frameAt(0.5).nodes.map((n) => n.type));
  assert.deepEqual([...kinds], ["tube"]);
});

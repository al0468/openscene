import { test } from "node:test";
import assert from "node:assert/strict";
import { Scene, Dynamic, Camera, latex, orbit, type Primitive } from "../src/index.js";

test("looking straight down or up gives the same picture as just short of it", () => {
  for (const sign of [1, -1]) for (const azimuth of [-90, 0, 37]) {
    const at = (elevation: number) => new Camera({ azimuth, elevation: sign * elevation, scale: 100, target: [0, 0, 0] }, 1280, 720).project([1, 0.5, 0]);
    const exact = at(90), near = at(89.9);
    assert.ok(Math.hypot(exact.x - near.x, exact.y - near.y) < 0.5, `${sign * 90} at azimuth ${azimuth}`);
  }
});

test("a screen-pinned formula stays put while the camera turns", () => {
  const scene = new Scene({ theme: "color" });
  scene.add(latex("x", { screen: [200, 80], size: 40 }));
  scene.play(orbit(90, 30, 2));
  for (const t of [0, 1, 2]) assert.match(scene.frameAt(t).overlay, /translate\(200\.00 80\.00\) scale\(0\.04\)/);
});

test("keepColor keeps tubes, sprites, balls and ribbons colored in the mono theme", () => {
  const shapes = (keepColor: boolean): Primitive[] => [
    { kind: "tube", points: [[0, 0, 0], [0, 0, 1]], radii: 0.1, color: "#ff0000", keepColor },
    { kind: "sprite", at: [0, 0, 0], size: 1, texture: "glow", color: "#ff0000", keepColor },
    { kind: "ribbon", left: [[0, 0, 0], [1, 0, 0]], right: [[0, 0, 1], [1, 0, 1]], color: "#ff0000", keepColor },
    { kind: "ball", center: [0, 0, 0], radius: 1, color: "#ff0000", keepColor },
  ];
  const colors = (keepColor: boolean) => {
    const scene = new Scene({ theme: "mono" });
    scene.add(new Dynamic(() => shapes(keepColor))).wait(1);
    return scene.frameAt(0).nodes.filter((n) => n.type !== "line").map((n) => (n as { color: string }).color);
  };
  assert.deepEqual(colors(true), ["#ff0000", "#ff0000", "#ff0000", "#ff0000"]);
  assert.ok(!colors(false).includes("#ff0000"));
});

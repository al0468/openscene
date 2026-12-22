import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Dynamic, findChrome, FrameRenderer } from "../src/index.js";

const ball = () => new Dynamic(() => [
  { kind: "mesh", geometry: { kind: "sphere", radius: 1 }, at: [0, 0, 0], color: "#ffffff", material: { texture: "moon", shadow: true } },
]);

test("environment and material reach the frame, and are absent by default", () => {
  const plain = new Scene();
  plain.wait(1);
  assert.equal("environment" in plain.frameAt(0), false);
  const scene = new Scene({ theme: "color" });
  scene.add(ball()).environment((t) => ({ sky: { top: "#000000", bottom: "#112233", stars: t } }));
  scene.wait(1);
  const frame = scene.frameAt(0.5);
  assert.equal(frame.environment?.sky?.stars, 0.5);
  const node = frame.nodes[0]!;
  assert.equal(node.type === "mesh" && node.material?.texture, "moon");
});

let chrome = true;
try { findChrome(); } catch { chrome = false; }

test("WebGL draws textures, sky, shadows and depth of field", { skip: !chrome }, async () => {
  const scene = new Scene({ width: 160, height: 90, theme: "color", camera: { fov: 35, scale: 30 } });
  scene.add(ball()).environment(() => ({
    sky: { top: "#000000", bottom: "#223355", stars: 1 },
    lights: [{ color: "#ffffff", intensity: 2, from: [1, -1, 1] }],
    shadow: { center: [0, 0, 0], radius: 3 },
    focus: { distance: 5, aperture: 0.002 },
  }));
  scene.wait(1);
  const renderer = await FrameRenderer.open({ width: 160, height: 90, pixelRatio: 1, background: "#000000", glow: 0, font: "monospace" });
  try {
    const png = await renderer.frame(scene.frameAt(0));
    assert.ok(png.length > 500);
  } finally {
    await renderer.close();
  }
});

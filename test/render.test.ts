import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Scene, cube, create, FrameRenderer, findChrome } from "../src/index.js";

let hasChrome = true;
try { findChrome(); } catch { hasChrome = false; }
const options = { skip: hasChrome ? false : "Chrome or Chromium is not installed" };

/** Reads the PNG size from its header. */
const pngSize = (png: Buffer) => ({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) });

test("WebGL draws a frame of the requested size", options, async () => {
  const scene = new Scene({ width: 640, height: 360, camera: { azimuth: 30, elevation: 20, scale: 60, fov: 35 } });
  scene.add(cube(2));
  const renderer = await FrameRenderer.open({ width: 640, height: 360, pixelRatio: 1, background: "#121110", glow: 1, font: "monospace" });
  try {
    const empty = await renderer.frame(new Scene({ width: 640, height: 360 }).frameAt(0));
    const drawn = await renderer.frame(scene.frameAt(0));
    assert.deepEqual(pngSize(drawn), { width: 640, height: 360 });
    assert.notDeepEqual(drawn, empty, "the cube must change the picture");
    assert.deepEqual(await renderer.frame(scene.frameAt(0)), drawn, "the same frame renders the same picture");
  } finally {
    await renderer.close();
  }
});

test("a scene renders to an mp4 with the right size and frame count", options, async () => {
  const directory = mkdtempSync(join(tmpdir(), "openscene-"));
  try {
    const scene = new Scene({ width: 320, height: 180, fps: 10, camera: { azimuth: 30, elevation: 20, scale: 40 } });
    scene.play(create(cube(2), 1)).wait(0.5);
    const file = join(directory, "cube.mp4");
    await scene.render(file);
    assert.ok(existsSync(file));
    const probe = execFileSync("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=width,height,nb_read_frames", "-of", "csv=p=0", file], { encoding: "utf8" }).trim();
    assert.equal(probe, "320,180,15");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

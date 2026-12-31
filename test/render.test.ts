import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, existsSync, rmSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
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

test("parts are drawn again when only the look of the stage changes", options, async () => {
  const directory = mkdtempSync(join(tmpdir(), "openscene-"));
  try {
    const file = join(directory, "look.mp4");
    const colour = async (background: string): Promise<number[]> => {
      await new Scene({ width: 160, height: 90, fps: 10, background }).wait(0.5).render(file, { partSeconds: 1, keepParts: true });
      return [...execFileSync("ffmpeg", ["-loglevel", "error", "-i", file, "-frames:v", "1", "-vf", "format=rgb24,crop=1:1:0:0", "-f", "rawvideo", "-"]).subarray(0, 3)];
    };
    const red = await colour("#ff0000");
    assert.ok(red[0]! > 200 && red[2]! < 60, `expected red, got ${red}`);
    const blue = await colour("#0000ff");
    assert.ok(blue[2]! > 200 && blue[0]! < 60, `expected blue, got ${blue}`);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a failed render keeps the older video and leaves nothing behind", options, async () => {
  const directory = mkdtempSync(join(tmpdir(), "openscene-"));
  try {
    const file = join(directory, "video.mp4");
    writeFileSync(file, "older video");
    const scene = new Scene({ width: 160, height: 90, fps: 10 }).wait(1).post((t) => {
      if (t > 0.45) throw new Error("boom");
      return {};
    });
    await assert.rejects(scene.render(file), /boom/);
    assert.equal(readFileSync(file, "utf8"), "older video");
    assert.deepEqual(readdirSync(directory), ["video.mp4"]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("impossible sizes, waits and shares are refused", async () => {
  for (const bad of [{ width: -10 }, { height: 0 }, { fps: 0 }, { pixelRatio: NaN }]) assert.throws(() => new Scene(bad), RangeError);
  assert.throws(() => new Scene().wait(-5), RangeError);
  assert.throws(() => new Scene().wait(NaN), RangeError);
  assert.equal(new Scene().wait(1).wait(-1e-12).duration, 1);
  await assert.rejects(new Scene().wait(1).render("unused.mp4", { share: [0, 2] }), /partSeconds/);
  await assert.rejects(new Scene().wait(1).render("unused.mp4", { partSeconds: 1, share: [2, 2] }), /share/);
});

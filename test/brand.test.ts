import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Scene, FULL_HD, VERTICAL_FULL_HD, officialLogoPath, cornerLogo, brandOutro } from "../src/index.js";

const read = (overlay: string) => {
  const m = /<svg x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" viewBox="[^"]*" opacity="([\d.]+)"/.exec(overlay);
  return m && (m.slice(1).map(Number) as [number, number, number, number, number]);
};

test("the presets give 1920×1080 and 1080×1920", () => {
  assert.deepEqual([FULL_HD.width * FULL_HD.pixelRatio, FULL_HD.height * FULL_HD.pixelRatio], [1920, 1080]);
  assert.deepEqual([VERTICAL_FULL_HD.width * 1.5, VERTICAL_FULL_HD.height * 1.5], [1080, 1920]);
});

test("the corner logo fades in over 3 seconds at the bottom right, then fades out", () => {
  const scene = new Scene();
  scene.wait(2);
  cornerLogo(scene);
  assert.equal(scene.duration, 2);
  scene.wait(6);
  assert.equal(read(scene.frameAt(2).overlay), null);
  const half = read(scene.frameAt(3.5).overlay)!;
  assert.ok(half[4] > 0.3 && half[4] < 0.7);
  const full = read(scene.frameAt(5).overlay)!;
  assert.equal(full[4], 1);
  assert.ok(Math.abs(full[0] + full[2] - (scene.width - 24)) < 0.02);
  assert.ok(Math.abs(full[1] + full[3] - (scene.height - 24)) < 0.02);
  assert.equal(read(scene.frameAt(6).overlay), null);
});

test("cornerLogo rejects bad settings", () => {
  assert.throws(() => cornerLogo(new Scene(), { fadeIn: -1 }), RangeError);
  assert.throws(() => cornerLogo(new Scene(), { widthFraction: 0 }), RangeError);
});

test("the brand ending lasts exactly 5 seconds across the whole frame", () => {
  const scene = brandOutro({ sound: false });
  assert.equal(scene.duration, 5);
  const [x, , width] = read(scene.frameAt(2.5).overlay)!;
  assert.equal(x, 0);
  assert.equal(width, scene.width);
});

test("the official logo needs no installed font", () => {
  assert.ok(!/<text\b|font-family/.test(readFileSync(officialLogoPath(), "utf8")));
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { logoOutro, logoIntro } from "../src/index.js";

const LOGO = "assets/logo/logo-dark.svg";
/** Opacity of the logo in the frame at `time`, or 0 when it is not drawn. */
const opacityAt = (scene: ReturnType<typeof logoOutro>, time: number): number =>
  Number(/<svg x="[^"]*" y="[^"]*" width="[^"]*" height="[^"]*" viewBox="[^"]*" opacity="([\d.]+)"/.exec(scene.frameAt(time).overlay)?.[1] ?? 0);

test("the logo fades in, stays, and fades out", () => {
  const scene = logoOutro({ logoPath: LOGO, seconds: 5, fadeIn: 1, fadeOut: 1, sound: false });
  assert.equal(scene.duration, 5);
  assert.equal(opacityAt(scene, 0), 0);
  const rising = opacityAt(scene, 0.5);
  assert.ok(rising > 0.3 && rising < 0.7, `rising ${rising}`);
  assert.equal(opacityAt(scene, 2.5), 1);
  const falling = opacityAt(scene, 4.5);
  assert.ok(falling > 0.3 && falling < 0.7, `falling ${falling}`);
  assert.ok(opacityAt(scene, 4.99) < 0.05);
});

test("the logo is centered, and keeps its shape", () => {
  const scene = logoOutro({ logoPath: LOGO, seconds: 4, fadeIn: 1, fadeOut: 1, sound: false });
  const svg = scene.frameAt(2).overlay;
  const match = /<svg x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(svg);
  assert.ok(match);
  const [x, y, width, height] = match.slice(1).map(Number) as [number, number, number, number];
  assert.ok(Math.abs(x + width / 2 - scene.width / 2) < 0.01);
  assert.ok(Math.abs(y + height / 2 - scene.height / 2) < 0.01);
  assert.ok(Math.abs(width / height - 1033 / 276) < 0.01);
  assert.ok(!svg.includes('width="10000"'), "the logo's own background rectangle must be dropped");
});

test("settings that do not fit are rejected", () => {
  assert.throws(() => logoOutro({ logoPath: LOGO, seconds: 2, fadeIn: 1.5, fadeOut: 1.5 }), RangeError);
  assert.throws(() => logoOutro({ logoPath: "package.json" }), /viewBox|JSON|ENOENT|SVG/);
});

test("logoIntro is a short card with quick fades", () => {
  const scene = logoIntro({ logoPath: LOGO, sound: false });
  assert.equal(scene.duration, 2.5);
  assert.equal(opacityAt(scene, 0), 0);
  assert.equal(opacityAt(scene, 1.25), 1);
  assert.ok(opacityAt(scene, 2.49) < 0.05);
  const svg = scene.frameAt(1.25).overlay;
  const width = Number(/width="([\d.]+)"/.exec(svg)?.[1]);
  assert.ok(Math.abs(width / scene.width - 0.4) < 0.001);
});

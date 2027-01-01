import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import puppeteer from "puppeteer-core";
import { findChrome } from "../src/index.js";
import * as core from "../src/core/index.js";

let hasChrome = true;
try { findChrome(); } catch { hasChrome = false; }

/** `openscene/core` packed for a browser; fails by itself if anything in it imports a `node:` module. */
const pack = () => build({
  entryPoints: [fileURLToPath(new URL("../src/core/index.js", import.meta.url))],
  bundle: true, write: false, platform: "browser", format: "iife", globalName: "openscene", metafile: true, logLevel: "silent",
});

/** The same script for Node and for the browser, so it must not use anything from outside. */
function sample(api: typeof core): string {
  const { Scene, axes, create, cube, orbit, polygon, sphere } = api;
  const scene = new Scene({ camera: { scale: 90, fov: 35 }, theme: "color" });
  scene.title("Tam giác vuông").sfx("click");
  scene.play(create(polygon([[0, 0, 0], [2, 0, 0], [0, 0, 2]]), 1));
  scene.add(axes(3), sphere(0.5));
  scene.play(create(cube(1.5), 1));
  scene.caption("S = 2").play(orbit(60, 2));
  return JSON.stringify([0, 0.4, 1, 2.2, 3].map((t) => scene.frameAt(t)));
}

/**
 * Equal, except that numbers may differ in the last digits: Chrome and Node round `Math.sin` and friends
 * slightly differently, far below anything visible.
 */
function close(a: unknown, b: unknown, path = "frames"): void {
  if (typeof a === "number" && typeof b === "number") {
    assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${path}: ${a} != ${b}`);
  } else if (a && b && typeof a === "object" && typeof b === "object") {
    assert.deepEqual(Object.keys(a), Object.keys(b), path);
    for (const key of Object.keys(a)) close((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], `${path}.${key}`);
  } else assert.equal(a, b, path);
}

test("the core depends only on itself, the synthesizer and three.js", async () => {
  const inputs = Object.keys((await pack()).metafile.inputs);
  const outside = inputs.filter((f) => !/(^|\/)(dist\/src\/(core|audio)|node_modules\/three)\//.test(f));
  assert.deepEqual(outside, []);
});

test("the core computes the same frames in a browser as in Node", { skip: hasChrome ? false : "Chrome or Chromium is not installed" }, async () => {
  const code = (await pack()).outputFiles[0]!.text;
  const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.setContent("<!doctype html><html><body></body></html>");
    await page.addScriptTag({ content: code });
    const inBrowser = await page.evaluate(`(${sample.toString()})(openscene)`);
    close(JSON.parse(String(inBrowser)), JSON.parse(sample(core)));
  } finally {
    await browser.close();
  }
});

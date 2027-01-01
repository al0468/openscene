import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import puppeteer from "puppeteer-core";
import { Scene, FrameRenderer, axes, create, findChrome, latex, textureImage, SceneObject, type Primitive } from "../src/index.js";

let hasChrome = true;
try { findChrome(); } catch { hasChrome = false; }
const options = { skip: hasChrome ? false : "Chrome or Chromium is not installed" };

test("a preview page shows the same picture as the video renderer", options, async () => {
  const directory = mkdtempSync(join(tmpdir(), "openscene-"));
  const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--hide-scrollbars", "--font-render-hinting=none"] });
  const stage = { width: 320, height: 180 };
  try {
    const scene = new Scene({ ...stage, camera: { scale: 30 } });
    const map = textureImage({ width: 2, height: 2, data: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255]) });
    scene.title("Xem trước").play(create(axes(2), 1));
    scene.add(latex("E = mc^2", { screen: [160, 140] }));
    const globe = new (class extends SceneObject {
      primitives(): Primitive[] {
        return [{ kind: "mesh", geometry: { kind: "globe", radius: 1 }, at: [0, 0, 0], color: "#ffffff", material: { image: map } }];
      }
    })();
    scene.add(globe);
    scene.wait(1);

    const file = join(directory, "preview.html");
    await scene.exportPreview(file, { fps: 10 });
    assert.ok(statSync(file).size > 1000);
    const html = readFileSync(file, "utf8");
    assert.ok(!/(src|href)="https?:/.test(html), "the page must not load anything from outside");

    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.setViewport({ width: stage.width, height: stage.height + 60 });
    await page.goto(pathToFileURL(file).href);
    await page.waitForFunction("window.preview", { timeout: 60_000 }).catch((e) => assert.fail(`${e}\n${errors.join("\n")}`));
    assert.equal(await page.evaluate("window.preview.frames"), 20);
    await page.evaluate("window.preview.seek(18)");
    const shown = await page.screenshot({ type: "png", clip: { x: 0, y: 0, ...stage } });

    const renderer = await FrameRenderer.open({ ...stage, pixelRatio: 1, background: "#000000", glow: 0, font: "'OpenScene Mono', 'DejaVu Sans Mono', Menlo, Consolas, monospace" });
    try {
      const expected = await renderer.frame(scene.frameAt(1.8));
      const differs = await page.evaluate(async (a: string, b: string) => {
        const pixels = async (data: string) => {
          const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
          const g = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
          g.drawImage(image, 0, 0);
          return g.getImageData(0, 0, image.width, image.height).data;
        };
        const [x, y] = [await pixels(a), await pixels(b)];
        let count = 0;
        for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i]! - y[i]!) + Math.abs(x[i + 1]! - y[i + 1]!) + Math.abs(x[i + 2]! - y[i + 2]!) > 30) count++;
        return count / (x.length / 4);
      }, Buffer.from(shown).toString("base64"), expected.toString("base64"));
      assert.ok(differs < 0.002, `${(differs * 100).toFixed(2)}% of the pixels differ`);
    } finally {
      await renderer.close();
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a preview refuses impossible options", async () => {
  const scene = new Scene().wait(1);
  await assert.rejects(scene.exportPreview("unused.html", { fps: 0 }), /fps/);
  await assert.rejects(scene.exportPreview("unused.html", { from: 2 }), /from/);
});

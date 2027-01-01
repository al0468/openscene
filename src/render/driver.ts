import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { build } from "esbuild";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import { bundledFontCss } from "./fonts.js";
import type { FrameSpec, ImageSpec, StageOptions } from "../core/spec.js";

const CHROME_CANDIDATES = [
  process.env.OPENSCENE_CHROME,
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].filter((p): p is string => !!p);

/** Finds a Chrome or Chromium executable (set OPENSCENE_CHROME to choose one). */
export function findChrome(): string {
  const found = CHROME_CANDIDATES.find((p) => existsSync(p));
  if (!found) throw new Error("Chrome or Chromium was not found. Install it or set OPENSCENE_CHROME to its path.");
  return found;
}

let bundle: Promise<string> | undefined;

/** The browser-side runtime (three.js + stage), bundled once per process. */
export function runtimeBundle(): Promise<string> {
  bundle ??= (async () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const entry = [join(here, "runtime", "runtime.ts"), join(here, "runtime", "runtime.js")].find(existsSync);
    if (!entry) throw new Error("openscene runtime not found");
    const result = await build({ entryPoints: [entry], bundle: true, write: false, format: "iife", platform: "browser", target: "es2022", minify: true });
    return result.outputFiles[0]!.text;
  })();
  return bundle;
}

/** One headless Chrome page that draws frames with WebGL (software rendering when there is no GPU). */
export class FrameRenderer {
  private constructor(private readonly browser: Browser, private readonly page: Page) {}

  static async open(options: StageOptions): Promise<FrameRenderer> {
    const browser = await puppeteer.launch({
      executablePath: findChrome(),
      headless: true,
      args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--hide-scrollbars", "--font-render-hinting=none"],
    });
    try {
      const page = await browser.newPage();
      await page.setViewport({ width: Math.round(options.width * options.pixelRatio), height: Math.round(options.height * options.pixelRatio), deviceScaleFactor: 1 });
      await page.setContent("<!doctype html><html><body></body></html>");
      const fontCss = bundledFontCss();
      if (fontCss) {
        await page.addStyleTag({ content: fontCss });
        await page.evaluate(async () => {
          for (const weight of [400, 700]) await document.fonts.load(`${weight} 16px "OpenScene Mono"`, "aăâđêôơưπρ ắầấẩẫậẻẽẹ");
          await document.fonts.ready;
        });
      }
      await page.addScriptTag({ content: await runtimeBundle() });
      await page.evaluate((o) => (window as unknown as { openscene: { init(o: StageOptions): void } }).openscene.init(o), options as never);
      return new FrameRenderer(browser, page);
    } catch (error) {
      await browser.close();
      throw error;
    }
  }

  /** Sends the pictures the page does not hold yet, so an unchanged map is transferred once. */
  private async sendImages(images: Record<string, ImageSpec>): Promise<void> {
    const keys = Object.keys(images);
    if (!keys.length) return;
    const missing = await this.page.evaluate((k) => (window as unknown as { openscene: { missing(k: string[]): string[] } }).openscene.missing(k), keys);
    if (!missing.length) return;
    await this.page.evaluate((i) => (window as unknown as { openscene: { load(i: Record<string, ImageSpec>): Promise<void> } }).openscene.load(i), Object.fromEntries(missing.map((k) => [k, images[k]!])) as never);
  }

  /** Draws one frame and returns it as a PNG. Several specs are averaged into one picture (motion blur); put the main one last. */
  async frame(spec: FrameSpec | FrameSpec[]): Promise<Buffer> {
    const list = Array.isArray(spec) ? spec : [spec];
    await this.sendImages(Object.assign({}, ...list.map((f) => f.images)));
    const frames = list.map(({ images: _, ...frame }) => frame);
    if (frames.length > 1) await this.page.evaluate((s) => (window as unknown as { openscene: { blur(s: FrameSpec[]): void } }).openscene.blur(s), frames as never);
    else await this.page.evaluate((s) => (window as unknown as { openscene: { render(s: FrameSpec): void } }).openscene.render(s), frames[0] as never);
    return Buffer.from(await this.page.screenshot({ type: "png", optimizeForSpeed: true }));
  }

  async close(): Promise<void> {
    await this.browser.close();
  }
}

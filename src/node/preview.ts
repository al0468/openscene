import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { createGzip } from "node:zlib";
import type { FrameSpec, ImageSpec, StageOptions } from "../core/spec.js";
import { runtimeBundle } from "../render/driver.js";
import { bundledFontCss } from "../render/fonts.js";
import { writeThenRename } from "../render/files.js";

export interface PreviewOptions {
  /** Moments per second kept in the file (default 15). Lower makes a smaller file. */
  fps?: number;
  /** Time range in seconds (default: the whole scene). */
  from?: number;
  to?: number;
}

/** Numbers are cut to 5 decimals: far below anything visible, and much smaller. */
const short = (_: string, v: unknown): unknown => (typeof v === "number" ? Math.round(v * 1e5) / 1e5 : v);

/**
 * One line of JSON per moment, gzipped while it is written so that long videos do not need one huge string.
 * An empty line repeats the moment before it.
 */
async function pack(count: number, frame: (i: number) => FrameSpec, images: Record<string, ImageSpec>): Promise<Buffer> {
  const gzip = createGzip();
  const chunks: Buffer[] = [];
  const done = new Promise<void>((resolve, reject) => {
    gzip.on("data", (d: Buffer) => chunks.push(d)).on("end", resolve).on("error", reject);
  });
  let previous = "";
  for (let i = 0; i < count; i++) {
    const spec = frame(i);
    Object.assign(images, spec.images);
    const line = JSON.stringify(spec.images ? { ...spec, images: Object.keys(spec.images) } : spec, short);
    gzip.write(`${line === previous ? "" : line}\n`);
    previous = line;
  }
  gzip.end(`${JSON.stringify(images)}\n`);
  await done;
  return Buffer.concat(chunks);
}

/** The page's own code. It is copied into the file as text, so it must not use anything from outside. */
async function player(data: string, options: StageOptions, fps: number, from: number): Promise<void> {
  const page = window as unknown as {
    openscene: { init(o: StageOptions): void; render(f: unknown): void; missing(k: string[]): string[]; load(i: Record<string, unknown>): Promise<void> };
    preview?: { frames: number; seek(i: number): Promise<void> };
  };
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  const lines = text.split("\n");
  lines.pop();
  const images = JSON.parse(lines.pop()!) as Record<string, unknown>;
  for (let i = 1; i < lines.length; i++) lines[i] ||= lines[i - 1]!;
  for (const weight of [400, 700]) await document.fonts.load(`${weight} 16px "OpenScene Mono"`, "aăâđêôơưπρ ắầấẩẫậ");
  page.openscene.init(options);

  const stage = document.body.lastElementChild as HTMLElement;
  const box = document.createElement("div");
  box.style.cssText = "overflow:hidden;position:relative";
  box.appendChild(stage);
  stage.style.transformOrigin = "0 0";
  const bar = document.createElement("div");
  bar.style.cssText = "display:flex;gap:8px;align-items:center;padding:10px;color:#fff;font:14px monospace";
  const button = document.createElement("button");
  button.style.cssText = "min-width:44px;height:36px;font-size:16px";
  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = "0";
  slider.max = String(lines.length - 1);
  slider.style.cssText = "flex:1;min-width:0";
  const clock = document.createElement("span");
  bar.append(button, slider, clock);
  document.body.append(box, bar);

  const fit = (): void => {
    const scale = Math.min(1, window.innerWidth / options.width, (window.innerHeight - 60) / options.height);
    stage.style.transform = `scale(${scale})`;
    box.style.width = `${options.width * scale}px`;
    box.style.height = `${options.height * scale}px`;
  };
  addEventListener("resize", fit);
  fit();

  let shown = "";
  let wanted = 0;
  let busy = false;
  const show = async (i: number): Promise<void> => {
    wanted = i;
    slider.value = String(i);
    clock.textContent = `${(from + i / fps).toFixed(1)}s`;
    if (busy) return;
    busy = true;
    while (lines[wanted] !== shown) {
      shown = lines[wanted]!;
      const frame = JSON.parse(shown) as { images?: string[] };
      const { images: keys, ...spec } = frame;
      if (keys) {
        const missing = page.openscene.missing(keys);
        if (missing.length) await page.openscene.load(Object.fromEntries(missing.map((k) => [k, images[k]])));
      }
      page.openscene.render(spec);
    }
    busy = false;
  };

  let playing = false;
  let started = 0;
  const pause = (): void => { playing = false; button.textContent = "▶"; };
  const tick = (now: number): void => {
    if (!playing) return;
    const i = Math.min(lines.length - 1, Math.floor(((now - started) / 1000) * fps));
    void show(i);
    if (i === lines.length - 1) pause();
    else requestAnimationFrame(tick);
  };
  button.onclick = () => {
    if (playing) return pause();
    const first = Number(slider.value) >= lines.length - 1 ? 0 : Number(slider.value);
    playing = true;
    button.textContent = "❚❚";
    started = performance.now() - (first / fps) * 1000;
    requestAnimationFrame(tick);
  };
  slider.oninput = () => { pause(); void show(Number(slider.value)); };
  pause();
  await show(0);
  page.preview = { frames: lines.length, seek: show };
}

/** Writes one self-contained HTML file that plays and scrubs the scene in a browser, without rendering video. */
export async function writePreview(output: string, frame: (time: number) => FrameSpec, stage: StageOptions, duration: number, { fps = 15, from = 0, to = duration }: PreviewOptions = {}): Promise<void> {
  if (!(fps > 0 && Number.isFinite(fps))) throw new RangeError(`exportPreview(): fps must be a positive number, got ${fps}`);
  if (!(from >= 0 && to > from && to <= duration + 1e-9)) throw new RangeError(`exportPreview(): need 0 <= from < to <= ${duration}, got ${from}..${to}`);
  const images: Record<string, ImageSpec> = {};
  const count = Math.max(1, Math.ceil((to - from) * fps - 1e-9));
  const data = (await pack(count, (i) => frame(from + i / fps), images)).toString("base64");
  const script = (code: string): string => `<script>${code.replace(/<\/script/gi, "<\\/script")}</script>`;
  const options = JSON.stringify({ ...stage, pixelRatio: 1 });
  const html = [
    "<!doctype html>",
    '<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OpenScene preview</title>',
    `<style>${bundledFontCss()}</style></head><body>`,
    script(await runtimeBundle()),
    // esbuild and friends may wrap named functions in a __name() helper, which the page does not have.
    script(`var __name = (f) => f; (${player.toString()})("${data}", ${options}, ${fps}, ${from});`),
    "</body></html>",
  ].join("\n");
  await mkdir(dirname(output), { recursive: true });
  await writeThenRename(output, (temporary) => writeFile(temporary, html));
}

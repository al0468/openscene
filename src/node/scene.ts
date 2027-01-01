import { writeFile, mkdir, rm, rename, readFile, mkdtemp } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Scene as CoreScene } from "../core/scene.js";
import type { FrameSpec } from "../core/spec.js";
import { FrameRenderer } from "../render/driver.js";
import { addAudio, checkTrack } from "../render/audio.js";
import { concatVideos, encodeFrames } from "../render/video.js";
import { toWav } from "./wav.js";
import { writePreview, type PreviewOptions } from "./preview.js";

/** Progress of a render, reported about every 10 frames. */
export interface RenderProgress {
  /** Frames drawn so far in the current file (the whole video, or one part). */
  frame: number;
  /** Frames in the current file. */
  frames: number;
  elapsedSeconds: number;
  /** Estimated seconds left for the current file; undefined at the first frame. */
  etaSeconds?: number;
  /** Number of the part being drawn (1-based) when rendering in parts. */
  part?: number;
}

/** Prints one progress line to stderr at most every 5 seconds. */
function printProgress(): (progress: RenderProgress) => void {
  let last = 0;
  return (p) => {
    const now = Date.now();
    if (p.frame < p.frames && now - last < 5000) return;
    last = now;
    const eta = p.etaSeconds === undefined ? "?" : `${Math.floor(p.etaSeconds / 60)}m${String(Math.round(p.etaSeconds % 60)).padStart(2, "0")}s`;
    console.error(`render${p.part ? ` part ${p.part}` : ""}: ${Math.round((p.frame / p.frames) * 100)}%  ${p.frame}/${p.frames} frames  left ${eta}`);
  };
}

/** The library's own version: a new one may draw differently. */
const VERSION = (JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")) as { version: string }).version;

/** Identifies what a picture shows. Images are named by their content hash, so their pixels need not be repeated. */
const drawnKey = (frames: FrameSpec[]): string => JSON.stringify(frames.map((f) => (f.images ? { ...f, images: Object.keys(f.images) } : f)));

/** A scene that can also write itself to files: video, pictures and sound. Needs Node, Chrome and ffmpeg. */
export class Scene extends CoreScene {
  /**
   * Saves only the sound effects as WAV, so they can be added to an already
   * rendered video with `addAudio()` without drawing any frame again.
   */
  async soundtrack(output: string): Promise<boolean> {
    const sound = this.mixedSound(Math.ceil(this.duration * this.fps) / this.fps);
    if (!sound) return false;
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, toWav(sound));
    return true;
  }

  /**
   * Saves an HTML page that plays and scrubs the scene in a browser: much quicker than rendering the video.
   * It has no sound and no motion blur.
   */
  async exportPreview(output: string, options: PreviewOptions = {}): Promise<void> {
    await writePreview(output, (time) => this.frameAt(time), this.stage(), this.duration, options);
  }

  /** Saves a single frame as a PNG. */
  async snapshot(time: number, output: string): Promise<void> {
    await mkdir(dirname(output), { recursive: true });
    const renderer = await FrameRenderer.open(this.stage());
    try {
      await writeFile(output, await renderer.frame(this.exposure(time)));
    } finally {
      await renderer.close();
    }
  }

  /** Fingerprint of everything drawn in the time range, to tell whether a saved part is still current. */
  private fingerprint(from: number, to: number): string {
    const hash = createHash("sha1").update(JSON.stringify([VERSION, this.fps, this.stage()]));
    const first = Math.round(from * this.fps);
    const last = Math.round(to * this.fps);
    let previous = "";
    for (let i = first; i < last; i++) {
      const key = drawnKey(this.exposure(i / this.fps));
      if (key !== previous) hash.update(key);
      previous = key;
    }
    return hash.digest("hex");
  }

  /**
   * Saves several moments as one picture (a contact sheet) with the time written on each, so a whole chapter can be checked
   * with one look instead of one image per moment. `times` are seconds; `columns` default 3; `thumbWidth` default 640 pixels.
   * Labels need a system TrueType font (DejaVu); without one the sheet is made without labels.
   */
  async contactSheet(times: number[], output: string, { columns = 3, thumbWidth = 640 }: { columns?: number; thumbWidth?: number } = {}): Promise<void> {
    if (!times.length) throw new RangeError("contactSheet(): give at least one time.");
    if (times.some((t) => !(t >= 0 && t <= this.duration + 1e-9))) throw new RangeError(`contactSheet(): every time must be between 0 and ${this.duration.toFixed(2)} s.`);
    await mkdir(dirname(output), { recursive: true });
    const directory = await mkdtemp(join(tmpdir(), "openscene-sheet-"));
    try {
      for (const [i, t] of times.entries()) await this.snapshot(Math.min(t, Math.max(0, this.duration - 1e-3)), join(directory, `f${String(i).padStart(3, "0")}.png`));
      const font = ["/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", "/usr/share/fonts/dejavu/DejaVuSansMono.ttf", "/System/Library/Fonts/Menlo.ttc"].find((f) => existsSync(f));
      const w = Math.max(2, Math.round(thumbWidth / 2) * 2);
      const rows = Math.ceil(times.length / columns);
      const labels = font ? times.map((t, i) => `drawtext=fontfile=${font}:text='${t.toFixed(1)}s':x=12:y=10:fontsize=${Math.round(w / 22)}:fontcolor=yellow:box=1:boxcolor=black@0.6:enable='eq(n\\,${i})'`) : [];
      const filter = [`scale=${w}:-2`, ...labels, `tile=${columns}x${rows}:padding=4:color=#222222`].join(",");
      await new Promise<void>((done, fail) => {
        const child = spawn("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "1", "-i", join(directory, "f%03d.png"), "-vf", filter, "-frames:v", "1", output], { stdio: ["ignore", "ignore", "pipe"] });
        let err = "";
        child.stderr.on("data", (d) => (err += d));
        child.on("error", () => fail(new Error('"ffmpeg" was not found on PATH.')));
        child.on("close", (code) => (code === 0 ? done() : fail(new Error(`ffmpeg could not build the contact sheet: ${err}`))));
      });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  /**
   * Renders the picture only (no sound) for the time range `from`..`to` (seconds) into one file.
   * Render a long video in parts with this, then join the parts with `concatVideos`, so an interruption costs one part, not everything.
   */
  async renderSilent(output: string, from = 0, to = this.duration, onProgress?: (progress: RenderProgress) => void): Promise<void> {
    if (this.duration <= 0) throw new Error("The scene has no duration: call play() or wait() first.");
    await mkdir(dirname(output), { recursive: true });
    const first = Math.round(from * this.fps);
    const frames = Math.max(1, Math.round(to * this.fps) - first);
    const renderer = await FrameRenderer.open(this.stage());
    try {
      // Still sections (no change in the data) reuse the previous picture instead of drawing it again.
      let lastKey = "";
      let lastPng: Buffer | undefined;
      const started = Date.now();
      await encodeFrames(frames, this.fps, async (i) => {
        if (onProgress && (i % 10 === 0 || i === frames - 1)) {
          const elapsed = (Date.now() - started) / 1000;
          onProgress({ frame: i + 1, frames, elapsedSeconds: elapsed, etaSeconds: i > 0 ? (elapsed / i) * (frames - i - 1) : undefined });
        }
        const spec = this.exposure((first + i) / this.fps);
        const key = drawnKey(spec);
        if (key !== lastKey || !lastPng) {
          lastPng = await renderer.frame(spec);
          lastKey = key;
        }
        return lastPng;
      }, output);
    } finally {
      await renderer.close();
    }
  }

  /**
   * Renders the MP4 video.
   * With `partSeconds` the picture is rendered in parts of that length into `<output>.parts/`; parts that already exist are
   * skipped, so after an interruption the same call carries on where it stopped. Delete the folder to start over.
   * `share: [k, n]` (with `partSeconds`) renders only the parts whose number leaves remainder `k` when divided by `n` and then
   * stops, so `n` processes can work at the same time; a last normal call joins the parts into the video.
   * Each part remembers a fingerprint of the frames it was drawn from: a part whose content changed in the script is drawn again,
   * the others are reused. With `keepParts: true` the parts stay after joining, so a small edit later re-renders only the parts it touches.
   */
  async render(output: string, { partSeconds, share, keepParts = false, progress }: { partSeconds?: number; share?: [number, number]; keepParts?: boolean; progress?: boolean | ((progress: RenderProgress) => void) } = {}): Promise<void> {
    const report = progress === true || (progress === undefined && process.env.OPENSCENE_PROGRESS === "1") ? printProgress() : progress || undefined;
    if (this.duration <= 0) throw new Error("The scene has no duration: call play() or wait() first.");
    if (share) {
      const [k, n] = share;
      if (!(partSeconds && partSeconds > 0)) throw new RangeError("render(): share needs partSeconds, otherwise every process would write the same file.");
      if (!(Number.isInteger(k) && Number.isInteger(n) && k >= 0 && k < n)) throw new RangeError(`render(): share must be [k, n] with 0 <= k < n, got [${k}, ${n}]`);
    }
    await mkdir(dirname(output), { recursive: true });
    const hasEffects = this.hasEffects();
    const silent = hasEffects || this.tracks.length ? `${output}.silent.mp4` : output;
    for (const track of this.tracks) await checkTrack(track);

    if (partSeconds && partSeconds > 0) {
      const directory = `${output}.parts`;
      await mkdir(directory, { recursive: true });
      const files: string[] = [];
      for (let from = 0, n = 0; from < this.duration - 1e-9; from += partSeconds, n++) {
        const file = join(directory, `part-${String(n).padStart(3, "0")}.mp4`);
        if (share && n % share[1] !== share[0]) continue;
        const to = Math.min(this.duration, from + partSeconds);
        const fingerprint = this.fingerprint(from, to);
        const stamp = `${file}.hash`;
        const current = existsSync(file) && existsSync(stamp) ? (await readFile(stamp, "utf8")).trim() : undefined;
        // A part from an older version of this library has no fingerprint: it is trusted once, to keep resuming working.
        if (!existsSync(file) || (current !== undefined && current !== fingerprint)) {
          const partial = `${file}.tmp.mp4`;
          await this.renderSilent(partial, from, to, report && ((p) => report({ ...p, part: n + 1 })));
          await rename(partial, file);
          await writeFile(stamp, fingerprint);
        } else if (current === undefined) {
          await writeFile(stamp, fingerprint);
        }
        files.push(file);
      }
      if (share) return;
      await concatVideos(files, silent);
      if (!keepParts) await rm(directory, { recursive: true, force: true });
    } else {
      await this.renderSilent(silent, 0, this.duration, report);
    }
    if (silent === output) return;

    const effects = `${output}.sfx.wav`;
    try {
      const tracks = [...this.tracks];
      if (await this.soundtrack(effects)) tracks.push({ path: effects, fadeIn: 0, fadeOut: 0 });
      await addAudio(silent, tracks, output);
    } finally {
      await rm(silent, { force: true });
      await rm(effects, { force: true });
    }
  }
}

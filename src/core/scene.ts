import { writeFile, mkdir, rm, rename } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { readFile, mkdtemp } from "node:fs/promises";
import { dirname, join } from "node:path";
import { FONT, themed, type Theme } from "../render/style.js";
import { compileObjects } from "../render/compile.js";
import { FrameRenderer } from "../render/driver.js";
import type { CaptionSpec, EnvironmentSpec, FrameSpec, PostSpec, StageOptions } from "../render/spec.js";
import { addAudio, checkTrack, type AudioTrack } from "../render/audio.js";
import { concatVideos, encodeFrames } from "../render/video.js";
import { create, fadeOut, type Animation } from "./animation.js";
import { mixSounds, soundWarnings, type SoundCue, type SoundOptions } from "../audio/mix.js";
import { canonicalSound, SOUND_NAMES, toWav, type SoundName } from "../audio/synth.js";
import { Camera, type CameraState } from "./camera.js";
import type { SceneObject } from "./object.js";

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

export interface SceneOptions {
  width?: number;
  height?: number;
  fps?: number;
  background?: string;
  /** "mono" (default): black background, white lines. */
  theme?: Theme;
  /** Glow strength (default 0 = off). */
  glow?: number;
  /** Output resolution multiplier, e.g. 1.5 for 1920×1080. */
  pixelRatio?: number;
  /** Characters typed per second in titles and captions. */
  typingSpeed?: number;
  /** Keyboard clicks while text is typed: true, or a volume (default: off). */
  typingSound?: boolean | number;
  /**
   * Sounds to silence everywhere in this scene, by name (`"tick"`, `"ping"`...), or `"typing"` for the keyboard clicks.
   * Handy to remove one annoying sound without editing every place that asks for it.
   */
  mute?: (SoundName | "typing")[];
  /** Distance from the caption to the bottom edge. */
  captionMargin?: number;
  /** Font size of captions and of titles, in design pixels (defaults 23 and 32; raise them for tall 1080×1920 videos). */
  captionSize?: number;
  titleSize?: number;
  camera?: Partial<CameraState>;
  /** Anti-aliasing samples (default 4). Use 2 or 0 to render much faster without a GPU. */
  samples?: number;
}

interface Caption {
  text: string;
  start: number;
  end: number;
  position: "title" | "bottom";
  color: string;
}

/** The library's own version: a new one may draw differently. */
const VERSION = (JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")) as { version: string }).version;

/** Identifies what a picture shows. Images are named by their content hash, so their pixels need not be repeated. */
const drawnKey = (frames: FrameSpec[]): string => JSON.stringify(frames.map((f) => (f.images ? { ...f, images: Object.keys(f.images) } : f)));

export class Scene {
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  private readonly background: string;
  private readonly baseCamera: CameraState;
  private readonly theme: Theme;
  private readonly glow: number;
  private readonly pixelRatio: number;
  private readonly typingSpeed: number;
  private readonly captionMargin: number;
  private readonly captionSize: number;
  private readonly titleSize: number;
  private readonly objects = new Map<SceneObject, { from: number; until: number }>();
  private readonly overlays: ((time: number) => string)[] = [];
  private readonly timeline: { start: number; animation: Animation }[] = [];
  private readonly captions: Caption[] = [];
  private readonly tracks: AudioTrack[] = [];
  private readonly cues: SoundCue[] = [];
  private readonly keyVolume: number;
  private readonly muted: ReadonlySet<string>;
  private cursor = 0;
  private environmentAt?: (time: number) => EnvironmentSpec;
  private postAt?: (time: number) => PostSpec;
  private blur?: { samples: (time: number) => number; shutter: number };
  private readonly samples?: number;

  constructor(options: SceneOptions = {}) {
    for (const key of ["width", "height", "fps", "pixelRatio"] as const) {
      const value = options[key];
      if (value !== undefined && !(value > 0 && Number.isFinite(value))) throw new RangeError(`new Scene(): ${key} must be a positive number, got ${value}`);
    }
    this.width = options.width ?? 1280;
    this.height = options.height ?? 720;
    this.fps = options.fps ?? 30;
    this.theme = options.theme ?? "mono";
    this.background = options.background ?? (this.theme === "mono" ? "#000000" : "#0f172a");
    this.glow = options.glow ?? 0;
    this.pixelRatio = options.pixelRatio ?? 1;
    this.typingSpeed = options.typingSpeed ?? 30;
    this.captionMargin = options.captionMargin ?? 32;
    this.captionSize = options.captionSize ?? 23;
    this.titleSize = options.titleSize ?? 32;
    this.samples = options.samples;
    this.muted = new Set(options.mute ?? []);
    for (const name of this.muted) if (name !== "typing" && !SOUND_NAMES.includes(name as SoundName)) throw new Error(`mute: unknown sound "${name}". Available: ${SOUND_NAMES.join(", ")}, typing`);
    this.keyVolume = this.muted.has("typing") ? 0 : options.typingSound === true ? 1 : options.typingSound || 0;
    this.baseCamera = { azimuth: 25, elevation: 20, scale: 100, target: [0, 0, 0], ...options.camera };
  }

  get duration(): number {
    return this.cursor;
  }

  /** Shows objects at the current time. */
  add(...objects: SceneObject[]): this {
    for (const o of objects) if (!this.objects.has(o)) this.objects.set(o, { from: this.cursor, until: Infinity });
    return this;
  }

  /** Runs animations in parallel. */
  play(...animations: Animation[]): this {
    for (const animation of animations) {
      if (animation.introduces) this.add(animation.introduces);
      this.timeline.push({ start: this.cursor, animation });
    }
    this.cursor += Math.max(0, ...animations.map((a) => a.duration));
    return this;
  }

  /** Runs an animation from the current time without advancing it (background). */
  start(animation: Animation): this {
    if (animation.introduces) this.add(animation.introduces);
    this.timeline.push({ start: this.cursor, animation });
    return this;
  }

  /**
   * Moves the script clock to an absolute time (seconds), so the next commands start there.
   * The clock only goes forward: asking for a time that has already passed does nothing and prints a warning,
   * because the commands after it would start later than you wrote. Use `schedule()` to write events in any order.
   */
  at(time: number): this {
    if (!Number.isFinite(time) || time < 0) throw new RangeError(`at(): time must be a non-negative number, got ${time}`);
    if (time < this.cursor - 1e-6) {
      console.warn(`openscene: at(${time}) is before the script clock (${this.cursor.toFixed(2)}s); the commands after it start at ${this.cursor.toFixed(2)}s. Put them in time order, or use schedule().`);
      return this;
    }
    this.cursor = time;
    return this;
  }

  wait(seconds = 1): this {
    // A tiny negative value is only rounding, e.g. from wait(target - duration).
    if (!(seconds >= -1e-6 && Number.isFinite(seconds))) throw new RangeError(`wait(): seconds must be a non-negative number, got ${seconds}`);
    this.cursor += Math.max(0, seconds);
    return this;
  }

  /** Time needed to type a piece of text. */
  typingTime(text: string): number {
    return Array.from(text.normalize("NFC")).length / this.typingSpeed;
  }

  /** Fades out and removes all objects, titles and captions on screen. */
  clear(duration = 0.6, ...also: Animation[]): this {
    const active = [...this.objects].filter(([, life]) => life.until === Infinity);
    this.play(...active.map(([o]) => fadeOut(o, duration)), ...also);
    for (const [, life] of active) life.until = this.cursor;
    for (const c of this.captions) if (c.end === Infinity) c.end = this.cursor;
    return this;
  }

  /** Sky, lights, shadows and depth of field as a function of time. */
  environment(at: (time: number) => EnvironmentSpec): this {
    this.environmentAt = at;
    return this;
  }

  /** Full-frame finishing (flash, impact frame, zoom blur, color fringing) as a function of time. */
  post(at: (time: number) => PostSpec): this {
    this.postAt = at;
    return this;
  }

  /**
   * True motion blur: `samples(time)` moments inside the open shutter are drawn and averaged (1 = sharp).
   * `shutter` is the fraction of a frame it stays open. Keep cuts on frame boundaries so two shots never mix.
   */
  motionBlur(samples: (time: number) => number, { shutter = 0.5 }: { shutter?: number } = {}): this {
    if (!(shutter >= 0 && shutter <= 1)) throw new RangeError("motionBlur shutter must be between 0 and 1");
    this.blur = { samples, shutter };
    return this;
  }

  /** The frame(s) to average for the picture at `time`; the main one is last. */
  private exposure(time: number): FrameSpec[] {
    const count = this.blur ? Math.max(1, Math.min(16, Math.round(this.blur.samples(time)))) : 1;
    return Array.from({ length: count }, (_, i) => this.frameAt(time + (this.blur ? (this.blur.shutter / this.fps) * ((count - 1 - i) / count) : 0)));
  }

  /** SVG layer in screen coordinates (timeline bar, logo...), never blurred. */
  overlay(draw: (time: number) => string, window: { from?: number; to?: number } = {}): this {
    const { from = 0, to = Infinity } = window;
    this.overlays.push(from === 0 && to === Infinity ? draw : (time) => (time >= from && time < to ? draw(time) : ""));
    return this;
  }

  /**
   * When each overlay actually draws something, as `[from, to]` second ranges (sampled every `step` seconds).
   * Use it to catch an overlay that stays on screen after its scene ended: print it and compare with your chapters.
   */
  overlayRanges(step = 0.5): [number, number][][] {
    return this.overlays.map((draw) => {
      const ranges: [number, number][] = [];
      let open: number | undefined;
      for (let t = 0; t < this.cursor + 1e-9; t += step) {
        const on = draw(Math.min(t, this.cursor)).trim() !== "";
        if (on && open === undefined) open = t;
        if (!on && open !== undefined) {
          ranges.push([open, t]);
          open = undefined;
        }
      }
      if (open !== undefined) ranges.push([open, this.cursor]);
      return ranges;
    });
  }

  /**
   * Adds background music or a sound effect. Without `start`,
   * the audio begins at the current time of the script.
   */
  audio(path: string, options: Omit<AudioTrack, "path"> = {}): this {
    this.tracks.push({ start: this.cursor, ...options, path });
    return this;
  }

  /** Plays a built-in sound effect from the current time. */
  sfx(name: SoundName, options: SoundOptions & { start?: number } = {}): this {
    if (!SOUND_NAMES.includes(name)) throw new Error(`Unknown sound "${name}". Available: ${SOUND_NAMES.join(", ")}`);
    this.cues.push({ start: this.cursor, ...options, name });
    return this;
  }

  /** Draws an object stroke by stroke with a quiet pencil sound. */
  draw(object: SceneObject, duration = 1, options: { sound?: SoundName; volume?: number } = {}): this {
    this.sfx(options.sound ?? "pencil", { duration, volume: options.volume ?? 0.4 });
    return this.play(create(object, duration));
  }

  /** Times (seconds) at which a character gets typed. */
  private keystrokes(): number[] {
    const times: number[] = [];
    for (const c of this.captions) {
      Array.from(c.text.normalize("NFC").replace(/\n/g, "")).forEach((char, i) => {
        const t = c.start + (i + 1) / this.typingSpeed;
        if (char !== " " && t < c.end) times.push(t);
      });
    }
    const camera = new Camera(this.baseCamera, this.width, this.height);
    for (const { start, animation } of this.timeline) {
      if (!animation.typing) continue;
      for (const prim of animation.typing.primitives(camera)) {
        if (prim.kind !== "label") continue;
        const chars = Array.from(prim.text.normalize("NFC"));
        chars.forEach((char, i) => {
          if (char !== " ") times.push(start + ((i + 1) / chars.length) * animation.duration);
        });
      }
    }
    return times;
  }

  private isMuted(name: SoundName): boolean {
    return [...this.muted].some((m) => m !== "typing" && canonicalSound(m as SoundName) === canonicalSound(name));
  }

  private hasEffects(): boolean {
    const attached = [...this.objects.keys()].flatMap((o) => o.sounds);
    return this.keyVolume > 0 || [...this.cues, ...attached].some((cue) => !this.isMuted(cue.name));
  }

  /** All sound effects as a WAV file, or undefined when the scene has none. */
  private effects(total: number): Buffer | undefined {
    const attached = [...this.objects].flatMap(([object, life]) =>
      object.sounds.map((sound): SoundCue => ({
        ...sound,
        start: life.from,
        duration: Math.min(sound.duration ?? Infinity, Math.min(life.until, total) - life.from),
      })),
    );
    const cues = [...this.cues, ...attached].filter((cue) => !this.isMuted(cue.name));
    if (!cues.length && !this.keyVolume) return undefined;
    for (const warning of soundWarnings(total, cues)) console.warn(`openscene: ${warning}`);
    return toWav(mixSounds(total, cues, this.keyVolume ? this.keystrokes() : [], this.keyVolume));
  }

  /**
   * Saves only the sound effects as WAV, so they can be added to an already
   * rendered video with `addAudio()` without drawing any frame again.
   */
  async soundtrack(output: string): Promise<boolean> {
    const wav = this.effects(Math.ceil(this.cursor * this.fps) / this.fps);
    if (!wav) return false;
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, wav);
    return true;
  }

  /** Title at the top, kept until the next title. */
  title(text: string, color = "#f8fafc"): this {
    return this.say(text, "title", color);
  }

  /** Caption or formula at the bottom, kept until the next one. */
  caption(text: string, color = "#fde68a"): this {
    return this.say(text, "bottom", color);
  }

  private say(text: string, position: Caption["position"], color: string): this {
    for (const c of this.captions) {
      if (c.position === position && c.end === Infinity) c.end = this.cursor;
    }
    this.captions.push({ text, position, color, start: this.cursor, end: Infinity });
    return this;
  }

  /** Everything needed to draw the frame at `time` (seconds), as plain data. */
  frameAt(time: number): FrameSpec {
    const state: CameraState = { ...this.baseCamera };
    for (const o of this.objects.keys()) o.reset();
    for (const { start, animation } of this.timeline) {
      if (time >= start) {
        const p = animation.duration === 0 ? 1 : Math.min(1, (time - start) / animation.duration);
        animation.apply(p, state);
      }
    }
    const visible = [...this.objects]
      .filter(([, life]) => time >= life.from && time < life.until)
      .map(([o]) => o);
    const camera = new Camera(state, this.width, this.height);
    const { nodes, texts, svg, images } = compileObjects(visible, camera, this.theme);
    return {
      nodes,
      texts,
      ...(Object.keys(images).length && { images }),
      captions: this.captions.filter((c) => time >= c.start && time < c.end).map((c) => this.typed(c, time)),
      camera: camera.toSpec(),
      overlay: svg + this.overlays.map((draw) => draw(time)).join(""),
      blur: state.blur ?? 0,
      ...(this.environmentAt && { environment: this.environmentAt(time) }),
      ...(this.postAt && { post: this.postAt(time) }),
    };
  }

  private stage(): StageOptions {
    return { width: this.width, height: this.height, pixelRatio: this.pixelRatio, background: this.background, glow: this.glow, font: FONT, samples: this.samples };
  }

  /** Text that appears as if typed, with a blinking cursor. */
  private typed(c: Caption, time: number): CaptionSpec {
    const lines = c.text.normalize("NFC").split("\n").map((line) => Array.from(line));
    const size = c.position === "title" ? this.titleSize : this.captionSize;
    const top = c.position === "title" ? 58 * (this.titleSize / 32) : this.height - this.captionMargin - (lines.length - 1) * size * 1.6;
    let budget = Math.floor((time - c.start) * this.typingSpeed);
    const total = lines.reduce((s, l) => s + l.length, 0);
    const typing = budget < total;
    const caretOn = typing || Math.floor((time - c.start) * 2) % 2 === 0;
    const shownLines: string[] = [];
    let caret: CaptionSpec["caret"];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      const shown = Math.min(line.length, budget);
      shownLines.push(line.slice(0, shown).join(""));
      budget -= shown;
      if (shown < line.length || i === lines.length - 1) {
        // The title cursor disappears once typed, so two cursors never show at once.
        if (caretOn && (typing || c.position === "bottom")) caret = { line: i, column: shown };
        break;
      }
    }
    return { lines: shownLines, columns: lines.slice(0, shownLines.length).map((l) => l.length), position: c.position, color: themed(c.color, this.theme), size, top, caret };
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
    if (times.some((t) => !(t >= 0 && t <= this.cursor + 1e-9))) throw new RangeError(`contactSheet(): every time must be between 0 and ${this.cursor.toFixed(2)} s.`);
    await mkdir(dirname(output), { recursive: true });
    const directory = await mkdtemp(join(tmpdir(), "openscene-sheet-"));
    try {
      for (const [i, t] of times.entries()) await this.snapshot(Math.min(t, Math.max(0, this.cursor - 1e-3)), join(directory, `f${String(i).padStart(3, "0")}.png`));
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
  async renderSilent(output: string, from = 0, to = this.cursor, onProgress?: (progress: RenderProgress) => void): Promise<void> {
    if (this.cursor <= 0) throw new Error("The scene has no duration: call play() or wait() first.");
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
    if (this.cursor <= 0) throw new Error("The scene has no duration: call play() or wait() first.");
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
      for (let from = 0, n = 0; from < this.cursor - 1e-9; from += partSeconds, n++) {
        const file = join(directory, `part-${String(n).padStart(3, "0")}.mp4`);
        if (share && n % share[1] !== share[0]) continue;
        const to = Math.min(this.cursor, from + partSeconds);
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
      await this.renderSilent(silent, 0, this.cursor, report);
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

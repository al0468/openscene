import { spawn } from "node:child_process";
import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { writeThenRename } from "./files.js";

export interface AudioTrack {
  /** Audio file (mp3, wav, m4a, ogg, flac...). */
  path: string;
  /** When playback starts in the video (seconds). */
  start?: number;
  /** Seconds to skip at the beginning of the audio file. */
  offset?: number;
  /** 1 = original volume. */
  volume?: number;
  fadeIn?: number;
  fadeOut?: number;
  /** Repeat if the music is shorter than the video. */
  loop?: boolean;
  /**
   * Volume over the video's time: `[seconds, volume]` keys, linear in between, held before the first and after the last key.
   * It multiplies `volume`, so one continuous track can swell around a logo and drop back, with no restart.
   */
  envelope?: [number, number][];
}

/** ffmpeg `volume` expression (evaluated per frame) for envelope keys; undefined when there are none. */
export function envelopeExpression(envelope: [number, number][] | undefined): string | undefined {
  if (!envelope?.length) return undefined;
  const keys = [...envelope].sort((a, b) => a[0] - b[0]);
  for (const [t, v] of keys) {
    if (!(t >= 0 && Number.isFinite(t)) || !(v >= 0 && Number.isFinite(v))) throw new RangeError(`Invalid envelope key [${t}, ${v}]: time and volume must be non-negative numbers.`);
  }
  let expression = String(keys[keys.length - 1][1]);
  for (let i = keys.length - 1; i > 0; i--) {
    const [t0, v0] = keys[i - 1];
    const [t1, v1] = keys[i];
    const segment = t1 === t0 ? String(v1) : `${v0}+(${v1}-${v0})*(t-${t0})/${t1 - t0}`;
    expression = `if(lt(t,${t1}),${segment},${expression})`;
  }
  return `if(lt(t,${keys[0][0]}),${keys[0][1]},${expression})`;
}

function run(tool: "ffmpeg" | "ffprobe", args: string[]): Promise<string> {
  return new Promise((done, fail) => {
    const child = spawn(tool, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.on("error", () => fail(new Error(`"${tool}" was not found on PATH.`)));
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", (code) => (code === 0 ? done(out) : fail(new Error(`${tool} failed: ${err}`))));
  });
}

async function durationOf(path: string, stream: "a" | "v"): Promise<number> {
  const out = await run("ffprobe", [
    "-v", "error", "-select_streams", `${stream}:0`,
    "-show_entries", "stream=codec_type:format=duration", "-of", "json", path,
  ]);
  const info = JSON.parse(out) as { streams?: unknown[]; format?: { duration?: string } };
  const seconds = Number(info.format?.duration);
  if (!info.streams?.length || !(seconds > 0)) {
    throw new Error(`"${path}" has no valid ${stream === "a" ? "audio" : "video"} stream.`);
  }
  return seconds;
}

/** Check early, so that errors surface before the frames are rendered. */
export async function checkTrack(track: AudioTrack): Promise<number> {
  for (const key of ["start", "offset", "volume", "fadeIn", "fadeOut"] as const) {
    const value = track[key];
    if (value !== undefined && !(value >= 0 && Number.isFinite(value))) {
      throw new RangeError(`${key} must be a non-negative number, got ${value}`);
    }
  }
  await access(track.path).catch(() => {
    throw new Error(`Audio file not found: ${track.path}`);
  });
  const seconds = await durationOf(track.path, "a");
  if ((track.offset ?? 0) >= seconds) throw new RangeError(`offset is beyond the end of ${track.path}`);
  return seconds;
}

/**
 * Adds audio to an existing video. The picture is copied untouched (no re-render)
 * and the video length is kept. Any existing audio in the video is replaced, unless `keepOriginal` is true:
 * then the tracks (music) are mixed under the sound the video already has (effects).
 */
export async function addAudio(video: string, tracks: AudioTrack[], output: string, { keepOriginal = false }: { keepOriginal?: boolean } = {}): Promise<void> {
  if (!tracks.length) throw new Error("At least one audio track is required.");
  if (resolve(video) === resolve(output)) throw new Error("The output must be different from the source video.");
  const total = await durationOf(video, "v");

  const inputs: string[] = [];
  const chains: string[] = [];
  for (const [i, track] of tracks.entries()) {
    const { start = 0, offset = 0, volume = 1, fadeIn = 1.5, fadeOut = 3, loop = false } = track;
    const source = await checkTrack(track);
    if (start >= total) throw new RangeError(`start (${start}s) is after the video ends (${total}s)`);
    const length = loop ? total - start : Math.min(total - start, source - offset);
    if (loop) inputs.push("-stream_loop", "-1");
    inputs.push("-ss", String(offset), "-i", track.path);
    const filters = [`atrim=duration=${length}`, "asetpts=PTS-STARTPTS", `volume=${volume}`];
    if (fadeIn > 0) filters.push(`afade=t=in:d=${Math.min(fadeIn, length)}`);
    if (fadeOut > 0) {
      const d = Math.min(fadeOut, length);
      filters.push(`afade=t=out:st=${length - d}:d=${d}`);
    }
    filters.push("aresample=48000", "aformat=channel_layouts=stereo");
    if (start > 0) filters.push(`adelay=${Math.round(start * 1000)}:all=1`);
    const gain = envelopeExpression(track.envelope);
    if (gain) filters.push(`volume='${gain}':eval=frame`);
    chains.push(`[${i + 1}:a]${filters.join(",")}[a${i}]`);
  }
  let mix = tracks.map((_, i) => `[a${i}]`).join("");
  let count = tracks.length;
  if (keepOriginal) {
    const hasAudio = await durationOf(video, "a").then(() => true, () => false);
    if (hasAudio) {
      chains.push("[0:a]aresample=48000,aformat=channel_layouts=stereo[orig]");
      mix += "[orig]";
      count += 1;
    }
  }
  chains.push(`${mix}amix=inputs=${count}:duration=longest:normalize=0,alimiter=limit=0.95:level=disabled,apad[out]`);

  await writeThenRename(output, async (temporary) => void (await run("ffmpeg", [
    "-y", "-loglevel", "error", "-i", video, ...inputs,
    "-filter_complex", chains.join(";"),
    "-map", "0:v:0", "-map", "[out]",
    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
    "-t", String(total), "-movflags", "+faststart", temporary,
  ])));
}

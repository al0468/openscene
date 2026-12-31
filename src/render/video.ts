import { spawn } from "node:child_process";
import { once } from "node:events";
import { rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { writeThenRename } from "./files.js";

const missing = (tool: string) =>
  new Error(`"${tool}" was not found. Install it and make sure it is on PATH (see README).`);

/**
 * Encodes frames into an MP4. `frame(i)` returns a PNG for frame `i`; identical consecutive frames
 * can return the same buffer (the caller decides).
 */
export async function encodeFrames(
  frameCount: number,
  fps: number,
  frame: (index: number) => Promise<Buffer>,
  output: string,
): Promise<void> {
  await writeThenRename(output, (temporary) => encode(frameCount, fps, frame, temporary));
}

async function encode(frameCount: number, fps: number, frame: (index: number) => Promise<Buffer>, output: string): Promise<void> {
  const ffmpeg = spawn(
    "ffmpeg",
    ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-i", "-",
     "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", output],
    { stdio: ["pipe", "ignore", "pipe"] },
  );
  let err = "";
  let failure: Error | undefined;
  ffmpeg.on("error", () => (failure = missing("ffmpeg")));
  ffmpeg.stdin.on("error", () => {});
  ffmpeg.stderr.on("data", (d) => (err += d));
  const closed = new Promise<number | null>((done) => ffmpeg.on("close", done));
  try {
    for (let i = 0; i < frameCount && !failure && ffmpeg.exitCode === null; i++) {
      const png = await frame(i);
      if (!ffmpeg.stdin.write(png)) await Promise.race([once(ffmpeg.stdin, "drain"), closed]);
    }
  } catch (error) {
    // Stop ffmpeg and wait for it, so that the unfinished file can be removed.
    ffmpeg.kill("SIGKILL");
    await closed;
    throw error;
  }
  ffmpeg.stdin.end();
  const code = await closed;
  if (failure) throw failure;
  if (code !== 0) throw new Error(`ffmpeg failed: ${err}`);
}

/** Joins videos with the same resolution and fps without re-encoding. */
export async function concatVideos(files: string[], output: string): Promise<void> {
  const list = `${output}.txt`;
  const quote = (f: string) => `file '${resolve(f).replace(/'/g, "'\\''")}'`;
  await writeFile(list, files.map(quote).join("\n"));
  try {
    await writeThenRename(output, (temporary) => new Promise<void>((done, fail) => {
      const child = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list,
        "-c", "copy", "-movflags", "+faststart", temporary], { stdio: "inherit" });
      child.on("error", () => fail(missing("ffmpeg")));
      child.on("close", (code) => (code === 0 ? done() : fail(new Error("ffmpeg could not join the videos"))));
    }));
  } finally {
    await rm(list, { force: true });
  }
}

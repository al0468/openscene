import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Scene, cube, addAudio } from "../src/index.js";

const probe = (file: string, entry: string) =>
  execFileSync("ffprobe", ["-v", "error", "-show_entries", entry, "-of", "csv=p=0", file]).toString().trim();
const videoHash = (file: string) =>
  execFileSync("ffmpeg", ["-v", "error", "-i", file, "-map", "0:v", "-c", "copy", "-f", "md5", "-"]).toString();

test("adds audio and keeps the picture and length", async () => {
  const dir = mkdtempSync(join(tmpdir(), "openscene-"));
  try {
    const tone = join(dir, "am thanh.wav");
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=0.5", tone]);

    const scene = new Scene({ width: 160, height: 90, fps: 10 });
    scene.add(cube(1));
    scene.wait(2);
    const silent = join(dir, "silent.mp4");
    await scene.render(silent);

    const mixed = join(dir, "mixed.mp4");
    await addAudio(silent, [{ path: tone, loop: true }, { path: tone, start: 1 }], mixed);
    assert.equal(videoHash(mixed), videoHash(silent));
    assert.match(probe(mixed, "stream=codec_type"), /audio/);
    assert.ok(Math.abs(Number(probe(mixed, "format=duration")) - 2) < 0.1);

    scene.audio(tone, { start: 0 });
    const direct = join(dir, "direct.mp4");
    await scene.render(direct);
    assert.match(probe(direct, "stream=codec_type"), /audio/);
    assert.equal(existsSync(`${direct}.silent.mp4`), false);

    await assert.rejects(addAudio(silent, [{ path: join(dir, "none.mp3") }], mixed), /not found/);
    await assert.rejects(addAudio(silent, [{ path: tone }], silent), /must be different/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

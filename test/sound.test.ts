import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Scene, cube, label, typeIn, withSound, synthesize, SOUND_NAMES, SAMPLE_RATE, type SoundName } from "../src/index.js";
import { mixSounds, soundWarnings } from "../src/audio/mix.js";

const peak = (data: ArrayLike<number>, from = 0, to = data.length) => {
  let max = 0;
  for (let i = from; i < to; i++) max = Math.max(max, Math.abs(data[i]!));
  return max;
};

test("every sound is audible, finite, within range and repeatable", () => {
  for (const name of SOUND_NAMES) {
    const data = synthesize(name, 2, 3);
    assert.ok(data.every(Number.isFinite), `${name} has invalid samples`);
    assert.ok(peak(data) > 0.05 && peak(data) <= 1, `${name} peak ${peak(data)}`);
    assert.deepEqual(synthesize(name, 2, 3), data);
  }
  assert.throws(() => synthesize("nope" as never), /Unknown sound/);
});

test("typing clicks and attached sounds follow the timeline", async () => {
  const dir = mkdtempSync(join(tmpdir(), "openscene-"));
  const read = async (scene: Scene) => {
    const file = join(dir, "fx.wav");
    assert.equal(await scene.soundtrack(file), true);
    const wav = readFileSync(file);
    const samples = Array.from({ length: (wav.length - 44) / 2 }, (_, i) => wav.readInt16LE(44 + i * 2) / 32767);
    return (a: number, b: number) => peak(samples, Math.round(a * SAMPLE_RATE), Math.round(b * SAMPLE_RATE));
  };
  try {
    const typing = new Scene({ typingSound: true, typingSpeed: 10 });
    typing.wait(1).caption("abcde").wait(2);
    typing.play(typeIn(label([0, 0, 0], "xyz"), 1)).wait(1);
    let loud = await read(typing);
    assert.equal(loud(0, 1), 0);
    assert.ok(loud(1.1, 1.6) > 0.05);
    assert.equal(loud(2, 3), 0);
    assert.ok(loud(3.3, 4.1) > 0.05);

    const attached = new Scene();
    attached.wait(1).add(withSound(cube(1), "stream"));
    attached.wait(2).clear(0.5).wait(1);
    loud = await read(attached);
    assert.equal(loud(0, 1), 0);
    assert.ok(loud(2, 3) > 0.05);
    assert.equal(loud(3.6, 4.4), 0);

    assert.equal(await new Scene().wait(1).soundtrack(join(dir, "none.wav")), false);

    const video = new Scene({ width: 160, height: 90, fps: 10 });
    video.sfx("ping").wait(1);
    const out = join(dir, "v.mp4");
    await video.render(out);
    const streams = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", out]);
    assert.match(streams.toString(), /audio/);
    assert.equal(existsSync(`${out}.sfx.wav`), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the chirp climbs in pitch before the merger and the warp lasts about three seconds", () => {
  const crossings = (data: ArrayLike<number>, from: number, to: number) => {
    let count = 0;
    for (let i = Math.round(from * SAMPLE_RATE) + 1; i < Math.round(to * SAMPLE_RATE); i++) {
      if (data[i - 1]! < 0 !== data[i]! < 0) count++;
    }
    return count;
  };
  const chirp = synthesize("chirp");
  assert.ok(crossings(chirp, 1.8, 2.1) > 3 * crossings(chirp, 0.2, 0.5));
  assert.ok(peak(chirp, Math.round(2.0 * SAMPLE_RATE), Math.round(2.25 * SAMPLE_RATE)) > 5 * peak(chirp, 0, Math.round(0.3 * SAMPLE_RATE)));
  assert.ok(peak(chirp, Math.round(2.6 * SAMPLE_RATE), chirp.length) < peak(chirp, Math.round(2.2 * SAMPLE_RATE), Math.round(2.3 * SAMPLE_RATE)));
  const warp = synthesize("warp");
  assert.ok(Math.abs(warp.length / SAMPLE_RATE - 3.2) < 0.01);
  assert.ok(peak(warp, 0, Math.round(0.05 * SAMPLE_RATE)) < peak(warp, Math.round(0.8 * SAMPLE_RATE), Math.round(1.4 * SAMPLE_RATE)));
});

test("click is a single tick; tick is the old name of clock", () => {
  assert.ok(synthesize("click", 10, 1).length < 0.1 * SAMPLE_RATE);
  assert.deepEqual(synthesize("tick", 3, 2), synthesize("clock", 3, 2));
});

test("a short clock keeps its first tick at full loudness", () => {
  const raw = synthesize("clock", 2, 1);
  for (const name of ["clock", "tick"] as const) {
    const mixed = mixSounds(3, [{ name, start: 0, duration: 2 }], [], 0);
    assert.deepEqual(mixed.slice(0, 0.05 * SAMPLE_RATE), raw.slice(0, 0.05 * SAMPLE_RATE));
    assert.equal(peak(mixed, 2 * SAMPLE_RATE), 0);
  }
});

test("warns when ambient sounds without duration pile up", () => {
  const cue = (name: SoundName, start: number, duration?: number) => ({ name, start, ...(duration ? { duration } : {}) });
  assert.match(soundWarnings(10, [cue("tick", 1), cue("tick", 3), cue("tick", 5)]).join(), /at 1\.00s has no duration.*3\.00s.*"click"/);
  assert.equal(soundWarnings(10, [cue("clock", 1), cue("tick", 3)]).length, 1);
  assert.equal(soundWarnings(10, [cue("rain", 0), cue("rain", 4, 2)]).length, 1);
  assert.match(soundWarnings(10, [cue("tick", 1)]).join(), /running clock/);
  // Intended uses stay silent: one background, timed crossfades, a timed cue before an open one, one-shots.
  assert.deepEqual(soundWarnings(10, [cue("rain", 0), cue("clock", 0), cue("waves", 0, 5), cue("waves", 4), cue("click", 1), cue("click", 2)]), []);
});

test("muting tick or clock silences both names", async () => {
  const dir = mkdtempSync(join(tmpdir(), "openscene-"));
  for (const [muted, played] of [["tick", "clock"], ["clock", "tick"]] as const) {
    const scene = new Scene({ mute: [muted] });
    scene.sfx(played, { duration: 1 }).wait(1);
    assert.equal(await scene.soundtrack(join(dir, "fx.wav")), false);
  }
  rmSync(dir, { recursive: true, force: true });
});

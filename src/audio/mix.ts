import { canonicalSound, isAmbient, mixInto, SAMPLE_RATE, synthesize, type SoundName } from "./synth.js";

export interface SoundOptions {
  /** 1 = default loudness. */
  volume?: number;
  /** Length of an ambient sound in seconds (default: until the end of the video). */
  duration?: number;
  /** Repeat a one-shot sound every N seconds. */
  every?: number;
  /** Playback pitch of a one-shot sound: 2 is one octave higher. */
  pitch?: number;
}

export interface SoundCue extends SoundOptions {
  name: SoundName;
  start: number;
}

function ramp(data: Float32Array, fadeIn: number, fadeOut = fadeIn): void {
  const samples = (seconds: number) => Math.min(Math.round(seconds * SAMPLE_RATE), Math.floor(data.length / 2));
  for (let i = 0, n = samples(fadeIn); i < n; i++) data[i]! *= i / n;
  for (let i = 0, n = samples(fadeOut); i < n; i++) data[data.length - 1 - i]! *= i / n;
}

/** Likely mistakes with ambient sounds that have no `duration`, at most one message per sound. */
export function soundWarnings(total: number, cues: SoundCue[]): string[] {
  const byName = new Map<SoundName, SoundCue[]>();
  for (const cue of cues) {
    if (!isAmbient(cue.name) || cue.start >= total) continue;
    const name = canonicalSound(cue.name);
    byName.set(name, [...(byName.get(name) ?? []), cue]);
  }
  const warnings: string[] = [];
  for (const [name, list] of byName) {
    list.sort((a, b) => a.start - b.start);
    const open = list.findIndex((cue) => cue.duration === undefined);
    const hint = name === "clock" ? ` For a single tick use "click".` : "";
    if (open >= 0 && open < list.length - 1) {
      warnings.push(`"${list[open]!.name}" at ${list[open]!.start.toFixed(2)}s has no duration, so it plays until the end and piles up with the next one at ${list[open + 1]!.start.toFixed(2)}s. Give each a duration.${hint}`);
    } else if (open >= 0 && list[open]!.name === "tick") {
      warnings.push(`"tick" at ${list[open]!.start.toFixed(2)}s is a running clock and plays until the end. Give it a duration, or call it "clock" if that is what you want.${hint}`);
    }
  }
  return warnings;
}

/** Changes pitch (and length) by resampling. */
function repitch(data: Float32Array, pitch: number): Float32Array {
  if (pitch === 1 || !(pitch > 0)) return data;
  const out = new Float32Array(Math.floor(data.length / pitch));
  for (let i = 0; i < out.length; i++) {
    const x = i * pitch;
    const a = Math.floor(x);
    out[i] = data[a]! + ((data[a + 1] ?? 0) - data[a]!) * (x - a);
  }
  return out;
}

/** Mixes sound cues and keystrokes into one mono track of `total` seconds. */
export function mixSounds(total: number, cues: SoundCue[], keys: number[], keyVolume: number): Float32Array {
  const out = new Float32Array(Math.round(total * SAMPLE_RATE));
  cues.forEach((cue, i) => {
    const end = Math.min(total, cue.start + (cue.duration ?? total));
    if (end <= cue.start) return;
    if (isAmbient(cue.name)) {
      const data = synthesize(cue.name, end - cue.start, i + 1);
      // A clock starts with its click, so any fade-in would swallow the first tick.
      if (canonicalSound(cue.name) === "clock") ramp(data, 0, 0.012);
      else ramp(data, ["draw", "tape", "correction", "pencil"].includes(cue.name) ? 0.012 : 0.8);
      mixInto(out, data, cue.start, cue.volume ?? 1);
    } else {
      const data = repitch(synthesize(cue.name, 0, i + 1), cue.pitch ?? 1);
      const step = cue.every && cue.every > 0 ? cue.every : Infinity;
      for (let t = cue.start; t < end; t += step) mixInto(out, data, t, cue.volume ?? 1);
    }
  });

  // A few key variations avoid a mechanical, identical click.
  const variants = Array.from({ length: 8 }, (_, i) => synthesize("key", 0, i + 1));
  let last = -1;
  [...keys].sort((a, b) => a - b).forEach((t, i) => {
    if (t - last < 0.025 || t >= total) return;
    last = t;
    mixInto(out, variants[(i * 5 + 3) % variants.length]!, t, keyVolume);
  });
  return out;
}

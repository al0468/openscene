import { isAmbient, mixInto, SAMPLE_RATE, synthesize, type SoundName } from "./synth.js";

export interface SoundOptions {
  /** 1 = default loudness. */
  volume?: number;
  /** Length of an ambient sound in seconds (default: until the end). */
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

function ramp(data: Float32Array, seconds: number): void {
  const n = Math.min(Math.round(seconds * SAMPLE_RATE), Math.floor(data.length / 2));
  for (let i = 0; i < n; i++) {
    data[i]! *= i / n;
    data[data.length - 1 - i]! *= i / n;
  }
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
      const stroke = ["draw", "tape", "correction", "pencil"].includes(cue.name);
      ramp(data, stroke ? 0.012 : 0.8);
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

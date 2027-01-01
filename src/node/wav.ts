import { SAMPLE_RATE } from "../audio/synth.js";

/** Encodes samples as a 16-bit WAV file (mono, or stereo with `right`). Loud peaks are softly limited. */
export function toWav(left: Float32Array, right?: Float32Array): Buffer {
  const channels = right ? [left, right] : [left];
  const block = channels.length * 2;
  const bytes = left.length * block;
  const out = Buffer.alloc(44 + bytes);
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + bytes, 4);
  out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(channels.length, 22);
  out.writeUInt32LE(SAMPLE_RATE, 24);
  out.writeUInt32LE(SAMPLE_RATE * block, 28);
  out.writeUInt16LE(block, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(bytes, 40);
  for (let i = 0; i < left.length; i++) {
    channels.forEach((channel, c) => {
      const x = channel[i]!;
      const soft = Math.abs(x) <= 0.8 ? x : Math.sign(x) * (0.8 + 0.19 * Math.tanh((Math.abs(x) - 0.8) / 0.19));
      out.writeInt16LE(Math.round(soft * 32767), 44 + i * block + c * 2);
    });
  }
  return out;
}

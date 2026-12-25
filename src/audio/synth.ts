/** Procedural sound effects: everything is synthesized, so there are no files to license. */
export const SAMPLE_RATE = 48000;
const TAU = 2 * Math.PI;

type Random = () => number;
/** Deterministic generator, so the same scene always sounds the same. */
export function seeded(seed: number): Random {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

type Kind = "lowpass" | "highpass" | "bandpass";
/** Biquad filter (RBJ cookbook). `freq` may change over time. */
function filter(input: Float32Array, kind: Kind, freq: number | ((t: number) => number), q = 0.707): Float32Array {
  const out = new Float32Array(input.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  let b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  for (let i = 0; i < input.length; i++) {
    if (i === 0 || (typeof freq === "function" && i % 64 === 0)) {
      const f = typeof freq === "function" ? freq(i / SAMPLE_RATE) : freq;
      const w = (TAU * Math.min(f, SAMPLE_RATE * 0.45)) / SAMPLE_RATE;
      const cos = Math.cos(w);
      const alpha = Math.sin(w) / (2 * q);
      const a0 = 1 + alpha;
      if (kind === "lowpass") [b0, b1, b2] = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
      else if (kind === "highpass") [b0, b1, b2] = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
      else [b0, b1, b2] = [alpha, 0, -alpha];
      b0 /= a0; b1 /= a0; b2 /= a0;
      a1 = (-2 * cos) / a0;
      a2 = (1 - alpha) / a0;
    }
    const x = input[i]!;
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    out[i] = y;
  }
  return out;
}

const buffer = (seconds: number) => new Float32Array(Math.max(1, Math.round(seconds * SAMPLE_RATE)));

function generate(seconds: number, fn: (t: number) => number): Float32Array {
  const out = buffer(seconds);
  for (let i = 0; i < out.length; i++) out[i] = fn(i / SAMPLE_RATE);
  return out;
}

const noise = (seconds: number, random: Random) => generate(seconds, () => random() * 2 - 1);

/** Adds `source` into `target` starting at `at` seconds. */
export function mixInto(target: Float32Array, source: Float32Array, at: number, gain = 1): void {
  const offset = Math.round(at * SAMPLE_RATE);
  for (let i = Math.max(0, -offset); i < source.length && offset + i < target.length; i++) {
    target[offset + i]! += source[i]! * gain;
  }
}

/** Scales a buffer so its loudest sample equals `peak`. */
function level(data: Float32Array, peak: number): Float32Array {
  let max = 0;
  for (const x of data) max = Math.max(max, Math.abs(x));
  if (max > 0) for (let i = 0; i < data.length; i++) data[i]! *= peak / max;
  return data;
}

/** Sine tone with a sliding pitch and exponential decay. */
function tone(seconds: number, from: number, to: number, decay: number, attack = 0.002): Float32Array {
  let phase = 0;
  return generate(seconds, (t) => {
    phase += (TAU * (from + (to - from) * Math.min(1, t / seconds))) / SAMPLE_RATE;
    return Math.sin(phase) * Math.min(1, t / attack) * Math.exp(-t * decay);
  });
}

/** Many short random events spread over a background. */
function sprinkle(target: Float32Array, perSecond: number, random: Random, make: () => [Float32Array, number]): void {
  const seconds = target.length / SAMPLE_RATE;
  for (let i = 0; i < Math.round(seconds * perSecond); i++) {
    const [sound, gain] = make();
    mixInto(target, sound, random() * seconds, gain);
  }
}

const burst = (seconds: number, decay: number, random: Random) =>
  generate(seconds, (t) => (random() * 2 - 1) * Math.exp(-t * decay));

// ───────────── Ambient sounds (any length) ─────────────

function stream(seconds: number, random: Random): Float32Array {
  const out = level(filter(noise(seconds, random), "bandpass", (t) => 1100 + 300 * Math.sin(t * 1.7) + 200 * Math.sin(t * 4.3), 0.8), 0.22);
  sprinkle(out, 28, random, () => {
    const f = 350 + 900 * random();
    return [tone(0.02 + 0.05 * random(), f, f * 1.8, 40, 0.006), 0.05 + 0.1 * random()];
  });
  return out;
}

function waves(seconds: number, random: Random): Float32Array {
  const swell = (t: number) => Math.pow(0.5 - 0.5 * Math.cos((TAU * t) / 6.5 + 0.9), 2);
  const deep = level(filter(noise(seconds, random), "lowpass", (t) => 250 + 1300 * swell(t)), 0.5);
  const foam = level(filter(noise(seconds, random), "highpass", 2500), 0.12);
  return generate(seconds, (t) => {
    const i = Math.min(deep.length - 1, Math.round(t * SAMPLE_RATE));
    return deep[i]! * (0.2 + 0.8 * swell(t)) + foam[i]! * swell(t - 0.7);
  });
}

function rain(seconds: number, random: Random): Float32Array {
  const out = level(filter(filter(noise(seconds, random), "highpass", 900), "lowpass", 7000), 0.2);
  sprinkle(out, 60, random, () => [burst(0.012, 400, random), 0.05 + 0.12 * random()]);
  return out;
}

function wind(seconds: number, random: Random): Float32Array {
  const gust = (t: number) => 0.5 + 0.3 * Math.sin(t * 0.9) + 0.2 * Math.sin(t * 2.3 + 1);
  const out = level(filter(noise(seconds, random), "bandpass", (t) => 250 + 500 * gust(t), 2.5), 0.4);
  for (let i = 0; i < out.length; i++) out[i]! *= 0.35 + 0.65 * gust(i / SAMPLE_RATE);
  return out;
}

function fire(seconds: number, random: Random): Float32Array {
  const out = level(filter(noise(seconds, random), "lowpass", 220), 0.2);
  sprinkle(out, 14, random, () => [filter(burst(0.02, 250, random), "highpass", 1500), 0.1 + 0.35 * random() ** 3]);
  return out;
}

function birds(seconds: number, random: Random): Float32Array {
  const out = buffer(seconds);
  sprinkle(out, 1.1, random, () => {
    const call = buffer(0.5);
    const base = 2400 + 1800 * random();
    const notes = 2 + Math.floor(random() * 4);
    for (let n = 0; n < notes; n++) mixInto(call, tone(0.07, base, base * (0.8 + 0.5 * random()), 25, 0.015), n * 0.09);
    return [call, 0.08 + 0.12 * random()];
  });
  return out;
}

/** Soft low drone for space and abstract topics. */
function space(seconds: number): Float32Array {
  return generate(seconds, (t) => {
    const slow = 0.65 + 0.35 * Math.sin((TAU * t) / 9);
    return 0.11 * slow * Math.sin(TAU * 55 * t) + 0.07 * Math.sin(TAU * 82.6 * t) +
      0.04 * (1 - slow) * Math.sin(TAU * 220.7 * t) + 0.025 * slow * Math.sin(TAU * 329.2 * t);
  });
}

/** Pen pulling a line: grainy scratch whose pitch rises over the stroke. */
function draw(seconds: number, random: Random): Float32Array {
  const scratch = level(filter(noise(seconds, random), "bandpass", (t) => 1800 + 2400 * (t / seconds), 1.6), 0.32);
  let grain = 1;
  for (let i = 0; i < scratch.length; i++) {
    if (i % 240 === 0) grain = 0.45 + 0.55 * random();
    scratch[i]! *= grain;
  }
  let phase = 0;
  for (let i = 0; i < scratch.length; i++) {
    phase += (TAU * (260 + 260 * (i / scratch.length))) / SAMPLE_RATE;
    scratch[i]! += 0.07 * Math.sin(phase);
  }
  return scratch;
}

/**
 * Pulling a tape measure: ratcheting clicks that speed up and slow down with the
 * pull, the rustle of the steel blade, and a clack when it stops.
 */
function tape(seconds: number, random: Random): Float32Array {
  const speed = (t: number) => Math.sin(Math.PI * Math.min(1, Math.max(0, t / seconds)));
  const out = filter(noise(seconds, random), "bandpass", (t) => 2200 + 1800 * speed(t), 2);
  level(out, 0.13);
  for (let i = 0; i < out.length; i++) out[i]! *= speed(i / SAMPLE_RATE);

  const click = (gain: number, pitch: number) => {
    const c = level(filter(burst(0.012, 520, random), "bandpass", pitch, 3), 1);
    mixInto(c, tone(0.012, pitch * 1.45, pitch * 1.4, 420, 0.0005), 0, 0.5);
    return level(c, gain);
  };
  const stop = Math.max(0, seconds - 0.09);
  for (let t = 0.01; t < stop; t += 1 / (22 + 48 * speed(t))) {
    mixInto(out, click(0.2 + 0.14 * random(), 2700 + 500 * random()), t);
  }
  // Springy twang of the blade, then the lock.
  mixInto(out, tone(Math.min(seconds, 0.5), 520, 760, 7, 0.03), 0, 0.05);
  mixInto(out, click(0.55, 1500), stop);
  mixInto(out, tone(0.08, 190, 110, 55, 0.001), stop, 0.3);
  return out;
}

/**
 * Correction tape pulled across paper: a soft, dense whirr of tiny plastic gears
 * and a dry paper friction, with a light tap when it touches and lifts off.
 */
function correction(seconds: number, random: Random): Float32Array {
  const speed = (t: number) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, t / seconds))), 0.5);
  const out = level(filter(filter(noise(seconds, random), "highpass", 1400), "lowpass", 6500), 0.09);
  for (let i = 0; i < out.length; i++) out[i]! *= 0.25 + 0.75 * speed(i / SAMPLE_RATE);

  // Gear teeth: very quick, quiet and slightly irregular ticks that blur into a "rrrt".
  for (let t = 0.02; t < seconds - 0.04; t += (1 / (60 + 75 * speed(t))) * (0.85 + 0.3 * random())) {
    const tooth = filter(burst(0.006, 900, random), "bandpass", 1900 + 500 * random(), 2.2);
    mixInto(out, level(tooth, 0.11 + 0.07 * random()), t);
  }

  const tap = (gain: number) => level(filter(burst(0.025, 260, random), "lowpass", 1800), gain);
  mixInto(out, tap(0.3), 0);
  mixInto(out, tap(0.22), Math.max(0, seconds - 0.035));
  return out;
}

/**
 * Graphite pencil on paper: a dry, grainy rustle with no tone in it. The paper
 * grain makes the loudness flicker, and pressure follows the speed of the hand.
 */
function pencil(seconds: number, random: Random): Float32Array {
  const speed = (t: number) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, t / seconds))), 0.4);
  const body = filter(filter(noise(seconds, random), "highpass", 900), "lowpass", (t) => 3200 + 1600 * speed(t));
  const grit = filter(noise(seconds, random), "bandpass", 5200, 1.2);
  let from = 1, to = 1;
  const GRAIN = 160;
  for (let i = 0; i < body.length; i++) {
    if (i % GRAIN === 0) {
      from = to;
      to = 0.35 + 0.65 * random();
    }
    const grain = from + (to - from) * ((i % GRAIN) / GRAIN);
    body[i] = (body[i]! + 0.35 * grit[i]!) * grain * (0.3 + 0.7 * speed(i / SAMPLE_RATE));
  }
  level(body, 0.3);
  // The soft touch of the tip on the paper.
  mixInto(body, level(filter(burst(0.02, 300, random), "lowpass", 2200), 0.14), 0);
  return body;
}

// ───────────── One-shot sounds ─────────────

/** One keyboard key press; the seed varies the timbre slightly. */
function key(random: Random): Float32Array {
  const out = buffer(0.06);
  mixInto(out, filter(burst(0.02, 420, random), "bandpass", 2500 + 2000 * random(), 1.2), 0, 0.9);
  mixInto(out, tone(0.04, 220 + 60 * random(), 140, 110, 0.001), 0.002, 0.25);
  return level(out, 0.3 + 0.08 * random());
}

function drum(random: Random): Float32Array {
  const out = tone(1.2, 130, 55, 4.5);
  mixInto(out, filter(burst(0.08, 60, random), "lowpass", 900), 0, 0.8);
  return level(out, 0.8);
}

/** Struck bronze: Dong Son drum, gong or temple bell. */
function gong(): Float32Array {
  const out = buffer(3.5);
  const partials: [number, number, number][] = [[1, 1, 1.1], [2.02, 0.6, 1.5], [2.76, 0.45, 1.9], [3.9, 0.25, 2.6], [5.4, 0.18, 3.5]];
  for (const [ratio, gain, decay] of partials) mixInto(out, tone(3.5, 174 * ratio, 173 * ratio, decay, 0.004), 0, gain);
  return level(out, 0.6);
}

function cannon(random: Random): Float32Array {
  const out = level(filter(burst(2, 3, random), "lowpass", (t) => 120 + 2500 * Math.exp(-t * 9)), 0.9);
  mixInto(out, tone(1, 70, 32, 4), 0, 0.7);
  return level(out, 0.85);
}

function thunder(random: Random): Float32Array {
  const out = filter(noise(4, random), "lowpass", (t) => 90 + 700 * Math.exp(-t * 2));
  for (let i = 0; i < out.length; i++) {
    const t = i / SAMPLE_RATE;
    out[i]! *= Math.min(1, t / 0.05) * Math.exp(-t * 0.8) * (0.6 + 0.4 * Math.abs(Math.sin(t * 7.3) * Math.sin(t * 3.1)));
  }
  return level(out, 0.8);
}

function sword(random: Random): Float32Array {
  const out = filter(burst(0.7, 30, random), "highpass", 3000);
  for (const f of [2093, 3322, 4435, 5919]) mixInto(out, tone(0.7, f, f * 0.995, 7), 0, 0.3);
  return level(out, 0.45);
}

function splash(random: Random): Float32Array {
  const out = level(filter(burst(1.1, 4.5, random), "lowpass", (t) => 600 + 4000 * Math.exp(-t * 5)), 0.6);
  for (let i = 0; i < 12; i++) mixInto(out, tone(0.06, 400 + 600 * random(), 1500, 40, 0.006), 0.15 + 0.6 * random(), 0.12);
  return out;
}

function whoosh(random: Random): Float32Array {
  const out = level(filter(noise(0.8, random), "bandpass", (t) => 300 + 2600 * Math.sin((Math.PI * t) / 0.8), 1.5), 0.5);
  for (let i = 0; i < out.length; i++) out[i]! *= Math.sin((Math.PI * i) / out.length) ** 2;
  return out;
}

/** Clear chime, e.g. to highlight a formula or a result. */
function ping(): Float32Array {
  const out = tone(1.2, 880, 880, 4);
  mixInto(out, tone(1.2, 1760, 1760, 6), 0, 0.35);
  return level(out, 0.35);
}


/** A rifle shot: a sharp crack followed by a short echo. */
function rifle(random: Random): Float32Array {
  const out = level(filter(burst(0.14, 60, random), "highpass", 500), 0.8);
  mixInto(out, level(filter(burst(0.7, 9, random), "lowpass", 900), 0.25), 0.02);
  return level(out, 0.6);
}

/** A large explosion: deep boom, a wave of noise and falling debris. */
function explosion(random: Random): Float32Array {
  const out = level(filter(burst(2.6, 2.6, random), "lowpass", (t) => 70 + 2200 * Math.exp(-t * 6)), 0.9);
  mixInto(out, tone(1.8, 58, 24, 2.6), 0, 0.8);
  for (let i = 0; i < 14; i++) mixInto(out, level(filter(burst(0.05, 120, random), "bandpass", 700 + 2500 * random(), 1.5), 0.12), 0.25 + 1.5 * random());
  return level(out, 0.9);
}

/** Rocket salvo (like the Katyusha launchers): rising hiss, crackle, then a long tail. */
function rocket(random: Random): Float32Array {
  const out = filter(noise(2.2, random), "bandpass", (t) => 500 + 2500 * Math.min(1, t / 0.8), 0.9);
  for (let i = 0; i < out.length; i++) {
    const t = i / SAMPLE_RATE;
    out[i]! *= Math.min(1, t / 0.25) * Math.exp(-Math.max(0, t - 0.5) * 1.8) * (0.7 + 0.3 * random());
  }
  return level(out, 0.6);
}

/**
 * A crowd of soldiers shouting in unison: many voices with slightly different pitch and timing, shaped by two
 * vowel resonances. It is a roar, not words.
 */
function shout(random: Random): Float32Array {
  const seconds = 1.7;
  const voices = 16;
  const raw = buffer(seconds);
  for (let v = 0; v < voices; v++) {
    const base = 105 + 120 * random();
    const onset = 0.12 * random();
    const wobble = 4 + 3 * random();
    let phase = 0;
    for (let i = 0; i < raw.length; i++) {
      const t = i / SAMPLE_RATE - onset;
      if (t < 0 || t > seconds - 0.1) continue;
      const envelope = Math.min(1, t / 0.12) * Math.min(1, (seconds - 0.1 - t) / 0.45);
      phase += (TAU * base * (1.18 - 0.28 * Math.min(1, t / 0.5) + 0.02 * Math.sin(TAU * wobble * t))) / SAMPLE_RATE;
      let sample = 0;
      for (let h = 1; h <= 10; h++) sample += Math.sin(h * phase) / h;
      raw[i]! += sample * envelope * 0.12;
    }
  }
  const out = filter(raw, "bandpass", 780, 1.1);
  mixInto(out, filter(raw, "bandpass", 1250, 1.4), 0, 0.7);
  mixInto(out, level(filter(noise(seconds, random), "bandpass", 1800, 0.8), 0.08), 0);
  return level(out, 0.7);
}

/** Propeller aircraft passing by: a low pulsing drone with engine noise. */
function engine(seconds: number, random: Random): Float32Array {
  const body = generate(seconds, (t) => {
    const pulse = 0.65 + 0.35 * Math.sin(TAU * 26 * t);
    return pulse * (Math.sin(TAU * 62 * t) + 0.5 * Math.sin(TAU * 124 * t) + 0.3 * Math.sin(TAU * 186 * t + 1));
  });
  mixInto(body, level(filter(noise(seconds, random), "lowpass", 500), 0.5), 0, 0.6);
  return level(body, 0.35);
}

// ───────────── Math, physics, chemistry, biology and history sounds ─────────────

/** Two rising bell notes: "that's the answer". */
function correct(): Float32Array {
  const out = buffer(1.4);
  mixInto(out, tone(1.2, 784, 784, 4.5), 0, 0.8);
  mixInto(out, tone(1.2, 1175, 1175, 4), 0.14);
  mixInto(out, tone(1.2, 2349, 2349, 7), 0.14, 0.25);
  return level(out, 0.35);
}

/** Quick stroke that crosses out a term. */
function strike(random: Random): Float32Array {
  const out = filter(noise(0.22, random), "bandpass", (t) => 1500 + 5000 * (t / 0.22), 1.2);
  for (let i = 0; i < out.length; i++) out[i]! *= Math.sin((Math.PI * i) / out.length) ** 0.6;
  return level(out, 0.35);
}

/** A ruler or a line snapping into place. */
function snap(random: Random): Float32Array {
  const out = level(filter(burst(0.05, 180, random), "highpass", 1200), 0.5);
  mixInto(out, tone(0.08, 2400, 1800, 70, 0.001), 0, 0.4);
  return level(out, 0.4);
}

/** Dull knock of two solid bodies colliding. */
function thud(random: Random): Float32Array {
  const out = tone(0.4, 150, 55, 13, 0.001);
  mixInto(out, level(filter(burst(0.12, 50, random), "lowpass", 900), 0.5), 0);
  return level(out, 0.7);
}

/** "Boing": a spring released, with a wobbling pitch. */
function spring(): Float32Array {
  let phase = 0;
  const out = generate(1.1, (t) => {
    phase += (TAU * (190 + 140 * Math.sin(TAU * 8 * t) * Math.exp(-t * 3) + 60 * Math.exp(-t * 6))) / SAMPLE_RATE;
    return (Math.sin(phase) + 0.35 * Math.sin(2 * phase)) * Math.min(1, t / 0.004) * Math.exp(-t * 3.2);
  });
  return level(out, 0.45);
}

/** Electric hum of a current flowing. */
function hum(seconds: number, random: Random): Float32Array {
  const out = generate(seconds, (t) => 0.5 * Math.sin(TAU * 100 * t) + 0.3 * Math.sin(TAU * 200 * t) + 0.15 * Math.sin(TAU * 300 * t + 1) + 0.05 * Math.sin(TAU * 50 * t));
  mixInto(out, level(filter(noise(seconds, random), "highpass", 3500), 0.1), 0);
  return level(out, 0.22);
}

/** Electric spark: a sharp crackle. */
function spark(random: Random): Float32Array {
  const out = level(filter(burst(0.1, 90, random), "highpass", 3000), 0.6);
  for (let i = 0; i < 4; i++) mixInto(out, level(filter(burst(0.015, 400, random), "highpass", 4000), 0.4), 0.02 + 0.12 * random());
  mixInto(out, tone(0.06, 5200, 3000, 60, 0.0005), 0, 0.3);
  return level(out, 0.5);
}

/** Fizzing bubbles of a reaction releasing gas. */
function fizz(seconds: number, random: Random): Float32Array {
  const out = level(filter(noise(seconds, random), "highpass", 4000), 0.06);
  sprinkle(out, 90, random, () => {
    const f = 1800 + 3200 * random();
    return [tone(0.03, f, f * 1.5, 70, 0.002), 0.04 + 0.1 * random()];
  });
  return out;
}

/** A single drop falling into liquid. */
function drip(): Float32Array {
  const out = tone(0.3, 900, 1600, 22, 0.002);
  mixInto(out, tone(0.35, 450, 800, 14, 0.002), 0.02, 0.35);
  return level(out, 0.35);
}

/** A flame catching: a soft "whoomph". */
function ignite(random: Random): Float32Array {
  const out = filter(noise(1.6, random), "lowpass", (t) => 1800 * Math.exp(-t * 2.2) + 250);
  for (let i = 0; i < out.length; i++) {
    const t = i / SAMPLE_RATE;
    out[i]! *= Math.min(1, t / 0.06) * Math.exp(-t * 2.2);
  }
  mixInto(out, tone(0.6, 90, 45, 6), 0, 0.5);
  return level(out, 0.6);
}

/** A heartbeat ("lub-dub") at 72 beats per minute. */
function heartbeat(seconds: number): Float32Array {
  const out = buffer(seconds);
  const period = 60 / 72;
  for (let at = 0; at < seconds; at += period) {
    mixInto(out, tone(0.22, 62, 40, 16, 0.006), at);
    mixInto(out, tone(0.2, 52, 36, 18, 0.006), at + 0.3, 0.7);
  }
  return level(out, 0.55);
}

/** A soft pop: a cell dividing or a bubble bursting. */
function pop(random: Random): Float32Array {
  const out = tone(0.14, 560, 170, 32, 0.001);
  mixInto(out, level(filter(burst(0.02, 200, random), "bandpass", 1500, 1), 0.3), 0);
  return level(out, 0.4);
}

/** Night in the countryside: crickets and a few frogs. */
function night(seconds: number, random: Random): Float32Array {
  const out = generate(seconds, (t) => {
    const chirp = (rate: number, offset: number) => Math.max(0, Math.sin(TAU * rate * t + offset)) ** 3;
    const group = (f: number, shift: number) => (Math.sin(TAU * f * t + shift) > 0.2 ? 1 : 0);
    return 0.12 * Math.sin(TAU * 4300 * t) * chirp(28, 0) * group(2.2, 0) + 0.1 * Math.sin(TAU * 5100 * t) * chirp(32, 1) * group(1.7, 2);
  });
  sprinkle(out, 0.7, random, () => {
    const f = 180 + 90 * random();
    const call = tone(0.22, f * 1.4, f, 9, 0.01);
    for (let i = 0; i < call.length; i++) call[i]! *= 0.6 + 0.4 * Math.sin(TAU * 45 * (i / SAMPLE_RATE));
    return [call, 0.25];
  });
  return out;
}

/** A page turning: a dry swish with a soft landing. */
function page(random: Random): Float32Array {
  const out = filter(noise(0.45, random), "bandpass", (t) => 1800 + 2500 * Math.sin((Math.PI * t) / 0.45), 0.9);
  for (let i = 0; i < out.length; i++) {
    const t = i / SAMPLE_RATE;
    out[i]! *= Math.min(1, t / 0.05) * Math.exp(-Math.max(0, t - 0.15) * 7) * (0.7 + 0.3 * random());
  }
  return level(out, 0.35);
}

/** Galloping horse hooves. */
function gallop(seconds: number, random: Random): Float32Array {
  const out = buffer(seconds);
  const cycle = 0.62;
  for (let at = 0; at < seconds; at += cycle) {
    for (const [offset, gain] of [[0, 0.9], [0.16, 0.7], [0.3, 1]] as const) {
      const hoof = tone(0.1, 240, 110, 45, 0.001);
      mixInto(hoof, level(filter(burst(0.05, 120, random), "lowpass", 1800), 0.4), 0);
      mixInto(out, hoof, at + offset, 0.6 * gain);
    }
  }
  return level(out, 0.5);
}

/** A war horn: long, low and rising. */
function horn(): Float32Array {
  let phase = 0;
  const raw = generate(1.9, (t) => {
    phase += (TAU * (196 + 6 * Math.min(1, t / 0.3))) / SAMPLE_RATE;
    let s = 0;
    for (let h = 1; h <= 8; h++) s += Math.sin(h * phase) / h;
    return s * Math.min(1, t / 0.15) * Math.min(1, (1.9 - t) / 0.4);
  });
  return level(filter(raw, "lowpass", 1100), 0.5);
}

/** Paper rustling, e.g. a map being unfolded. */
function rustle(seconds: number, random: Random): Float32Array {
  const out = level(filter(noise(seconds, random), "bandpass", 3200, 0.7), 0.05);
  sprinkle(out, 14, random, () => [filter(burst(0.04 + 0.05 * random(), 90, random), "bandpass", 2500 + 2500 * random(), 0.8), 0.15 + 0.35 * random()]);
  return out;
}

/** A seal or stamp pressed down. */
function stamp(random: Random): Float32Array {
  const out = tone(0.35, 110, 48, 16, 0.001);
  mixInto(out, level(filter(burst(0.06, 90, random), "lowpass", 2500), 0.6), 0);
  mixInto(out, level(filter(burst(0.02, 300, random), "highpass", 2500), 0.2), 0);
  return level(out, 0.75);
}

/** The mechanical click of a clock hand; `pitch` in Hz separates "tick" from "tock". */
function clockClick(pitch: number, random: Random): Float32Array {
  const out = level(filter(burst(0.03, 220, random), "bandpass", pitch, 3), 0.6);
  mixInto(out, tone(0.05, pitch, pitch * 0.9, 90, 0.0005), 0, 0.5);
  return out;
}

/** A running clock: tick, tock, every half second for as long as it lasts. */
function clock(seconds: number, random: Random): Float32Array {
  const out = buffer(seconds);
  for (let n = 0, at = 0; at < seconds; n++, at += 0.5) mixInto(out, clockClick(n % 2 ? 1700 : 2200, random), at);
  return level(out, 0.6);
}

/** One single clock tick. Repeat it with `every`, or lower `pitch` for the "tock". */
function click(random: Random): Float32Array {
  return level(clockClick(2200, random), 0.6);
}

// ───────────── Space and relativity ─────────────

/** Spacetime bending: a slow, deep swell that slides down in pitch (stylized, not a recording of anything). */
function warp(random: Random): Float32Array {
  const seconds = 3.2;
  const shape = (t: number) => Math.min(1, t / 0.7) * Math.exp(-Math.max(0, t - 1.2) * 1.1);
  let phase = 0;
  const out = generate(seconds, (t) => {
    phase += (TAU * (52 + 170 * Math.exp(-t * 1.1))) / SAMPLE_RATE;
    return (Math.sin(phase) + 0.4 * Math.sin(2 * phase + 0.6)) * shape(t);
  });
  const rumble = filter(noise(seconds, random), "lowpass", (t) => 500 * Math.exp(-t * 0.6) + 120);
  for (let i = 0; i < rumble.length; i++) rumble[i]! *= shape(i / SAMPLE_RATE);
  mixInto(out, level(rumble, 0.35), 0);
  return level(out, 0.5);
}

/** Stars appearing: a handful of soft, high glints at random moments. */
function twinkle(random: Random): Float32Array {
  const out = buffer(1.8);
  for (let i = 0; i < 9; i++) {
    const pitch = 1800 + 2600 * random();
    mixInto(out, tone(0.5, pitch, pitch * 1.01, 14 + 6 * random(), 0.004), random() * 1.3, 0.35 + 0.65 * random());
  }
  return level(out, 0.28);
}

/** A rising, dramatic swell for a reveal: open fifths that grow louder, then fade. */
function swell(random: Random): Float32Array {
  const seconds = 3.4;
  const shape = (t: number) => (t < 2.4 ? (t / 2.4) ** 2 : Math.exp(-(t - 2.4) * 4));
  const out = generate(seconds, (t) => {
    let sum = 0;
    for (const [freq, gain] of [[110, 1], [165, 0.7], [220, 0.5], [330.6, 0.3]] as const) sum += gain * Math.sin(TAU * freq * t);
    return sum * shape(t);
  });
  const air = filter(noise(seconds, random), "bandpass", (t) => 300 + 900 * Math.min(1, t / 2.4), 0.9);
  for (let i = 0; i < air.length; i++) air[i]! *= shape(i / SAMPLE_RATE);
  mixInto(out, level(air, 0.25), 0);
  return level(out, 0.4);
}

/**
 * A stylized gravitational-wave chirp: the pitch and loudness climb faster and faster, then the
 * two bodies merge and a short ring-down fades away. The real signal is far shorter and fainter.
 */
function chirp(): Float32Array {
  const sweep = 2.2;
  let phase = 0;
  const out = generate(sweep + 0.5, (t) => {
    if (t < sweep) {
      const u = t / sweep;
      phase += (TAU * (45 + 330 * u ** 3)) / SAMPLE_RATE;
      return Math.sin(phase) * (0.05 + 0.95 * u ** 1.5);
    }
    phase += (TAU * 300) / SAMPLE_RATE;
    return Math.sin(phase) * Math.exp(-(t - sweep) * 9);
  });
  return level(out, 0.5);
}

const AMBIENT = { stream, waves, rain, wind, fire, birds, space, draw, tape, correction, pencil, engine, hum, fizz, heartbeat, night, gallop, rustle, clock, tick: clock };
const ONE_SHOT = { key, click, drum, gong, cannon, thunder, sword, splash, whoosh, ping, rifle, explosion, rocket, shout, correct, strike, snap, thud, spring, spark, drip, ignite, pop, page, horn, stamp, warp, twinkle, swell, chirp };

export type SoundName = keyof typeof AMBIENT | keyof typeof ONE_SHOT;
export const SOUND_NAMES = [...Object.keys(AMBIENT), ...Object.keys(ONE_SHOT)] as SoundName[];
export const isAmbient = (name: SoundName): boolean => name in AMBIENT;
/** The name a sound is known by: `tick` is the old name of `clock`. */
export const canonicalSound = (name: SoundName): SoundName => (name === "tick" ? "clock" : name);

/**
 * Synthesizes a sound as mono samples at 48 kHz.
 * Ambient sounds last `seconds`; one-shot sounds have their own natural length.
 */
export function synthesize(name: SoundName, seconds = 4, seed = 1): Float32Array {
  const random = seeded(seed * 7919 + 13);
  if (name in AMBIENT) return AMBIENT[name as keyof typeof AMBIENT](seconds, random);
  if (name in ONE_SHOT) return ONE_SHOT[name as keyof typeof ONE_SHOT](random);
  throw new Error(`Unknown sound "${name}". Available: ${SOUND_NAMES.join(", ")}`);
}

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

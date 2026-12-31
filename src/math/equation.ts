import { clamp01 as clamp } from "../core/ease.js";
import { smooth, type Animation } from "../core/animation.js";
import type { Camera } from "../core/camera.js";
import { SceneObject, type Primitive } from "../core/object.js";
import type { Scene } from "../core/scene.js";
import type { Vec3 } from "../core/vec3.js";
import { CHAR_WIDTH } from "../render/style.js";

export interface EquationOptions {
  /** Center (or left end, with `align: "left"`) of the line in world coordinates. */
  at?: Vec3;
  /** Font size in pixels. */
  size?: number;
  color?: string;
  /** Keep the color even in the mono theme. */
  keepColor?: boolean;
  align?: "center" | "left";
}

const FRACTION_SCALE = 0.8;

interface Glyph { char: string; x: number; y: number; size: number }
interface Bar { x0: number; x1: number; y: number }
interface Row { glyphs: Glyph[]; bars: Bar[] }

/**
 * Lays out one line. Plain text goes left to right; `[[top|bottom]]` is a stacked fraction.
 * Positions are in pixels from the line's anchor; `y` grows downward.
 */
function layout(text: string, size: number, align: "center" | "left"): Row {
  const glyphs: Glyph[] = [];
  const bars: Bar[] = [];
  let cursor = 0;
  const word = (s: string, fontSize: number, y: number, start: number) => {
    const w = fontSize * CHAR_WIDTH;
    Array.from(s.normalize("NFC")).forEach((char, i) => glyphs.push({ char, x: start + (i + 0.5) * w, y, size: fontSize }));
    return Array.from(s.normalize("NFC")).length * w;
  };
  let last = 0;
  for (const m of text.matchAll(/\[\[(.*?)\|(.*?)\]\]/g)) {
    cursor += word(text.slice(last, m.index), size, 0, cursor);
    const fs = size * FRACTION_SCALE;
    const [top, bottom] = [Array.from(m[1]!).length, Array.from(m[2]!).length];
    const inner = Math.max(top, bottom) * fs * CHAR_WIDTH;
    const pad = size * CHAR_WIDTH * 0.35;
    const x0 = cursor + pad;
    word(m[1]!, fs, -size * 0.66, x0 + (inner - top * fs * CHAR_WIDTH) / 2);
    word(m[2]!, fs, size * 0.66, x0 + (inner - bottom * fs * CHAR_WIDTH) / 2);
    bars.push({ x0, x1: x0 + inner, y: -size * 0.12 });
    cursor += inner + 2 * pad;
    last = m.index! + m[0].length;
  }
  cursor += word(text.slice(last), size, 0, cursor);
  const shift = align === "left" ? 0 : -cursor / 2;
  return {
    glyphs: glyphs.map((g) => ({ ...g, x: g.x + shift })),
    bars: bars.map((b) => ({ ...b, x0: b.x0 + shift, x1: b.x1 + shift })),
  };
}

/** Pairs up identical characters between two lines (longest common subsequence, spaces ignored). */
export function match(a: readonly { char: string }[], b: readonly { char: string }[]): Map<number, number> {
  const ia = a.flatMap((g, i) => (g.char === " " ? [] : [i]));
  const ib = b.flatMap((g, i) => (g.char === " " ? [] : [i]));
  const table = Array.from({ length: ia.length + 1 }, () => new Array<number>(ib.length + 1).fill(0));
  for (let i = ia.length - 1; i >= 0; i--) {
    for (let j = ib.length - 1; j >= 0; j--) {
      table[i]![j] = a[ia[i]!]!.char === b[ib[j]!]!.char ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }
  const pairs = new Map<number, number>();
  for (let i = 0, j = 0; i < ia.length && j < ib.length; ) {
    if (a[ia[i]!]!.char === b[ib[j]!]!.char) pairs.set(ia[i++]!, ib[j++]!);
    else if (table[i + 1]![j]! >= table[i]![j + 1]!) i++;
    else j++;
  }
  return pairs;
}

/**
 * A line of math that changes step by step. `state.param` is the step: 0 shows the
 * first line, 1.5 is halfway between the second and the third. Characters that appear
 * in both lines glide to their new place, removed ones fade out, new ones fade in.
 * Write a stacked fraction as `[[numerator|denominator]]`.
 */
export class Equation extends SceneObject {
  private readonly rows: Row[];
  private readonly pairs: Map<number, number>[];
  private readonly size: number;

  constructor(readonly steps: string[], private readonly options: EquationOptions = {}) {
    super();
    if (!steps.length) throw new Error("An equation needs at least one step.");
    this.size = options.size ?? 28;
    this.rows = steps.map((s) => layout(s, this.size, options.align ?? "center"));
    this.pairs = this.rows.slice(0, -1).map((row, i) => match(row.glyphs, this.rows[i + 1]!.glyphs));
  }

  primitives(camera?: Camera): Primitive[] {
    const last = this.steps.length - 1;
    const p = Math.max(0, Math.min(last, this.state.param));
    const k = Math.min(Math.floor(p), Math.max(0, last - 1));
    const u = last === 0 ? 0 : smooth(p - k);
    const from = this.rows[k]!;
    const to = last === 0 ? { glyphs: [], bars: [] } : this.rows[k + 1]!;
    const pairs = last === 0 ? new Map<number, number>() : this.pairs[k]!;
    const typed = this.state.progress < 1 ? Math.floor(from.glyphs.length * this.state.progress + 1e-6) : Infinity;
    const at: Vec3 = this.options.at ?? [0, 0, 0];
    const color = this.options.color ?? "#ffffff";
    const out: Primitive[] = [];
    const put = (char: string, dx: number, dy: number, size: number, opacity: number) => {
      if (opacity < 0.01) return;
      out.push({ kind: "label", at, text: char, dx, dy, opacity, size, color, keepColor: this.options.keepColor, fixed: true });
    };

    from.glyphs.forEach((g, i) => {
      if (g.char === " " || i >= typed) return;
      const j = pairs.get(i);
      if (j === undefined) return put(g.char, g.x, g.y - 12 * u, g.size, 1 - smooth(clamp(u * 2)));
      const t = to.glyphs[j]!;
      put(g.char, g.x + (t.x - g.x) * u, g.y + (t.y - g.y) * u, g.size + (t.size - g.size) * u, 1);
    });
    const arriving = new Set(pairs.values());
    to.glyphs.forEach((g, j) => {
      if (g.char !== " " && !arriving.has(j)) put(g.char, g.x, g.y + 12 * (1 - u), g.size, smooth(clamp((u - 0.5) * 2)));
    });

    if (camera && (from.bars.length || to.bars.length) && typed === Infinity) {
      const scale = camera.state.scale;
      const bar = (x0: number, x1: number, y: number, opacity: number) => {
        if (opacity < 0.01) return;
        const world = (x: number): Vec3 => [at[0] + x / scale, at[1], at[2] - y / scale];
        out.push({
          kind: "path", points: [world(x0), world(x1)], color, width: Math.max(1.5, this.size / 14),
          opacity, keepColor: this.options.keepColor, autoHide: false,
        });
      };
      const n = Math.max(from.bars.length, to.bars.length);
      for (let i = 0; i < n; i++) {
        const a = from.bars[i];
        const b = to.bars[i];
        if (a && b) bar(a.x0 + (b.x0 - a.x0) * u, a.x1 + (b.x1 - a.x1) * u, a.y + (b.y - a.y) * u, 1);
        else if (a) bar(a.x0, a.x1, a.y, 1 - smooth(clamp(u * 2)));
        else if (b) bar(b.x0, b.x1, b.y, smooth(clamp((u - 0.5) * 2)));
      }
    }
    return out;
  }
}

export const equation = (steps: string[], options?: EquationOptions): Equation => new Equation(steps, options);

/** Something that changes step by step through `state.param`: an `equation` or a `latex` formula. */
export type Stepped = SceneObject & { readonly steps: readonly string[] };

/** Walks an equation through all its steps: holds each line, then morphs into the next. */
export function stepThrough(eq: Stepped, hold = 2.2, move = 1.1): Animation {
  const n = eq.steps.length;
  const segment = hold + move;
  const duration = hold + (n - 1) * segment;
  return {
    duration,
    apply: (p) => {
      const t = p * duration;
      const k = Math.min(n - 1, Math.floor(t / segment));
      eq.state.param = k >= n - 1 ? n - 1 : k + clamp((t - k * segment - hold) / move);
    },
  };
}

/**
 * Shows an equation and walks it through its steps, with one caption per step.
 * Each step is held at least `hold` seconds, or long enough to type its caption.
 */
export function walk(scene: Scene, eq: Stepped, captions: string[], { hold = 3, move = 1.1 } = {}): void {
  if (captions.length !== eq.steps.length) throw new Error(`walk: ${eq.steps.length} steps but ${captions.length} captions.`);
  eq.state.param = 0;
  scene.start({ duration: 0.01, introduces: eq, apply: (p) => void (eq.state.opacity = p) });
  captions.forEach((text, k) => {
    if (k > 0) scene.play({ duration: move, apply: (p) => void (eq.state.param = k - 1 + p) });
    scene.caption(text);
    scene.wait(Math.max(hold, scene.typingTime(text) + 0.8));
  });
}

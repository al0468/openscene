import { createRequire } from "node:module";
import { smooth } from "../core/animation.js";
import { clamp01 as clamp } from "../core/ease.js";
import { SceneObject, type Primitive } from "../core/object.js";
import type { Vec3 } from "../core/vec3.js";
import { match } from "./equation.js";

export interface LatexOptions {
  /** World point of the formula's middle (or its left end, with `align: "left"`). */
  at?: Vec3;
  /** Pin to the frame instead: `[x, y]` in design pixels from the top left. The camera and `moveBy` then leave it in place. */
  screen?: readonly [number, number];
  /** Size of the letters (1 em) in design pixels. Default 32. */
  size?: number;
  color?: string;
  /** Keep the color even in the mono theme. */
  keepColor?: boolean;
  align?: "center" | "left";
}

/** Horizontal scale, vertical scale, x, y. MathJax never rotates glyphs, so this is all a transform needs. */
type Matrix = [number, number, number, number];
/** One glyph or rule of a typeset formula. `char` pairs it with the same shape in the next step. */
interface Part { char: string; markup: string; m: Matrix }
/** Units are 1/1000 em, `y` grows downward and the baseline is 0. */
interface Formula { parts: Part[]; x0: number; x1: number }

/** Height of the line that fraction bars and minus signs sit on: the anchor of a formula. */
const AXIS = 250;

let typesetter: ((tex: string) => Formula) | undefined;
const cache = new Map<string, Formula>();

const then = ([sx, sy, x, y]: Matrix, [a, b, c, d]: Matrix): Matrix => [sx * a, sy * b, x + sx * c, y + sy * d];

function parse(transform: string | undefined): Matrix {
  let m: Matrix = [1, 1, 0, 0];
  for (const [, name, list] of (transform ?? "").matchAll(/(\w+)\(([^)]*)\)/g)) {
    const v = list!.split(/[\s,]+/).filter(Boolean).map(Number);
    if (name === "translate") m = then(m, [1, 1, v[0]!, v[1] ?? 0]);
    else if (name === "scale") m = then(m, [v[0]!, v[1] ?? v[0]!, 0, 0]);
    else if (name === "matrix" && !v[1] && !v[2]) m = then(m, [v[0]!, v[3]!, v[4]!, v[5]!]);
    else throw new Error(`latex: unsupported transform "${transform}"`);
  }
  return m;
}

/** MathJax is large, so it is loaded the first time a formula is used. */
function load(): (tex: string) => Formula {
  const require = createRequire(import.meta.url);
  const js = (path: string) => require(`@mathjax/src/js/${path}.js`);
  const { mathjax } = js("mathjax");
  const { TeX } = js("input/tex");
  const { SVG } = js("output/svg");
  const { liteAdaptor } = js("adaptors/liteAdaptor");
  const { RegisterHTMLHandler } = js("handlers/html");
  const packages = ["base", "ams", "newcommand", "boldsymbol", "mhchem", "cancel", "color"];
  for (const name of ["base/BaseConfiguration", "ams/AmsConfiguration", "newcommand/NewcommandConfiguration", "boldsymbol/BoldsymbolConfiguration", "mhchem/MhchemConfiguration", "cancel/CancelConfiguration", "color/ColorConfiguration"]) js(`input/tex/${name}`);
  mathjax.asyncLoad = require;
  mathjax.asyncIsSynchronous = true;
  const adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);
  const output = new SVG({ fontCache: "none" });
  const document = mathjax.document("", {
    InputJax: new TeX({ packages, formatError: (_: unknown, error: Error) => { throw error; } }),
    OutputJax: output,
  });
  output.font.addExtension(require("@mathjax/mathjax-mhchem-font-extension/js/svg.js").MathJaxMhchemFontExtension);
  output.font.loadDynamicFilesSync();

  const read = (node: any, m: Matrix, paint: string, parts: Part[]): void => {
    const kind: string = adaptor.kind(node);
    if (kind === "#text" || kind === "#comment") return;
    const get = (name: string): string | undefined => adaptor.getAttribute(node, name) || undefined;
    const here = then(m, parse(get("transform")));
    // Colors set by \color and friends sit on a parent group.
    let inherited = paint;
    for (const name of ["fill", "stroke", "stroke-width"]) {
      const value = get(name);
      if (value && value !== "currentColor" && !(name === "stroke-width" && value === "0")) inherited += ` ${name}="${value}"`;
    }
    const keep = (char: string, markup: string, at: Matrix) => parts.push({ char, markup: inherited ? `<g${inherited}>${markup}</g>` : markup, m: at });
    if (kind === "g") for (const child of adaptor.childNodes(node)) read(child, here, inherited, parts);
    else if (kind === "path") {
      const d = get("d");
      if (d) keep(get("data-c") ?? d, `<path d="${d}"/>`, here);
    } else if (kind === "rect") {
      // Drawn as a unit square, so a fraction bar can stretch while it glides.
      const [x, y, w, h] = ["x", "y", "width", "height"].map((name) => Number(get(name) ?? 0)) as Matrix;
      const look = ["fill", "stroke", "stroke-width", "stroke-dasharray"].flatMap((name) => (get(name) ? [` ${name}="${get(name)}"`] : [])).join("");
      keep(`rect${look}`, `<rect width="1" height="1"${look}/>`, then(here, [w, h, x, y]));
    } else {
      // Anything else (stretched brackets, text, lines of \cancel) is kept whole.
      const markup: string = adaptor.outerHTML(node).replace(/^(<[\w-]+[^>]*?) transform="[^"]*"/, "$1");
      keep(markup, markup, here);
    }
  };

  return (tex) => {
    const container = document.convert(tex, { display: true });
    const svg = adaptor.childNodes(container).find((child: unknown) => adaptor.kind(child) === "svg");
    const [x0, , width] = String(adaptor.getAttribute(svg, "viewBox")).split(" ").map(Number) as Matrix;
    const parts: Part[] = [];
    for (const child of adaptor.childNodes(svg)) read(child, [1, 1, 0, 0], "", parts);
    return { parts, x0, x1: x0 + width };
  };
}

function typeset(tex: string): Formula {
  let formula = cache.get(tex);
  if (!formula) {
    typesetter ??= load();
    try {
      formula = typesetter(tex);
    } catch (error) {
      throw new Error(`latex: ${(error as Error).message} in "${tex}"`);
    }
    cache.set(tex, formula);
  }
  return formula;
}

/**
 * A formula written in LaTeX, drawn as vector shapes. With several steps, `state.param` is the step
 * (as in `equation`): shapes that appear in both lines glide to their new place, the rest fade.
 * Use `String.raw` so backslashes need no doubling.
 */
export class Latex extends SceneObject {
  readonly steps: string[];
  private readonly formulas: Formula[];
  private readonly pairs: Map<number, number>[];

  constructor(steps: string | readonly string[], private readonly options: LatexOptions = {}) {
    super();
    this.steps = typeof steps === "string" ? [steps] : [...steps];
    if (!this.steps.length) throw new Error("latex: give at least one formula.");
    this.formulas = this.steps.map(typeset);
    this.pairs = this.formulas.slice(0, -1).map((f, i) => match(f.parts, this.formulas[i + 1]!.parts));
  }

  primitives(): Primitive[] {
    const last = this.steps.length - 1;
    const p = Math.max(0, Math.min(last, this.state.param));
    const k = Math.min(Math.floor(p), Math.max(0, last - 1));
    const u = last === 0 ? 0 : smooth(p - k);
    const placed = (f: Formula): Matrix[] => {
      const dx = this.options.align === "left" ? -f.x0 : -(f.x0 + f.x1) / 2;
      return f.parts.map(({ m }) => [m[0], m[1], m[2] + dx, m[3] + AXIS]);
    };
    const from = this.formulas[k]!;
    const to = last === 0 ? { parts: [], x0: 0, x1: 0 } : this.formulas[k + 1]!;
    const a = placed(from), b = placed(to);
    const pairs = last === 0 ? new Map<number, number>() : this.pairs[k]!;
    const revealed = this.state.progress < 1 ? Math.floor(from.parts.length * this.state.progress + 1e-6) : Infinity;
    const n = (v: number) => Math.round(v * 1000) / 1000;
    let body = "";
    const put = (part: Part, [sx, sy, x, y]: Matrix, opacity: number) => {
      if (opacity < 0.01) return;
      const fade = opacity < 0.999 ? ` opacity="${n(opacity)}"` : "";
      body += `<g transform="matrix(${n(sx)} 0 0 ${n(sy)} ${n(x)} ${n(y)})"${fade}>${part.markup}</g>`;
    };
    from.parts.forEach((part, i) => {
      if (i >= revealed) return;
      const j = pairs.get(i);
      const m = a[i]!;
      if (j === undefined) return put(part, [m[0], m[1], m[2], m[3] - 400 * u], 1 - smooth(clamp(u * 2)));
      const moved = m.map((v, c) => v + (b[j]![c]! - v) * u) as Matrix;
      const next = to.parts[j]!;
      if (next.markup === part.markup) return put(part, moved, 1);
      // The next line colors this shape differently: blend it in on the way, so it ends in the new color.
      if (u < 1) put(part, moved, 1);
      put(next, moved, u);
    });
    const arriving = new Set(pairs.values());
    to.parts.forEach((part, j) => {
      const m = b[j]!;
      if (!arriving.has(j)) put(part, [m[0], m[1], m[2], m[3] + 400 * (1 - u)], smooth(clamp((u - 0.5) * 2)));
    });
    if (!body) return [];
    return [{ kind: "svg", at: this.options.at ?? [0, 0, 0], body, scale: (this.options.size ?? 32) / 1000, color: this.options.color ?? "#ffffff", keepColor: this.options.keepColor, screen: this.options.screen }];
  }
}

export const latex = (steps: string | readonly string[], options?: LatexOptions): Latex => new Latex(steps, options);

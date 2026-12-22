import { SceneObject, type Primitive } from "../core/object.js";
import { lerp, type Vec3 } from "../core/vec3.js";

const PAIR = { A: "T", T: "A", G: "C", C: "G" } as const;
const COLOR = { A: "#4ade80", T: "#f87171", G: "#fbbf24", C: "#60a5fa" } as const;

export type Base = keyof typeof PAIR;

export function complement(sequence: string): string {
  return [...sequence.toUpperCase()]
    .map((b) => {
      if (!(b in PAIR)) throw new Error(`Invalid nucleotide: "${b}" (only A, T, G, C)`);
      return PAIR[b as Base];
    })
    .join("");
}

/** Hydrogen bonds in a DNA segment: 2 per A–T pair, 3 per G–C pair. */
export function hydrogenBonds(sequence: string): number {
  complement(sequence);
  return [...sequence.toUpperCase()].reduce((s, b) => s + (b === "A" || b === "T" ? 2 : 3), 0);
}

/** B-form double helix (units: nm): 10 base pairs per turn, 0.34 nm rise per pair, 2 nm diameter. */
export class DNA extends SceneObject {
  readonly sequence: string;
  private readonly partner: string;

  constructor(sequence: string) {
    super();
    this.sequence = sequence.toUpperCase();
    this.partner = complement(this.sequence);
  }

  get length(): number {
    return this.sequence.length * 0.34;
  }

  primitives(): Primitive[] {
    const out: Primitive[] = [];
    const n = this.sequence.length;
    const at = (i: number, strand: 0 | 1): Vec3 => {
      // The strands are offset by 150°, which creates the major and minor grooves.
      const a = (i * 36 + strand * 150) * (Math.PI / 180);
      return [Math.cos(a), Math.sin(a), i * 0.34 - this.length / 2];
    };
    for (let i = 0; i < n; i++) {
      const a = at(i, 0);
      const b = at(i, 1);
      const m = lerp(a, b, 0.5);
      const bases = [this.sequence[i] as Base, this.partner[i] as Base];
      [a, b].forEach((p, s) => {
        out.push({ kind: "path", points: [p, m], color: COLOR[bases[s]!], width: 7 });
        out.push({ kind: "ball", center: p, radius: 0.15, color: "#a78bfa" });
      });
      if (i + 1 < n) {
        for (const s of [0, 1] as const) {
          for (let k = 0; k < 4; k++) {
            out.push({
              kind: "path",
              points: [at(i + k / 4, s), at(i + (k + 1) / 4, s)],
              color: "#c4b5fd",
              width: 6,
            });
          }
        }
      }
    }
    return out;
  }
}

export const dna = (sequence: string): DNA => new DNA(sequence);

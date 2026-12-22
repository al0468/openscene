import { SceneObject, type Primitive } from "../core/object.js";
import { add, cross, lerp, mul, norm, sub, type Vec3 } from "../core/vec3.js";

const ELEMENTS = {
  H: { color: "#e2e8f0", radius: 0.25 },
  C: { color: "#64748b", radius: 0.38 },
  N: { color: "#3b82f6", radius: 0.37 },
  O: { color: "#ef4444", radius: 0.36 },
} as const;

export type Element = keyof typeof ELEMENTS;

export interface Atom {
  element: Element;
  /** Position in ångströms. */
  at: Vec3;
}

export class Molecule extends SceneObject {
  constructor(readonly atoms: Atom[], readonly bonds: [number, number, number][]) {
    super();
  }

  primitives(camera: Parameters<SceneObject["primitives"]>[0]): Primitive[] {
    const out: Primitive[] = [];
    for (const [i, j, order] of this.bonds) {
      const from = this.atoms[i]!;
      const to = this.atoms[j]!;
      // Bonds start at the sphere surface so they do not cover the atoms.
      const dir = norm(sub(to.at, from.at));
      const a = add(from.at, mul(dir, ELEMENTS[from.element].radius * 0.85));
      const b = sub(to.at, mul(dir, ELEMENTS[to.element].radius * 0.85));
      const side = mul(norm(cross(sub(b, a), camera.toViewer)), 0.14);
      for (let k = 0; k < order; k++) {
        const shift = mul(side, k - (order - 1) / 2);
        // Split bonds into pieces for more accurate depth sorting.
        for (let s = 0; s < 6; s++) {
          out.push({
            kind: "path",
            points: [add(lerp(a, b, s / 6), shift), add(lerp(a, b, (s + 1) / 6), shift)],
            color: "#cbd5e1",
            width: 8,
          });
        }
      }
    }
    for (const { element, at } of this.atoms) {
      out.push({ kind: "ball", center: at, radius: ELEMENTS[element].radius, color: ELEMENTS[element].color });
      out.push({ kind: "label", at, text: element, color: "#0f172a", size: 22 });
    }
    return out;
  }
}

const rad = (d: number) => (d * Math.PI) / 180;

/** H₂O: O–H 0.958 Å, HOH angle 104.5°. */
export function water(): Molecule {
  const d = 0.958;
  const half = rad(104.5 / 2);
  return new Molecule(
    [
      { element: "O", at: [0, 0, 0] },
      { element: "H", at: [0, d * Math.sin(half), -d * Math.cos(half)] },
      { element: "H", at: [0, -d * Math.sin(half), -d * Math.cos(half)] },
    ],
    [[0, 1, 1], [0, 2, 1]],
  );
}

/** CO₂: linear, C=O 1.163 Å. */
export function carbonDioxide(): Molecule {
  return new Molecule(
    [
      { element: "C", at: [0, 0, 0] },
      { element: "O", at: [0, 1.163, 0] },
      { element: "O", at: [0, -1.163, 0] },
    ],
    [[0, 1, 2], [0, 2, 2]],
  );
}

/** CH₄: regular tetrahedron, C–H 1.087 Å. */
export function methane(): Molecule {
  const k = 1.087 / Math.sqrt(3);
  const corners: Vec3[] = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
  return new Molecule(
    [{ element: "C", at: [0, 0, 0] }, ...corners.map((c): Atom => ({ element: "H", at: mul(c, k) }))],
    [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]],
  );
}

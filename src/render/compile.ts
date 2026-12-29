import type { Camera } from "../core/camera.js";
import type { Primitive, SceneObject } from "../core/object.js";
import { add, cross, mul, norm, type Vec3 } from "../core/vec3.js";
import { CHAR_WIDTH, truncate, themed, type Theme } from "./style.js";
import { TextureImage } from "./image.js";
import type { ImageSpec, MaterialSpec, MeshSpec, NodeSpec, TextSpec } from "./spec.js";

export interface Compiled {
  nodes: NodeSpec[];
  texts: TextSpec[];
  /** Formulas and other SVG pinned to world points, in screen coordinates. */
  svg: string;
  /** Pictures the meshes refer to, by key. */
  images: Record<string, ImageSpec>;
}

const MUTED_BACKGROUND = "#1b1a18";

/** Outline circle of a sphere, facing the camera. */
function ring(center: Vec3, radius: number, towardsEye: Vec3): Vec3[] {
  const helper: Vec3 = Math.abs(towardsEye[2]) > 0.999 ? [1, 0, 0] : [0, 0, 1];
  const u = norm(cross(helper, towardsEye));
  const w = cross(towardsEye, u);
  return Array.from({ length: 49 }, (_, i) => {
    const t = (i / 48) * 2 * Math.PI;
    return add(center, add(mul(u, radius * Math.cos(t)), mul(w, radius * Math.sin(t))));
  });
}

/** Moves the picture of a material into `images` and leaves its key behind. */
function register(material: MaterialSpec | undefined, images: Record<string, ImageSpec>): MeshSpec["material"] {
  if (!material?.image) return material as MeshSpec["material"];
  const { image, ...look } = material;
  if (!(image instanceof TextureImage)) throw new TypeError("material.image must be made with textureImage()");
  images[image.key] = image.spec;
  return { ...look, image: image.key };
}

/** Turns what the objects draw at this moment into data for the browser renderer. */
export function compileObjects(objects: readonly SceneObject[], camera: Camera, theme: Theme): Compiled {
  const nodes: NodeSpec[] = [];
  const texts: TextSpec[] = [];
  let svg = "";
  const images: Record<string, ImageSpec> = {};
  const lists = objects.map((o) => o.primitives(camera) as Primitive[]);
  const hasSolids = lists.some((list) => list.some((p) => (p.kind === "mesh" && (p.edges || p.occlude)) || (p.kind === "face" && p.occlude)));
  const mono = theme === "mono";

  objects.forEach((object, oi) => {
    const { opacity, progress } = object.state;
    if (opacity <= 0 || progress <= 0) return;
    lists[oi]!.forEach((prim, pi) => {
      const id = `${oi}.${pi}`;
      switch (prim.kind) {
        case "path": {
          const points = truncate(prim.points.map((p) => object.place(p)), progress);
          if (points.length < 2) return;
          nodes.push({
            type: "line", id, points,
            color: prim.keepColor ? prim.color : themed(prim.color, theme),
            width: prim.width ?? 2.5,
            opacity: (prim.opacity ?? 1) * opacity,
            dashed: !!prim.dashed,
            arrow: !!prim.arrow,
            depthTest: prim.autoHide !== false,
            hiddenDashed: hasSolids && prim.autoHide !== false && !prim.dashed,
          });
          return;
        }
        case "tube": {
          const points = prim.points.map((p) => object.place(p));
          const radii = typeof prim.radii === "number" ? points.map(() => prim.radii as number) : prim.radii;
          if (points.length < 2 || radii.length !== points.length) throw new RangeError("tube needs at least two points and one radius for each");
          nodes.push({ type: "tube", id, points, radii, color: prim.keepColor ? prim.color : themed(prim.color, theme), opacity: (prim.opacity ?? 1) * opacity });
          return;
        }
        case "svg": {
          let [x, y] = prim.screen ?? [0, 0];
          let scale = prim.scale;
          if (!prim.screen) {
            const at = object.place(prim.at);
            const c = camera.project(at);
            if (c.x > 1e6) return;
            [x, y] = [c.x, c.y];
            scale *= camera.magnification(at);
          }
          const color = prim.keepColor ? prim.color : themed(prim.color, theme);
          svg += `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale})" color="${color}" fill="${color}" stroke="${color}" stroke-width="0" opacity="${(prim.opacity ?? 1) * opacity}">${prim.body}</g>`;
          return;
        }
        case "sprite": {
          const size = typeof prim.size === "number" ? ([prim.size, prim.size] as const) : prim.size;
          nodes.push({
            type: "sprite", id, position: object.place(prim.at), size, rotation: prim.rotation ?? 0, texture: prim.texture,
            color: prim.keepColor ? prim.color : themed(prim.color, theme), opacity: (prim.opacity ?? 1) * opacity, intensity: prim.intensity ?? 1,
            additive: !!prim.additive, flat: !!prim.flat, depthTest: prim.depthTest !== false,
          });
          return;
        }
        case "ribbon": {
          if (prim.left.length !== prim.right.length) throw new RangeError("ribbon needs the same number of points on both sides");
          if (prim.left.length < 2) return;
          nodes.push({
            type: "ribbon", id, left: prim.left.map((p) => object.place(p)), right: prim.right.map((p) => object.place(p)),
            alphas: prim.alphas ?? prim.left.map(() => 1), color: prim.keepColor ? prim.color : themed(prim.color, theme), opacity: (prim.opacity ?? 1) * opacity,
            intensity: prim.intensity ?? 1, additive: !!prim.additive, depthTest: prim.depthTest !== false,
          });
          return;
        }
        case "face": {
          const points = prim.points.map((p) => object.place(p));
          nodes.push({
            type: "mesh", id, geometry: { kind: "polygon", points }, position: [0, 0, 0],
            color: prim.keepColor ? prim.color : themed(prim.color, theme),
            opacity: prim.opacity * opacity * progress * (mono && !prim.keepColor ? 0.4 : 1),
            shading: "flat",
            occlude: prim.occlude,
          });
          return;
        }
        case "ball": {
          const center = object.place(prim.center);
          const radius = prim.radius * progress;
          const alpha = (prim.opacity ?? 1) * opacity;
          const plain = mono && !prim.keepColor;
          const hollow = plain && !prim.solid;
          nodes.push({
            type: "mesh", id, geometry: { kind: "sphere", radius }, position: center,
            color: hollow ? MUTED_BACKGROUND : plain ? "#ffffff" : prim.color,
            opacity: alpha, shading: plain && prim.solid ? "flat" : "lit",
          });
          if (hollow) nodes.push({ type: "line", id: `${id}r`, points: ring(center, radius, camera.viewDirection(center)), color: "#ffffff", width: 2, opacity: alpha, depthTest: false });
          return;
        }
        case "mesh": {
          const color = prim.keepColor ? prim.color : themed(prim.color, theme);
          nodes.push({
            type: "mesh", id, geometry: prim.geometry, position: object.place(prim.at),
            rotation: [prim.rotation?.[0] ?? 0, prim.rotation?.[1] ?? 0, (prim.rotation?.[2] ?? 0) + (object.state.angle * Math.PI) / 180],
            scale: prim.scale, color, opacity: (prim.opacity ?? 1) * opacity, shading: prim.shading ?? "lit",
            occlude: prim.occlude,
            material: register(prim.material, images),
            edges: prim.edges && { color: prim.keepColor ? prim.edges.color : themed(prim.edges.color, theme), width: prim.edges.width ?? 2.5, hiddenOpacity: prim.edges.hiddenOpacity ?? 0.5 },
          });
          return;
        }
        case "voxels": {
          nodes.push({ type: "voxels", id, blocks: prim.blocks, position: object.place(prim.at), size: prim.size ?? 1, opacity: (prim.opacity ?? 1) * opacity });
          return;
        }
        case "label": {
          const chars = Array.from(prim.text.normalize("NFC"));
          const shown = prim.fixed ? chars.length : Math.floor(chars.length * progress + 1e-6);
          if (shown === 0) return;
          const at = object.place(prim.at);
          const c = camera.project(at);
          if (c.x > 1e6) return;
          const size = (prim.size ?? 24) * camera.magnification(at);
          texts.push({
            id, size, opacity: (prim.opacity ?? 1) * opacity,
            x: c.x + (prim.dx ?? 0) - (chars.length * size * CHAR_WIDTH) / 2,
            y: c.y + (prim.dy ?? 0),
            text: chars.slice(0, shown).join(""),
            color: prim.keepColor ? prim.color : themed(prim.color, theme),
          });
          return;
        }
      }
    });
  });
  return { nodes, texts, svg, images };
}

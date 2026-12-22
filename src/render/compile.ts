import type { Camera } from "../core/camera.js";
import type { Primitive, SceneObject } from "../core/object.js";
import { add, cross, mul, norm, type Vec3 } from "../core/vec3.js";
import { CHAR_WIDTH, truncate, themed, type Theme } from "./style.js";
import type { LineSpec, MeshSpec, TextSpec, VoxelSpec } from "./spec.js";

export interface Compiled {
  nodes: (LineSpec | MeshSpec | VoxelSpec)[];
  texts: TextSpec[];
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

/** Turns what the objects draw at this moment into data for the browser renderer. */
export function compileObjects(objects: readonly SceneObject[], camera: Camera, theme: Theme): Compiled {
  const nodes: (LineSpec | MeshSpec | VoxelSpec)[] = [];
  const texts: TextSpec[] = [];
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
          const hollow = mono && !prim.solid;
          nodes.push({
            type: "mesh", id, geometry: { kind: "sphere", radius }, position: center,
            color: hollow ? MUTED_BACKGROUND : mono ? "#ffffff" : prim.color,
            opacity: alpha, shading: mono && prim.solid ? "flat" : "lit",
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
            material: prim.material,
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
  return { nodes, texts };
}

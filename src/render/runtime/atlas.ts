/// <reference lib="dom" />
// Browser side: paints the pixel-art tile atlas and builds the mesh of a voxel group (hidden faces are skipped).
import * as THREE from "three";
import { TILES, blockTiles, type TileName, type VoxelBlock } from "../../core/blocks.js";

const SIZE = 16;
type Rgb = readonly [number, number, number];

/** Small deterministic hash so every run paints the same pixels. */
function hash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

const shade = (c: Rgb, k: number): string => `rgb(${Math.max(0, Math.min(255, Math.round(c[0] * k)))},${Math.max(0, Math.min(255, Math.round(c[1] * k)))},${Math.max(0, Math.min(255, Math.round(c[2] * k)))})`;

function paint(ctx: CanvasRenderingContext2D, ox: number, tile: TileName, seed: number): void {
  const px = (x: number, y: number, color: string) => { ctx.fillStyle = color; ctx.fillRect(ox + x, y, 1, 1); };
  const noisy = (base: Rgb, spread: number, x: number, y: number) => shade(base, 1 + (hash(x, y, seed) - 0.5) * spread);
  const DIRT: Rgb = [134, 96, 67];
  const GRASS: Rgb = [96, 160, 56];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      switch (tile) {
        case "grass_top": px(x, y, noisy(GRASS, 0.3, x, y)); break;
        case "dirt": px(x, y, noisy(DIRT, 0.3, x, y)); break;
        case "grass_side": {
          const depth = 3 + Math.floor(hash(x, 0, seed + 7) * 3);
          px(x, y, y < depth ? noisy(GRASS, 0.3, x, y) : noisy(DIRT, 0.3, x, y));
          break;
        }
        case "stone": {
          const blotch = hash(Math.floor(x / 3), Math.floor(y / 3), seed + 3) > 0.62 ? 0.82 : 1;
          px(x, y, shade([128, 128, 128], blotch * (1 + (hash(x, y, seed) - 0.5) * 0.18)));
          break;
        }
        case "sand": px(x, y, noisy([219, 207, 142], 0.16, x, y)); break;
        case "water": {
          const wave = Math.sin((x + y * 0.6) * 0.9 + hash(x, y, seed) * 0.8) * 0.5 + 0.5;
          px(x, y, shade([52, 100, 210], 0.85 + wave * 0.3));
          break;
        }
        case "log_side": {
          const streak = 0.78 + hash(x, 0, seed + 5) * 0.3;
          px(x, y, shade([110, 85, 50], streak * (1 + (hash(x, y, seed) - 0.5) * 0.12)));
          break;
        }
        case "log_top": {
          const ring = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
          const edge = ring > 6.5;
          px(x, y, edge ? shade([110, 85, 50], 0.9) : shade([176, 140, 86], 0.85 + (Math.floor(ring) % 2) * 0.22));
          break;
        }
        case "leaves": px(x, y, hash(x, y, seed) > 0.78 ? "rgb(28,70,22)" : noisy([52, 120, 38], 0.5, x, y)); break;
        case "planks": {
          const line = y % 4 === 3;
          px(x, y, line ? shade([120, 88, 48], 0.75) : noisy([176, 138, 84], 0.14, x, y));
          break;
        }
        case "coal": {
          const spot = hash(Math.floor(x / 2), Math.floor(y / 2), seed + 11) > 0.8 && hash(x, y, seed + 2) > 0.25;
          px(x, y, spot ? "rgb(32,32,34)" : shade([128, 128, 128], 1 + (hash(x, y, seed) - 0.5) * 0.18));
          break;
        }
      }
    }
  }
}

let atlas: THREE.CanvasTexture | undefined;

/** One row of 16×16 tiles, nearest-neighbour filtered so the pixels stay crisp. */
export function tileAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const canvas = document.createElement("canvas");
  canvas.width = SIZE * TILES.length;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  TILES.forEach((tile, i) => paint(ctx, i * SIZE, tile, i + 1));
  atlas = new THREE.CanvasTexture(canvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.magFilter = THREE.NearestFilter;
  atlas.minFilter = THREE.NearestFilter;
  atlas.generateMipmaps = false;
  return atlas;
}

// Corner offsets (counter-clockwise seen from outside), the neighbour to test, and a brightness for the face.
const FACES = [
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], k: 1.0, part: "top" },
  { n: [0, 0, -1], c: [[0, 1, 0], [1, 1, 0], [1, 0, 0], [0, 0, 0]], k: 0.5, part: "bottom" },
  { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], k: 0.8, part: "side" },
  { n: [-1, 0, 0], c: [[0, 1, 0], [0, 0, 0], [0, 0, 1], [0, 1, 1]], k: 0.8, part: "side" },
  { n: [0, 1, 0], c: [[1, 1, 0], [0, 1, 0], [0, 1, 1], [1, 1, 1]], k: 0.68, part: "side" },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], k: 0.68, part: "side" },
] as const;

/** Geometry of a group of blocks. Faces between two solid blocks are left out; water never hides its neighbours. */
export function voxelGeometry(blocks: readonly VoxelBlock[]): THREE.BufferGeometry {
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const solid = new Set<string>();
  for (const [x, y, z, block] of blocks) if (block !== "water") solid.add(key(x, y, z));
  const waterSet = new Set<string>();
  for (const [x, y, z, block] of blocks) if (block === "water") waterSet.add(key(x, y, z));

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const n = TILES.length;
  for (const [x, y, z, block] of blocks) {
    const tiles = blockTiles(block);
    for (const face of FACES) {
      const nx = x + face.n[0], ny = y + face.n[1], nz = z + face.n[2];
      const hidden = block === "water" ? solid.has(key(nx, ny, nz)) || waterSet.has(key(nx, ny, nz)) : solid.has(key(nx, ny, nz));
      if (hidden) continue;
      const index = TILES.indexOf(tiles[face.part]);
      const u0 = index / n, u1 = (index + 1) / n;
      const base = positions.length / 3;
      const uv: [number, number][] = [[u0, 0], [u1, 0], [u1, 1], [u0, 1]];
      face.c.forEach((corner, i) => {
        positions.push(x + corner[0], y + corner[1], z + corner[2]);
        uvs.push(uv[i]![0], uv[i]![1]);
        colors.push(face.k, face.k, face.k);
      });
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  return g;
}

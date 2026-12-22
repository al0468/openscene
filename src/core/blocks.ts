/**
 * Block types for voxel scenes (Minecraft-style cubes). The textures are small pixel-art tiles painted by the
 * library itself (see render/runtime/atlas.ts), so nothing here is copied from any game.
 */
export const BLOCK_NAMES = ["grass", "dirt", "stone", "sand", "water", "log", "leaves", "planks", "coal"] as const;
export type BlockName = (typeof BLOCK_NAMES)[number];

/** One block: integer grid position (the block fills x..x+1, y..y+1, z..z+1) and its type. */
export type VoxelBlock = readonly [x: number, y: number, z: number, block: BlockName];

/** Tile used on each side of a block: top (+z), bottom (-z) and the four sides. */
export const TILES = ["grass_top", "grass_side", "dirt", "stone", "sand", "water", "log_top", "log_side", "leaves", "planks", "coal"] as const;
export type TileName = (typeof TILES)[number];

export function blockTiles(block: BlockName): { top: TileName; bottom: TileName; side: TileName } {
  switch (block) {
    case "grass": return { top: "grass_top", bottom: "dirt", side: "grass_side" };
    case "log": return { top: "log_top", bottom: "log_top", side: "log_side" };
    case "coal": return { top: "coal", bottom: "coal", side: "coal" };
    default: return { top: block, bottom: block, side: block };
  }
}

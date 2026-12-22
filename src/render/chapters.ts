import { existsSync } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import type { Scene } from "../core/scene.js";
import { concatVideos } from "./video.js";

export interface ChapterOptions {
  /** Folder for the finished chapters (default: next to the output). */
  dir?: string;
  /** Called after each chapter is ready (it was rendered or found in the cache). */
  onChapter?: (index: number, total: number, cached: boolean) => void;
}

/**
 * Renders each scene to its own file and joins them without re-encoding. Chapters that already
 * exist on disk are skipped, so after editing one scene you delete only its file and render again.
 * Returns the list of chapter files.
 */
export async function renderChapters(scenes: Scene[], output: string, options: ChapterOptions = {}): Promise<string[]> {
  const dir = options.dir ?? output.replace(/\.mp4$/, "") + "-chapters";
  await mkdir(dir, { recursive: true });
  const files: string[] = [];
  for (const [i, scene] of scenes.entries()) {
    const file = `${dir}/${String(i).padStart(2, "0")}.mp4`;
    files.push(file);
    const cached = existsSync(file);
    if (!cached) {
      await scene.render(`${file}.part.mp4`);
      await rename(`${file}.part.mp4`, file);
    }
    options.onChapter?.(i, scenes.length, cached);
  }
  await concatVideos(files, output);
  return files;
}

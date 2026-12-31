import { rename, rm } from "node:fs/promises";
import { extname } from "node:path";

/**
 * Lets `write` fill a temporary file and puts it at `output` only when that succeeded,
 * so a failure never leaves a cut-off file and never damages an older good one.
 */
export async function writeThenRename(output: string, write: (temporary: string) => Promise<void>): Promise<void> {
  // ffmpeg picks the container from the extension, so the temporary file keeps it.
  const temporary = `${output}.${process.pid}.partial${extname(output) || ".mp4"}`;
  try {
    await write(temporary);
    await rename(temporary, output);
  } finally {
    await rm(temporary, { force: true });
  }
}

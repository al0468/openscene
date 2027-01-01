import { readFileSync } from "node:fs";

/**
 * Loads a JSON file of texts (titles, captions, labels) so a video's wording lives apart from its code.
 * The file may nest objects; look values up with dotted keys: `T("battle.charge")`.
 * A missing key throws with the key's name, so a typo never silently renders an empty caption.
 */
export function loadTexts(file: string | URL): (key: string) => string {
  const data: unknown = JSON.parse(readFileSync(file, "utf8"));
  return (key) => {
    let node: unknown = data;
    for (const part of key.split(".")) {
      if (typeof node !== "object" || node === null || !(part in node)) throw new Error(`Missing text "${key}" in ${String(file)}`);
      node = (node as Record<string, unknown>)[part];
    }
    if (typeof node !== "string") throw new Error(`Text "${key}" in ${String(file)} is not a string`);
    return node;
  };
}

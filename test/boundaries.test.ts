import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The built library, so that type-only imports (which disappear) do not count. */
const root = fileURLToPath(new URL("../src", import.meta.url));

const SUBJECTS = ["math", "physics", "chemistry", "biology", "astronomy", "history", "characters", "fx"];
/** Which folders each part of the library may import from, besides its own. */
const ALLOWED: Record<string, string[]> = {
  core: ["audio"],
  audio: [],
  // `physics` is the one subject that others build on.
  ...Object.fromEntries(SUBJECTS.map((s) => [s, ["core", "audio", "physics"]])),
};
/** Outside packages, and the known exceptions that still need Node. */
const PACKAGES = /^(three$|@mathjax\/)/;
const EXCEPTIONS = new Set(["math/latex.js node:module"]);

test("the core and the subjects import only what they are allowed to", () => {
  const wrong: string[] = [];
  for (const [part, allowed] of Object.entries(ALLOWED)) {
    for (const name of readdirSync(join(root, part)).filter((f) => f.endsWith(".js"))) {
      const file = join(root, part, name);
      const code = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
      for (const [, target] of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)"([^"]+)"/g)) {
        const from = `${part}/${name}`;
        const ok = target!.startsWith(".")
          ? [part, ...allowed].includes(relative(root, resolve(dirname(file), target!)).split(/[\\/]/)[0]!)
          : PACKAGES.test(target!);
        if (!ok && !EXCEPTIONS.has(`${from} ${target}`)) wrong.push(`${from} -> ${target}`);
      }
    }
  }
  assert.deepEqual(wrong, []);
});

test("the renderer uses the core and nothing else of the library", () => {
  const wrong: string[] = [];
  for (const name of readdirSync(join(root, "render"), { recursive: true }) as string[]) {
    if (!name.endsWith(".js")) continue;
    const file = join(root, "render", name);
    const code = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
    for (const [, target] of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)"([^"]+)"/g)) {
      if (!target!.startsWith(".")) continue; // outside packages and Node are the renderer's job
      const folder = relative(root, resolve(dirname(file), target!)).split(/[\\/]/)[0]!;
      if (folder !== "render" && folder !== "core") wrong.push(`render/${name} -> ${target}`);
    }
  }
  assert.deepEqual(wrong, []);
});

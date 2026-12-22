import { test } from "node:test";
import assert from "node:assert/strict";
import { bundledFontCss, BUNDLED_FONT } from "../src/render/fonts.js";

test("bundled font covers Vietnamese and Greek", () => {
  const css = bundledFontCss();
  assert.ok(css.includes(BUNDLED_FONT));
  assert.ok(css.includes("U+1EA0-1EF9"), "Vietnamese range");
  assert.ok(css.includes("U+03A3-03FF"), "Greek range");
});

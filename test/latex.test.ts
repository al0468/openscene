import { test } from "node:test";
import assert from "node:assert/strict";
import { Scene, latex, walk, stepThrough, fadeIn, create, mapPoints } from "../src/index.js";

const count = (svg: string) => svg.match(/<path /g)?.length ?? 0;
const flat = (theme: "mono" | "color" = "color") => new Scene({ theme, camera: { azimuth: -90, elevation: 0, scale: 100, target: [0, 0, 0] } });

test("latex draws a formula as vector shapes at its world point", () => {
  const scene = flat();
  scene.add(latex(String.raw`\frac{a}{b}`, { at: [1, 0, 0], size: 40, color: "#ff0000" })).wait(1);
  const svg = scene.frameAt(0.5).overlay;
  assert.match(svg, /translate\(740\.00 360\.00\) scale\(0\.04\)/);
  assert.match(svg, /fill="#ff0000"/);
  assert.equal(count(svg), 2); // a and b
  assert.match(svg, /<rect width="1" height="1"/); // the fraction bar
});

test("mono theme turns formulas white unless keepColor is set", () => {
  const scene = flat("mono");
  scene.add(latex("x", { color: "#ff0000" }), latex("y", { color: "#00ff00", keepColor: true })).wait(1);
  const svg = scene.frameAt(0).overlay;
  assert.doesNotMatch(svg, /#ff0000/);
  assert.match(svg, /#00ff00/);
});

test("latex steps work with stepThrough and walk like an equation", () => {
  const scene = flat();
  const eq = latex(["a+b=c", "a=c-b"]);
  scene.add(eq).play(stepThrough(eq, 1, 1));
  const first = scene.frameAt(0.5).overlay, middle = scene.frameAt(1.5).overlay, last = scene.frameAt(2.9).overlay;
  assert.equal(count(first), 5);
  assert.equal(count(last), 5);
  assert.notEqual(first, last);
  assert.match(middle, /opacity="0\.\d+"|matrix/);

  const other = flat();
  walk(other, latex(["x^2", "2x"]), ["one", "two"]);
  assert.equal(count(other.frameAt(other.duration - 0.1).overlay), 2);
});

test("latex fades, reveals shape by shape and can be mapped like other primitives", () => {
  const scene = flat();
  const f = latex("abcd");
  scene.play(create(f, 1));
  assert.equal(count(scene.frameAt(0.5).overlay), 2);
  const g = latex("z", { at: [0, 0, 0] });
  scene.play(fadeIn(g, 1));
  assert.match(scene.frameAt(1.5).overlay, /opacity="0\.5"/);
  const moved = mapPoints(g.primitives(), () => [3, 0, 0]);
  assert.equal(moved[0]!.kind === "svg" && moved[0]!.at[0], 3);
});

test("colors, chemistry and Vietnamese text typeset", () => {
  const scene = flat();
  scene.add(latex(String.raw`\textcolor{#f87171}{m} \ce{H2O} \text{ệ}`)).wait(1);
  const svg = scene.frameAt(0).overlay;
  assert.match(svg, /#f87171/);
  assert.equal(count(svg), 5); // m, H, 2, O, ệ
});

test("a mistake in the formula is reported, not drawn", () => {
  assert.throws(() => latex(String.raw`\frac{1`), /latex: Missing close brace/);
  assert.throws(() => latex(String.raw`\nothing`), /Undefined control sequence/);
  assert.throws(() => latex([]), /at least one/);
});

test("a shape shared with the previous step takes the color of the step it arrives in", () => {
  const scene = flat();
  const eq = latex([String.raw`a+b`, String.raw`\textcolor{#f87171}{a}+b`]);
  scene.add(eq).play(stepThrough(eq, 1, 1));
  const red = (t: number) => scene.frameAt(t).overlay.match(/#f87171/g)?.length ?? 0;
  assert.equal(red(0.5), 0);
  assert.ok(red(1.5) > 0, "the color blends in while moving");
  assert.ok(red(scene.duration) > 0, "the last step keeps its own color");
  // And back again: the old color must not linger.
  const back = flat();
  const undo = latex([String.raw`\textcolor{#f87171}{a}+b`, String.raw`a+b`]);
  back.add(undo).play(stepThrough(undo, 1, 1));
  assert.doesNotMatch(back.frameAt(back.duration).overlay, /#f87171/);
});

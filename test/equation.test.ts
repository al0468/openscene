import { test } from "node:test";
import assert from "node:assert/strict";
import { Camera, Scene, equation, stepThrough, typeIn, walk, view } from "../src/index.js";

const shown = (eq: ReturnType<typeof equation>, param: number) => {
  eq.state.param = param;
  return eq.primitives().flatMap((p) => (p.kind === "label" ? [{ text: p.text, dx: p.dx ?? 0, opacity: p.opacity ?? 1 }] : []));
};

test("equation morphs: shared characters glide, removed fade out, new fade in", () => {
  const eq = equation(["a+b", "a+c"], { size: 10 });
  const start = shown(eq, 0).map((c) => c.text).join("");
  assert.equal(start, "a+b");
  const mid = shown(eq, 0.5);
  assert.deepEqual(mid.filter((c) => c.opacity === 1).map((c) => c.text), ["a", "+"]);
  assert.equal(shown(eq, 1).map((c) => c.text).join(""), "a+c");
  assert.ok(mid.every((c) => Number.isFinite(c.dx) && c.opacity >= 0 && c.opacity <= 1));
});

test("a shared character moves to its new position", () => {
  const eq = equation(["x + y", "x"], { size: 10 });
  const x0 = shown(eq, 0).find((c) => c.text === "x")!.dx;
  const x1 = shown(eq, 1).find((c) => c.text === "x")!.dx;
  const mid = shown(eq, 0.5).find((c) => c.text === "x")!.dx;
  assert.ok(x0 < x1 && mid > x0 && mid < x1);
});

test("stepThrough holds each line then morphs; typing reveals the first line", () => {
  const eq = equation(["a", "b", "c"]);
  const walk = stepThrough(eq, 2, 1);
  assert.equal(walk.duration, 8);
  const at = (t: number) => (walk.apply(t / walk.duration, undefined as never), eq.state.param);
  assert.equal(at(1.9), 0);
  assert.ok(at(2.5) > 0 && at(2.5) < 1);
  assert.equal(at(4.9), 1);
  assert.equal(at(8), 2);

  const scene = new Scene({ typingSpeed: 10 });
  const typed = equation(["abcd"]);
  scene.play(typeIn(typed, 2));
  typed.state.progress = 0.5;
  assert.equal(typed.primitives().length, 2);
  assert.throws(() => equation([]));
});

test("stacked fractions put numerator above and denominator below, with a bar", () => {
  const eq = equation(["[[ab|c]]", "[[ab|c]] + d"], { size: 20 });
  eq.state.param = 0;
  const cam = new Camera({ azimuth: -90, elevation: 0, scale: 50, target: [0, 0, 0] }, 1280, 720);
  const prims = eq.primitives(cam);
  const a = prims.find((p) => p.kind === "label" && p.text === "a");
  const c = prims.find((p) => p.kind === "label" && p.text === "c");
  assert.ok(a && c && a.kind === "label" && c.kind === "label" && (a.dy ?? 0) < 0 && (c.dy ?? 0) > 0);
  assert.equal(prims.filter((p) => p.kind === "path").length, 1);
  assert.throws(() => walk(new Scene(), eq, ["only one caption"]));
});

test("view converts between screen pixels and world coordinates", () => {
  const v = view({ scale: 50, origin: [-200, 100] });
  const [x, , z] = v.at(-200, 100);
  assert.deepEqual([x, z], [0, 0]);
  const [px, py] = v.pixel(2, 1);
  assert.deepEqual(v.at(px, py).map((n) => Math.round(n * 1e6) / 1e6), [2, 0, 1]);
});

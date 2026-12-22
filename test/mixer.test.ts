import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Scene } from "../src/index.js";
import { envelopeExpression } from "../src/render/audio.js";

/** Evaluates the ffmpeg expression with a tiny interpreter, to check the numbers it produces. */
function evaluate(expression: string, t: number): number {
  const js = expression.replace(/lt\(/g, "lt(").replace(/if\(/g, "iff(");
  const lt = (a: number, b: number) => (a < b ? 1 : 0);
  const iff = (c: number, a: number, b: number) => (c ? a : b);
  return new Function("t", "lt", "iff", `return ${js};`)(t, lt, iff) as number;
}

test("envelope: held before the first key, linear between keys, held after the last", () => {
  const e = envelopeExpression([[0, 0], [2, 0.3], [10, 0.3], [12, 0.7]])!;
  assert.equal(evaluate(e, 0), 0);
  assert.ok(Math.abs(evaluate(e, 1) - 0.15) < 1e-9);
  assert.ok(Math.abs(evaluate(e, 5) - 0.3) < 1e-9);
  assert.ok(Math.abs(evaluate(e, 11) - 0.5) < 1e-9);
  assert.equal(evaluate(e, 100), 0.7);
  assert.equal(evaluate(envelopeExpression([[5, 0.4], [6, 1]])!, 1), 0.4);
  assert.equal(envelopeExpression(undefined), undefined);
});

test("envelope: rejects negative values and keeps unsorted keys in order", () => {
  assert.throws(() => envelopeExpression([[0, -1]]), RangeError);
  const e = envelopeExpression([[10, 1], [0, 0]])!;
  assert.ok(Math.abs(evaluate(e, 5) - 0.5) < 1e-9);
});

test("mute removes one named sound but keeps the others", async () => {
  const dir = await mkdtemp(join(tmpdir(), "os-mute-"));
  const make = (mute?: ("tick" | "typing")[]) => {
    const s = new Scene({ typingSound: 0.5, mute });
    s.sfx("tick", { volume: 1 });
    s.wait(2);
    s.sfx("pop", { volume: 1 });
    s.wait(1);
    return s;
  };
  const all = join(dir, "all.wav"), noTick = join(dir, "notick.wav");
  assert.equal(await make().soundtrack(all), true);
  assert.equal(await make(["tick"]).soundtrack(noTick), true);
  const a = await readFile(all), b = await readFile(noTick);
  assert.equal(a.length, b.length);
  assert.notDeepEqual(a, b);
  const none = new Scene({ mute: ["tick", "typing"] });
  none.sfx("tick");
  none.wait(1);
  assert.equal(await none.soundtrack(join(dir, "none.wav")), false);
  assert.throws(() => new Scene({ mute: ["nope" as never] }), /unknown sound/);
});

test("overlay window and overlayRanges show when an overlay draws", () => {
  const s = new Scene();
  s.wait(10);
  s.overlay(() => "<g>x</g>", { from: 2, to: 5 });
  s.overlay(() => "<g>y</g>");
  const [windowed, always] = s.overlayRanges(0.5);
  assert.deepEqual(windowed, [[2, 5]]);
  assert.deepEqual(always, [[0, 10]]);
  assert.equal(s.frameAt(1).overlay.includes("x"), false);
  assert.equal(s.frameAt(3).overlay.includes("x"), true);
});

test("render with parts: fingerprint changes when the script changes", () => {
  const build = (x: number) => {
    const s = new Scene({ fps: 10 });
    s.wait(4);
    s.overlay((t) => `<g>${t < 2 ? "a" : x}</g>`);
    return s as unknown as { fingerprint(a: number, b: number): string };
  };
  const one = build(1), two = build(2);
  assert.equal(one.fingerprint(0, 2), two.fingerprint(0, 2));
  assert.notEqual(one.fingerprint(2, 4), two.fingerprint(2, 4));
  assert.equal(one.fingerprint(2, 4), build(1).fingerprint(2, 4));
  void writeFile; void readdir;
});

import { schedule } from "../src/index.js";

test("schedule runs events in time order; at() warns when asked to go back", () => {
  const s = new Scene();
  schedule(s, [[4, () => s.caption("late")], [1, () => s.caption("early")], [4, () => s.sfx("pop")]]);
  s.wait(1);
  assert.equal(s.duration, 5);
  assert.equal(s.frameAt(0.5).captions.length, 0);
  assert.equal(s.frameAt(2).captions.length, 1);
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (m: string) => void warnings.push(m);
  try {
    const t = new Scene();
    t.at(5).at(2);
    assert.equal(t.duration, 5);
  } finally {
    console.warn = original;
  }
  assert.equal(warnings.length, 1);
  assert.match(warnings[0]!, /before the script clock/);
  assert.throws(() => schedule(new Scene(), [[-1, () => {}]]), RangeError);
});

import { Layer, show, tween, Rig } from "../src/index.js";

test("show: a layer is hidden before, visible during and gone after its window", () => {
  const s = new Scene({ fps: 10 });
  const layer = new Layer({}, () => [{ kind: "label", at: [0, 0, 0], text: "x", color: "#fff", size: 20, fixed: true } as never]);
  show(s, layer, 1, 4);
  s.wait(6);
  const count = (t: number) => s.frameAt(t).texts.length;
  assert.equal(count(0.5), 0);
  assert.equal(count(2.5) > 0, true);
  assert.equal(count(4.5), 0);
  assert.throws(() => show(new Scene(), layer, 3, 3), RangeError);
});

test("tween moves rig numbers and restores them", () => {
  class R extends Rig { override primitives() { return []; } }
  const r = new R({ a: 0 });
  const t = tween(r, { a: [0, 10] }, 2);
  t.apply(0.5, undefined as never);
  assert.equal(r.f.a, 5);
  r.reset();
  assert.equal(r.f.a, 0);
});

test("contactSheet rejects bad times", async () => {
  const s = new Scene();
  s.wait(2);
  await assert.rejects(s.contactSheet([], "/tmp/x.png"), RangeError);
  await assert.rejects(s.contactSheet([5], "/tmp/x.png"), RangeError);
});

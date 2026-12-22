import { test } from "node:test";
import assert from "node:assert/strict";
import { squad, moving, sinceShot, tank, howitzer, flag, dateClock, counters, dayOfYear, Camera, Dynamic, type Primitive } from "../src/index.js";

const camera = new Camera({ azimuth: -90, elevation: 0, scale: 70, target: [0, 0, 1], distance: 20 } as never, 1280, 720);
const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const prims = (d: Dynamic, param: number): Primitive[] => { d.state.param = param; return d.primitives(camera); };

test("squad positions follow the phases: speed times time, spacing behind, turn reverses the direction", () => {
  const s = squad({ at: [0, 0], count: 3, spacing: -0.5, phases: [{ until: 2, mode: "stand" }, { until: 4, mode: "run", speed: 2 }, { until: 6, mode: "run", speed: 1, turn: true }] });
  close(s.xAt(0, 1), 0);
  close(s.xAt(0, 4), 4);
  close(s.xAt(2, 4), 3);            // the third soldier stands one unit behind the first
  close(s.xAt(0, 6), 2);            // after the turn he walks back
});

test("a fallen soldier stays where he was hit", () => {
  const s = squad({ at: [0, 0], count: 1, falls: { 0: 3 }, phases: [{ until: 100, mode: "run", speed: 1 }] });
  const xs = (t: number) => prims(s, t).filter((p) => p.kind === "path").flatMap((p) => (p.kind === "path" ? p.points.map((q) => q[0]) : []));
  const at5 = xs(5), at9 = xs(9);
  assert.deepEqual(at5.map((x) => +x.toFixed(6)), at9.map((x) => +x.toFixed(6)));
});

test("soldiers are drawn in every mode and a falling soldier lies near the ground", () => {
  for (const mode of ["stand", "march", "run", "fire", "crouch", "cheer", "surrender", "dig"] as const) {
    const s = squad({ at: [0, 0], count: 2, phases: [{ until: 100, mode }] });
    assert.ok(prims(s, 1.3).length > 6, mode);
  }
  const lying = squad({ at: [0, 0], count: 1, falls: { 0: 0 }, phases: [{ until: 100, mode: "stand" }] });
  const zs = prims(lying, 2).flatMap((p) => (p.kind === "path" ? p.points.map((q) => q[2]) : []));
  assert.ok(Math.max(...zs) < 0.45, "lying soldier should be low (the rifle may stick up a little)");
});

test("moving props are rebuilt each frame at the requested position, guns fire at the given times", () => {
  const t = moving((at) => tank({ at }), (time) => [time, 0, 0]);
  const x = (time: number) => Math.min(...prims(t, time).flatMap((p) => (p.kind === "path" ? p.points.map((q) => q[0]) : [])));
  close(x(5) - x(0), 5, 1e-6);
  const since = sinceShot([1, 3]);
  assert.equal(since(0.5), -1);
  close(since(1.5), 0.5);
  close(since(3.2), 0.2);
  assert.ok(prims(moving((at) => howitzer({ at }), () => [0, 0, 0], since), 3.02).length > 0);
});

test("flag cloth keeps its color and can be plain", () => {
  const red = prims(flag({ at: [0, 0, 0] }), 0).filter((p) => p.kind === "face");
  assert.ok(red.length >= 1 && red.some((p) => p.kind === "face" && p.keepColor === true));
});

test("date clock glides to the current date; counters count up and finish at the final value", () => {
  const clock = dateClock([{ time: 0, label: "1/1", at: 0 }, { time: 5, label: "2/2", at: 1 }], [{ at: 0.5, text: "x" }]);
  assert.ok(clock(1).includes("1/1") && !clock(1).includes("2/2"));
  assert.ok(clock(9).includes("2/2"));
  const bars = counters([{ label: "a", value: 1000, color: "#fff" }], { duration: 2, start: 0 });
  assert.ok(bars(2).includes("1.000"));
  assert.ok(!bars(0.2).includes("1.000"));
  assert.equal(dayOfYear(2, 1, 1954), 1);
});

test("loadTexts reads nested JSON by dotted keys and names the key that is missing", async () => {
  const { writeFileSync, mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { loadTexts } = await import("../src/index.js");
  const file = join(mkdtempSync(join(tmpdir(), "texts-")), "t.json");
  writeFileSync(file, JSON.stringify({ intro: { "01": "Xin chào" }, n: 3 }));
  const T = loadTexts(file);
  assert.equal(T("intro.01"), "Xin chào");
  assert.throws(() => T("intro.02"), /Missing text "intro.02"/);
  assert.throws(() => T("n"), /not a string/);
});

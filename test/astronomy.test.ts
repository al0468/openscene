import { test } from "node:test";
import assert from "node:assert/strict";
import {
  schwarzschildRadius, photonSphereRadius, gravitationalTimeDilationFactor, gravityWellHeight,
  criticalImpactParameter, lightDeflectionAngle, toArcseconds, SOLAR_RADIUS_M,
  spacetimeGrid, heavyMass, rollingBody,
  SOLAR_MASS_KG, EARTH_MASS_KG, SPEED_OF_LIGHT, GRAVITATIONAL_CONSTANT,
  type Primitive,
} from "../src/index.js";

const close = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const noCamera = undefined as never;

test("the Schwarzschild radius of the Sun is about 2.95 km and of the Earth about 8.87 mm", () => {
  close(schwarzschildRadius(SOLAR_MASS_KG), 2953, 2);
  close(schwarzschildRadius(EARTH_MASS_KG) * 1000, 8.87, 0.01);
});

test("the Schwarzschild radius follows r = 2GM / c² and grows in proportion to the mass", () => {
  const mass = 3.5e30;
  close(schwarzschildRadius(mass), (2 * GRAVITATIONAL_CONSTANT * mass) / SPEED_OF_LIGHT ** 2, 1e-9);
  close(schwarzschildRadius(10 * mass) / schwarzschildRadius(mass), 10, 1e-9);
});

test("the photon sphere is 1.5 times the Schwarzschild radius", () => {
  close(photonSphereRadius(SOLAR_MASS_KG) / schwarzschildRadius(SOLAR_MASS_KG), 1.5, 1e-12);
});

test("time dilation: sqrt(1 - r_s / r), about 1 far away and rejected at or inside the horizon", () => {
  const horizon = schwarzschildRadius(SOLAR_MASS_KG);
  close(gravitationalTimeDilationFactor(SOLAR_MASS_KG, 3 * horizon), Math.sqrt(2 / 3), 1e-12);
  close(gravitationalTimeDilationFactor(SOLAR_MASS_KG, 1e12 * horizon), 1, 1e-9);
  assert.ok(
    gravitationalTimeDilationFactor(SOLAR_MASS_KG, 1.1 * horizon) < gravitationalTimeDilationFactor(SOLAR_MASS_KG, 2 * horizon),
  );
  assert.throws(() => gravitationalTimeDilationFactor(SOLAR_MASS_KG, horizon), RangeError);
  assert.throws(() => gravitationalTimeDilationFactor(SOLAR_MASS_KG, horizon / 2), RangeError);
});

test("invalid masses and radii are rejected", () => {
  assert.throws(() => schwarzschildRadius(0), RangeError);
  assert.throws(() => schwarzschildRadius(-1), RangeError);
  assert.throws(() => schwarzschildRadius(Number.NaN), RangeError);
  assert.throws(() => gravitationalTimeDilationFactor(SOLAR_MASS_KG, 0), RangeError);
});

test("the well is flat without mass, deepest at the center and flat again at the rim", () => {
  const options = { depth: 2, width: 1.1, halfSize: 5 };
  close(gravityWellHeight(0, 0, options), 0);
  close(gravityWellHeight(3, 0, options), 0);
  close(gravityWellHeight(5, 1, options), 0);
  assert.ok(gravityWellHeight(0, 1, options) < gravityWellHeight(1, 1, options));
  assert.ok(gravityWellHeight(1, 1, options) < gravityWellHeight(3, 1, options));
  close(gravityWellHeight(0, 0.5, options) / gravityWellHeight(0, 1, options), 0.5, 1e-12);
});

const paths = (list: Primitive[]) => list.filter((p): p is Extract<Primitive, { kind: "path" }> => p.kind === "path");

test("the grid is flat at strength 0 and bends down near the center at strength 1", () => {
  const grid = spacetimeGrid({ halfSize: 5, depth: 2 });
  grid.state.param = 0;
  for (const line of paths(grid.primitives(noCamera))) for (const p of line.points) close(p[2], 0, 1e-12);
  grid.state.param = 1;
  const lowest = Math.min(...paths(grid.primitives(noCamera)).flatMap((l) => l.points.map((p) => p[2])));
  assert.ok(lowest < -0.5, `lowest point ${lowest}`);
});

test("grid lines never get more opaque than maxOpacity and keep their gray color", () => {
  const halfSize = 5;
  const grid = spacetimeGrid({ halfSize, maxOpacity: 0.7 });
  for (const strength of [0, 0.5, 1]) {
    grid.state.param = strength;
    const lines = paths(grid.primitives(noCamera));
    assert.ok(lines.length > 100);
    for (const line of lines) {
      assert.ok((line.opacity ?? 1) <= 0.7 + 1e-9, `opacity ${line.opacity}`);
      assert.ok(line.keepColor, "the gray color must survive the mono theme");
    }
  }
});

test("the grid fades smoothly toward the rim, so it has no visible edge", () => {
  const halfSize = 5;
  const grid = spacetimeGrid({ halfSize });
  grid.state.param = 0;
  const lines = paths(grid.primitives(noCamera));
  const radiusOf = (l: (typeof lines)[number]) => {
    const mid = l.points[Math.floor(l.points.length / 2)]!;
    return Math.hypot(mid[0], mid[1]);
  };
  const faintest = (from: number, to: number) =>
    Math.max(...lines.filter((l) => radiusOf(l) >= from && radiusOf(l) < to).map((l) => l.opacity ?? 1));
  assert.ok(faintest(0, 1) > faintest(2.5, 3.5));
  assert.ok(faintest(2.5, 3.5) > faintest(4.2, 5));
  assert.ok(faintest(4.2, 5) < 0.2);
});

test("the heavy mass rests on the bottom of the well and sinks as the strength grows", () => {
  const options = { depth: 2, halfSize: 5 };
  const mass = heavyMass({ ...options, radius: 0.3 });
  const ballOf = (strength: number) => {
    mass.state.param = strength;
    const balls = mass.primitives(noCamera).filter((p): p is Extract<Primitive, { kind: "ball" }> => p.kind === "ball");
    return balls[balls.length - 1]!;
  };
  close(ballOf(0).center[2], 0.3, 1e-12);
  close(ballOf(1).center[2], gravityWellHeight(0, 1, options) + 0.3, 1e-12);
  assert.ok(ballOf(1).center[2] < ballOf(0).center[2]);
});

test("the rolling body starts at its start point, stays on the curved sheet and is pulled toward the mass", () => {
  const options = { depth: 2.2, width: 1.1, halfSize: 6.25 };
  const body = rollingBody({ ...options, start: [-4.6, 2.8], velocity: [1.6, -0.1], attraction: 4, softening: 0.8, duration: 4.2, radius: 0.17 });
  const headAt = (time: number) => {
    body.state.param = time;
    const ball = body.primitives(noCamera).find((p) => p.kind === "ball") as Extract<Primitive, { kind: "ball" }>;
    return ball.center;
  };
  const first = headAt(0);
  close(first[0], -4.6, 1e-9);
  close(first[1], 2.8, 1e-9);
  for (const time of [0, 1, 2.1, 4.2]) {
    const [x, y, z] = headAt(time);
    close(z, gravityWellHeight(Math.hypot(x, y), 1, options) + 0.17, 1e-9);
  }
  // Without attraction the body would reach y = 2.8 - 0.1 * 4.2; attraction bends it clearly lower.
  assert.ok(headAt(4.2)[1] < 2.8 - 0.1 * 4.2 - 1);
});

test("starlight grazing the Sun is bent by 1.75 arcseconds, twice the older Newtonian estimate", () => {
  const bending = toArcseconds(lightDeflectionAngle(SOLAR_MASS_KG, SOLAR_RADIUS_M));
  close(bending, 1.75, 0.01);
  close(bending / 2, 0.875, 0.005);
});

test("light deflection falls as 1/b and grows in proportion to the mass", () => {
  const near = lightDeflectionAngle(SOLAR_MASS_KG, SOLAR_RADIUS_M);
  close(lightDeflectionAngle(SOLAR_MASS_KG, 2 * SOLAR_RADIUS_M) / near, 0.5, 1e-12);
  close(lightDeflectionAngle(3 * SOLAR_MASS_KG, SOLAR_RADIUS_M) / near, 3, 1e-12);
});

test("rays that pass inside the critical impact parameter are rejected", () => {
  const critical = criticalImpactParameter(SOLAR_MASS_KG);
  close(critical / schwarzschildRadius(SOLAR_MASS_KG), (3 * Math.sqrt(3)) / 2, 1e-12);
  assert.throws(() => lightDeflectionAngle(SOLAR_MASS_KG, critical), RangeError);
  assert.throws(() => lightDeflectionAngle(SOLAR_MASS_KG, 0), RangeError);
  assert.ok(lightDeflectionAngle(SOLAR_MASS_KG, 1.01 * critical) > 0);
});

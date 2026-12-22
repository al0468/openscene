import { test } from "node:test";
import assert from "node:assert/strict";
import { collide, collision, gravityOrbit, pendulum, spring, integrate } from "../src/index.js";

const close = (a: number, b: number, eps: number, note = "") => assert.ok(Math.abs(a - b) <= eps, `${note} ${a} != ${b} (±${eps})`);

test("integrate solves y' = -y (e^-t)", () => {
  const sim = integrate([1], (_t, [y]) => [-y!], 3, 0.01);
  close(sim.at(2)[0]!, Math.exp(-2), 1e-8);
  close(sim.at(100)[0]!, Math.exp(-3), 1e-8, "clamped to the end");
});

test("pendulum: small swings follow 2π√(L/g), big swings are slower, energy is conserved", () => {
  const small = pendulum({ length: 2, angle: 3, duration: 20 });
  close(small.period, small.smallAnglePeriod, 1e-3 * small.smallAnglePeriod);
  const big = pendulum({ length: 2, angle: 80, duration: 20 });
  close(big.period / big.smallAnglePeriod, 1.1375, 1e-3, "period ratio at 80° (2K(sin 40°)/π)");
  // Independent check: the numeric swing first crosses the vertical at a quarter of the period.
  let t = 0;
  while (big.angleAt(t) > 0) t += 0.0005;
  close(4 * t, big.period, 2e-3, "measured period");
  // After one exact period the bob is back where it started.
  close(big.angleAt(big.period), (80 * Math.PI) / 180, 2e-3);
  const e = (t: number) => big.energy(t).kinetic + big.energy(t).potential;
  close(e(13.7), e(0), 1e-6 * e(0));
  const damped = pendulum({ length: 1, angle: 20, damping: 0.5, duration: 30 });
  assert.ok(Math.abs(damped.angleAt(25)) < Math.abs(damped.angleAt(0)) * 0.01);
});

test("spring: undamped period 2π√(m/k); damping cases decay; energy lost only to damping", () => {
  const free = spring({ mass: 0.5, stiffness: 32, displacement: 0.2 });
  close(free.period!, 2 * Math.PI * Math.sqrt(0.5 / 32), 1e-12);
  close(free.at(free.period!).x, 0.2, 1e-9);
  const e = (t: number) => free.energy(t).kinetic + free.energy(t).elastic;
  close(e(1.234), e(0), 1e-9);
  const under = spring({ mass: 1, stiffness: 25, damping: 1 });
  assert.ok(under.dampingRatio < 1 && under.at(10).x < under.at(0).x * 0.01);
  const critical = spring({ mass: 1, stiffness: 25, damping: 10 });
  close(critical.dampingRatio, 1, 1e-12);
  const over = spring({ mass: 1, stiffness: 25, damping: 20 });
  assert.equal(over.period, undefined);
  close(over.at(0).x, 1, 1e-12);
  // Velocity is the derivative of position.
  const h = 1e-6;
  for (const s of [under, critical, over]) close(s.at(0.7).v, (s.at(0.7 + h).x - s.at(0.7 - h).x) / (2 * h), 1e-5);
});

test("collisions conserve momentum; elastic keeps energy; e = 0 sticks together", () => {
  const elastic = collide({ m1: 2, v1: 3, m2: 1, v2: 0 });
  close(2 * elastic.v1 + elastic.v2, 6, 1e-12);
  close(elastic.lostEnergy, 0, 1e-12);
  const sticky = collide({ m1: 2, v1: 3, m2: 1, v2: 0, e: 0 });
  close(sticky.v1, sticky.v2, 1e-12);
  assert.ok(sticky.lostEnergy > 0);
  const swap = collide({ m1: 1, v1: 4, m2: 1, v2: -2 });
  close(swap.v1, -2, 1e-12);
  close(swap.v2, 4, 1e-12);
  const c = collision({ m1: 2, v1: 3, m2: 1, v2: 0, x1: 0, x2: 9, half1: 0.5, half2: 0.5 });
  close(c.contactTime, 8 / 3, 1e-12);
  const [a, b] = [c.at(c.contactTime - 1e-9), c.at(c.contactTime + 1e-9)];
  close(b.x1 - a.x1, 0, 1e-6);
  assert.equal(collision({ m1: 1, v1: 0, m2: 1, v2: 1, x1: 0, x2: 5 }).contactTime, Infinity);
  assert.throws(() => collide({ m1: 0, v1: 1, m2: 1, v2: 0 }));
});

test("orbit: circular orbit keeps radius and has period 2π√(r³/μ); energy and angular momentum stay constant", () => {
  const mu = 4;
  const r = 2;
  const circular = gravityOrbit({ mu, position: [r, 0], velocity: [0, Math.sqrt(mu / r)], duration: 12, step: 0.002 });
  close(circular.period, 2 * Math.PI * Math.sqrt(r ** 3 / mu), 1e-12);
  const p = circular.at(circular.period);
  close(p.x, r, 1e-3);
  close(p.z, 0, 1e-3);
  const ellipse = gravityOrbit({ mu, position: [r, 0], velocity: [0, 1.0], duration: 20, step: 0.002 });
  const s = ellipse.at(9);
  const energy = (s.vx ** 2 + s.vz ** 2) / 2 - mu / Math.hypot(s.x, s.z);
  close(energy, ellipse.energy, 1e-6);
  close(s.x * s.vz - s.z * s.vx, ellipse.angularMomentum, 1e-6);
  const escape = gravityOrbit({ mu, position: [r, 0], velocity: [0, 3], duration: 1 });
  assert.equal(escape.period, Infinity);
});

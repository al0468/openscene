/**
 * Result of a numeric simulation, sampled on a fixed grid. `at(t)` interpolates between samples,
 * so any time can be asked for in any order (frames stay independent of each other).
 */
export class Simulation {
  constructor(private readonly samples: Float64Array, private readonly size: number, readonly step: number, readonly duration: number) {}

  at(t: number): number[] {
    const last = this.samples.length / this.size - 1;
    const f = Math.min(last, Math.max(0, t / this.step));
    const i = Math.min(last - 1, Math.floor(f));
    const u = f - i;
    return Array.from({ length: this.size }, (_, k) =>
      last === 0 ? this.samples[k]! : this.samples[i * this.size + k]! * (1 - u) + this.samples[(i + 1) * this.size + k]! * u);
  }
}

/** Fourth-order Runge-Kutta integration of y' = derivative(t, y). */
export function integrate(
  initial: number[],
  derivative: (t: number, y: number[]) => number[],
  duration: number,
  step = 0.001,
): Simulation {
  if (duration < 0 || step <= 0) throw new RangeError("duration must be >= 0 and step > 0");
  const n = initial.length;
  const count = Math.ceil(duration / step);
  const samples = new Float64Array((count + 1) * n);
  let y = [...initial];
  samples.set(y, 0);
  const shift = (a: number[], b: number[], h: number) => a.map((v, i) => v + b[i]! * h);
  for (let s = 0; s < count; s++) {
    const t = s * step;
    const k1 = derivative(t, y);
    const k2 = derivative(t + step / 2, shift(y, k1, step / 2));
    const k3 = derivative(t + step / 2, shift(y, k2, step / 2));
    const k4 = derivative(t + step, shift(y, k3, step));
    y = y.map((v, i) => v + (step / 6) * (k1[i]! + 2 * k2[i]! + 2 * k3[i]! + k4[i]!));
    samples.set(y, (s + 1) * n);
  }
  return new Simulation(samples, n, step, count * step);
}

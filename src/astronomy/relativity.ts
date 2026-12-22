import { ARCSECONDS_PER_RADIAN, GRAVITATIONAL_CONSTANT, SPEED_OF_LIGHT } from "./constants.js";

function assertPositive(name: string, value: number): void {
  if (!(value > 0) || !Number.isFinite(value)) throw new RangeError(`${name} must be a positive finite number`);
}

/** Schwarzschild radius r_s = 2GM / c² (meters) of a non-rotating mass. */
export function schwarzschildRadius(massKg: number): number {
  assertPositive("massKg", massKg);
  return (2 * GRAVITATIONAL_CONSTANT * massKg) / SPEED_OF_LIGHT ** 2;
}

/** Radius of the photon sphere (meters) around a non-rotating black hole: 1.5 r_s. */
export function photonSphereRadius(massKg: number): number {
  return 1.5 * schwarzschildRadius(massKg);
}

/**
 * Rate at which a clock at rest at `radiusMeters` from the center ticks compared with a clock
 * infinitely far away: sqrt(1 − r_s / r). Valid outside the horizon only.
 */
export function gravitationalTimeDilationFactor(massKg: number, radiusMeters: number): number {
  assertPositive("radiusMeters", radiusMeters);
  const horizon = schwarzschildRadius(massKg);
  if (radiusMeters <= horizon) throw new RangeError("radiusMeters must be larger than the Schwarzschild radius");
  return Math.sqrt(1 - horizon / radiusMeters);
}

/**
 * Impact parameter (meters) below which light is captured by a non-rotating black hole:
 * (3√3 / 2) · r_s, about 2.6 Schwarzschild radii.
 */
export function criticalImpactParameter(massKg: number): number {
  return ((3 * Math.sqrt(3)) / 2) * schwarzschildRadius(massKg);
}

/**
 * Bending of a light ray that passes a mass at distance `impactParameterMeters` (radians), from
 * general relativity in the weak-field limit: 4GM / (c² b). It is accurate when b is much larger
 * than the Schwarzschild radius (as for starlight grazing the Sun) and throws for rays that would
 * be captured. Divide by 2 for the older "Newtonian" estimate.
 */
export function lightDeflectionAngle(massKg: number, impactParameterMeters: number): number {
  assertPositive("impactParameterMeters", impactParameterMeters);
  if (impactParameterMeters <= criticalImpactParameter(massKg)) {
    throw new RangeError("impactParameterMeters is so small that the light would be captured");
  }
  return (4 * GRAVITATIONAL_CONSTANT * massKg) / (SPEED_OF_LIGHT ** 2 * impactParameterMeters);
}

/** Converts an angle in radians to arcseconds. */
export const toArcseconds = (radians: number): number => radians * ARCSECONDS_PER_RADIAN;

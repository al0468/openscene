import { Dynamic, type Primitive } from "../core/object.js";
import type { Vec3 } from "../core/vec3.js";

/** What a soldier is doing during one stretch of the squad's timeline. */
export type SquadMode = "stand" | "march" | "run" | "fire" | "crouch" | "cheer" | "surrender" | "dig";

export interface SquadPhase {
  /** The phase lasts until this many seconds after the squad appeared. */
  until: number;
  mode: SquadMode;
  /** From this phase on the soldiers face the opposite way and move that way (retreating, turning back). */
  turn?: boolean;
  /** Ground speed in world units per second along the facing direction (default: by mode). */
  speed?: number;
}

export interface SquadOptions {
  /** Ground position of the first soldier ([x, z]; the y coordinate is always 0). */
  at: [number, number];
  count?: number;
  /** Distance between neighbours along x. A negative value puts the next soldier behind. */
  spacing?: number;
  dir?: 1 | -1;
  /** Soldier height in world units. */
  height?: number;
  color?: string;
  width?: number;
  /** Slope of the ground in degrees (positive goes up in the facing direction). */
  slope?: number;
  phases: SquadPhase[];
  /** Soldier index -> time (seconds) when he falls; omitted soldiers stay on their feet. */
  falls?: Record<number, number>;
  /** Soldiers fire this many times per second in the "fire" mode (default 1.6). */
  fireRate?: number;
  /** Hide the rifles (unarmed carriers, porters). */
  unarmed?: boolean;
}

const DEFAULT_SPEED: Record<SquadMode, number> = { stand: 0, march: 0.9, run: 2.6, fire: 0, crouch: 0, cheer: 0, surrender: 0, dig: 0 };
const FALL_TIME = 0.45;
const rad = (d: number) => (d * Math.PI) / 180;

/** Squad that moves according to its phases; used by `squad()` and handy for ropes. */
export class Squad extends Dynamic {
  /** Ground x position of soldier `i` at squad time `t`. */
  readonly xAt: (i: number, t: number) => number;
  readonly count: number;
  readonly height: number;
  readonly slope: number;
  readonly originX: number;
  readonly originZ: number;
  readonly dir: 1 | -1;

  constructor(readonly options: SquadOptions) {
    const count = options.count ?? 1;
    const spacing = options.spacing ?? 0.5;
    const dir = options.dir ?? 1;
    const height = options.height ?? 0.9;
    const slope = Math.tan(rad(options.slope ?? 0));
    const [ox, oz] = options.at;
    const color = options.color ?? "#ffffff";
    const width = options.width ?? 2.6;
    const fireRate = options.fireRate ?? 1.6;

    const facing = (p: SquadPhase): 1 | -1 => (p.turn ? (-dir as 1 | -1) : dir);
    /** Signed distance walked after `t` seconds (integral of the phase speeds, in the direction each phase faces). */
    const distance = (t: number): number => {
      let d = 0;
      let from = 0;
      for (const p of options.phases) {
        const to = Math.min(p.until, t);
        if (to > from) d += facing(p) * (p.speed ?? DEFAULT_SPEED[p.mode]) * (to - from);
        from = p.until;
        if (p.until >= t) break;
      }
      return d;
    };
    const phaseAt = (t: number): SquadPhase =>
      options.phases.find((p) => t < p.until) ?? options.phases[options.phases.length - 1]!;
    const xAt = (i: number, t: number) => ox + dir * i * spacing + distance(t);
    const groundZ = (x: number) => oz + (x - ox) * slope * dir * dir;

    super((t): Primitive[] => {
      const out: Primitive[] = [];
      const mode = phaseAt(t).mode;
      for (let i = 0; i < count; i++) {
        const fallAt = options.falls?.[i];
        const fell = fallAt !== undefined && t >= fallAt ? Math.min(1, (t - fallAt) / FALL_TIME) : 0;
        // A soldier who falls stops where he was hit and keeps the mode he had at that moment.
        const clock = fallAt !== undefined && t >= fallAt ? fallAt : t;
        const m = fallAt !== undefined && t >= fallAt ? phaseAt(fallAt).mode : mode;
        const x = xAt(i, clock);
        out.push(...drawSoldier({
          x, z: groundZ(x), t: clock, i, mode: m, fell, dir: facing(phaseAt(clock)), height, color, width, fireRate, slope: options.slope ?? 0, armed: !options.unarmed,
        }));
      }
      return out;
    });
    this.xAt = xAt;
    this.count = count;
    this.height = height;
    this.slope = slope;
    this.originX = ox;
    this.originZ = oz;
    this.dir = dir;
  }

  /** World position of the hands of soldier `i` at time `t` (where a rope would be tied). */
  hand(i: number, t: number): Vec3 {
    const x = this.xAt(i, t);
    return [x + this.dir * 0.2 * this.height, 0, this.originZ + (x - this.originX) * this.slope * this.dir * this.dir + 0.62 * this.height];
  }
}

interface SoldierInput {
  x: number; z: number; t: number; i: number; mode: SquadMode; fell: number; dir: 1 | -1;
  height: number; color: string; width: number; fireRate: number; slope: number; armed: boolean;
}

function drawSoldier(s: SoldierInput): Primitive[] {
  const h = s.height;
  const cycle = s.t * (s.mode === "run" ? 8.5 : 5.2) + s.i * 1.7;
  const moving = s.mode === "march" || s.mode === "run";
  const swing = s.mode === "run" ? 48 : 26;
  const a = moving ? Math.sin(cycle) * swing : 0;
  const bob = moving ? Math.abs(Math.cos(cycle)) * 0.03 * h : s.mode === "cheer" ? Math.abs(Math.sin(s.t * 6 + s.i)) * 0.07 * h : 0;
  const crouch = s.mode === "crouch" || s.mode === "dig" || s.mode === "fire" && s.i % 2 === 0;
  const lean = s.mode === "run" ? 14 : 3;

  const hipZ = (crouch ? 0.34 : 0.5) * h + bob;
  const shoulderZ = hipZ + (crouch ? 0.26 : 0.3) * h;
  const lx = Math.sin(rad(lean)) * 0.3 * h;                 // shoulders lean forward
  const sh: [number, number] = [lx, shoulderZ];
  const hip: [number, number] = [0, hipZ];
  const head: [number, number] = [lx * 1.25, shoulderZ + 0.13 * h];

  // Leg: thigh and shin from the hip, swinging by angle (degrees, forward positive).
  const leg = (swingDeg: number, bendDeg: number): [number, number][] => {
    const t1 = rad(swingDeg);
    const knee: [number, number] = [hip[0] + Math.sin(t1) * 0.26 * h, hip[1] - Math.cos(t1) * 0.26 * h];
    const t2 = rad(swingDeg - bendDeg);
    return [hip, knee, [knee[0] + Math.sin(t2) * 0.26 * h, knee[1] - Math.cos(t2) * 0.26 * h]];
  };
  let legs: [number, number][][];
  if (crouch) legs = [leg(70, 95), leg(-10, -75)].map((l) => l.map(([x, z]): [number, number] => [x, Math.max(0, z)]));
  else if (moving) legs = [leg(a, Math.max(0, -a) * 1.2), leg(-a, Math.max(0, a) * 1.2)];
  else legs = [leg(8, 0), leg(-8, 0)];

  // Arms and rifle.
  let arms: [number, number][][];
  let rifle: [number, number][] = [];
  let muzzle: [number, number] | undefined;
  let dirt: [number, number] | undefined;
  if (s.mode === "dig") {
    const lift = (Math.sin(s.t * 5 + s.i * 1.3) + 1) / 2;
    const tip: [number, number] = [sh[0] + 0.5 * h, 0.04 * h + 0.32 * h * lift];
    rifle = [[sh[0] - 0.04 * h, sh[1] - 0.1 * h], tip];
    arms = [[sh, [sh[0] + 0.08 * h, sh[1] - 0.15 * h], [sh[0] + 0.12 * h, sh[1] - 0.2 * h]], [sh, [sh[0] + 0.14 * h, sh[1] - 0.2 * h], [sh[0] + 0.26 * h, sh[1] - 0.18 * h - 0.04 * h * lift]]];
    if (lift > 0.6) dirt = [tip[0] + 0.1 * h, tip[1] + 0.05 * h + 0.12 * h * (lift - 0.6)];
  } else if (s.mode === "surrender") {
    arms = [[sh, [sh[0] + 0.1 * h, sh[1] + 0.16 * h], [sh[0] + 0.08 * h, sh[1] + 0.36 * h]], [sh, [sh[0] - 0.08 * h, sh[1] + 0.16 * h], [sh[0] - 0.06 * h, sh[1] + 0.36 * h]]];
  } else if (s.mode === "cheer") {
    const w = Math.sin(s.t * 7 + s.i) * 10;
    arms = [[sh, [sh[0] + 0.12 * h, sh[1] + 0.2 * h + w * 0.002 * h], [sh[0] + 0.2 * h, sh[1] + 0.38 * h]], [sh, [sh[0] - 0.05 * h, sh[1] + 0.22 * h], [sh[0] - 0.02 * h, sh[1] + 0.4 * h]]];
    if (s.armed) rifle = [[sh[0] + 0.2 * h, sh[1] + 0.3 * h], [sh[0] + 0.28 * h, sh[1] + 0.52 * h]];
  } else if (s.mode === "fire") {
    const rear: [number, number] = [sh[0] - 0.05 * h, sh[1] - 0.12 * h];
    const front: [number, number] = [sh[0] + 0.3 * h, sh[1] - 0.1 * h];
    muzzle = [sh[0] + 0.62 * h, sh[1] - 0.06 * h];
    rifle = [[sh[0] - 0.12 * h, sh[1] - 0.14 * h], muzzle];
    arms = [[sh, [sh[0] + 0.12 * h, sh[1] - 0.2 * h], front], [sh, [sh[0] - 0.02 * h, sh[1] - 0.2 * h], rear]];
  } else if (s.armed) {
    // Rifle carried diagonally in front of the body (slung across the chest while moving).
    const grip: [number, number] = [sh[0] + 0.16 * h, sh[1] - 0.2 * h];
    rifle = [[sh[0] - 0.1 * h, sh[1] - 0.42 * h], [sh[0] + 0.3 * h, sh[1] + 0.1 * h]];
    arms = [[sh, [sh[0] + 0.08 * h, sh[1] - 0.12 * h], grip], [sh, [sh[0] + 0.02 * h, sh[1] - 0.22 * h], [sh[0] + 0.02 * h, sh[1] - 0.3 * h]]];
    if (moving) arms[1] = [sh, [sh[0] - 0.08 * h * Math.sin(cycle), sh[1] - 0.18 * h], [sh[0] - 0.14 * h * Math.sin(cycle), sh[1] - 0.34 * h]];
  } else {
    const k = moving ? Math.sin(cycle) * 0.2 * h : 0;
    arms = [[sh, [sh[0] + k * 0.5, sh[1] - 0.13 * h], [sh[0] + k, sh[1] - 0.28 * h]], [sh, [sh[0] - k * 0.5, sh[1] - 0.13 * h], [sh[0] - k, sh[1] - 0.28 * h]]];
  }

  // Falling: rotate everything about the feet, backwards (against the facing direction).
  const theta = rad(86 * s.fell);
  const place = ([px, pz]: [number, number]): Vec3 => {
    const rx = px * Math.cos(theta) - pz * Math.sin(theta);
    const rz = px * Math.sin(theta) + pz * Math.cos(theta);
    return [s.x + s.dir * rx, 0, s.z + Math.max(rz, -0.001) + (s.fell ? 0.03 * h : 0)];
  };
  const stroke = (pts: [number, number][], width = s.width): Primitive =>
    ({ kind: "path", points: pts.map(place), color: s.color, width, autoHide: false, keepColor: true });

  const out: Primitive[] = [stroke([head, sh], s.width + 0.4), stroke([sh, hip], s.width + 0.4)];
  for (const l of legs) out.push(stroke(l));
  for (const arm of arms) out.push(stroke(arm));
  const headR = 0.085 * h;
  out.push({
    kind: "path",
    points: Array.from({ length: 13 }, (_, k) => place([head[0] + headR * Math.cos((k / 12) * 2 * Math.PI), head[1] + headR * 1.0 * Math.sin((k / 12) * 2 * Math.PI)])),
    color: s.color, width: s.width, autoHide: false, keepColor: true,
  });
  if (rifle.length) out.push(stroke(rifle, s.width * 0.7));
  if (dirt) out.push({ kind: "ball", center: place(dirt), radius: 0.035 * h, color: "#a8a29e", solid: true });
  if (muzzle && !s.fell) {
    const cycleShot = (s.t * s.fireRate + s.i * 0.37) % 1;
    if (cycleShot < 0.12) out.push({ kind: "ball", center: place(muzzle), radius: 0.07 * h * (1 - cycleShot * 4), color: "#fde68a", solid: true });
  }
  return out;
}

/**
 * A group of line-art soldiers in side view (x–z plane; look from azimuth -90). Soldiers march, run, fire, crouch or
 * cheer as the phases say, and may fall at set times. `state.param` is the time in seconds since the squad appeared:
 * start it with `animateParam(squad, 0, total, total)` and give it as many seconds as the squad has phases.
 */
export const squad = (options: SquadOptions): Squad => new Squad(options);

/** A rope (or a row of ropes) from a point that moves with time to the hands of each soldier of a squad. */
export function tow(crew: Squad, anchor: (t: number) => Vec3, color = "#a3a3a3"): Dynamic {
  return new Dynamic((t) =>
    Array.from({ length: crew.count }, (_, i): Primitive => {
      const hand = crew.hand(i, t);
      const a = anchor(t);
      const sag = 0.05;
      return { kind: "path", points: [a, [(a[0] + hand[0]) / 2, 0, (a[2] + hand[2]) / 2 - sag], hand], color, width: 2, autoHide: false, keepColor: true };
    }),
  );
}

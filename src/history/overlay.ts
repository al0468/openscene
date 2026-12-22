import { clamp01 as clamp } from "../core/ease.js";
import { escapeXml, FONT } from "../render/style.js";


const ease = (x: number) => x * x * (3 - 2 * x);

/** A date on the campaign timeline, at `time` seconds in the scene. */
export interface DateKey {
  time: number;
  /** Text shown at the top right, e.g. "13/3/1954". */
  label: string;
  /** Position along the bar, 0..1 (use `dayFraction` to compute it from real dates). */
  at: number;
}

export interface Milestone {
  at: number;
  text: string;
}

export interface ClockOptions {
  width?: number;
  height?: number;
  /** Bar from x to x (pixels) at the screen bottom. */
  left?: number;
  right?: number;
  y?: number;
  glide?: number;
  color?: string;
}

/**
 * Overlay drawing a long timeline bar with milestones and a marker that glides from date to date, and the current date
 * as large text at the top right. Use with `scene.overlay(dateClock(keys, marks))`.
 */
export function dateClock(keys: DateKey[], marks: Milestone[], options: ClockOptions = {}): (time: number) => string {
  const left = options.left ?? 80, right = options.right ?? 1200, y = options.y ?? 690, glide = options.glide ?? 1.2;
  const color = options.color ?? "#f8fafc";
  const sorted = [...keys].sort((a, b) => a.time - b.time);
  return (time) => {
    if (!sorted.length || time < sorted[0]!.time - 0.3) return "";
    let current = sorted[0]!, prev = sorted[0]!;
    for (const k of sorted) if (k.time <= time) { prev = current; current = k; }
    const u = ease(clamp((time - current.time) / glide));
    const pos = (prev === current ? current.at : prev.at + (current.at - prev.at) * u);
    const x = left + (right - left) * pos;
    const fadeIn = clamp((time - sorted[0]!.time + 0.3) / 0.6);
    const ticks = marks.map((m) => {
      const mx = left + (right - left) * m.at;
      const reached = m.at <= pos + 1e-6;
      return `<line x1="${mx.toFixed(1)}" y1="${y - 6}" x2="${mx.toFixed(1)}" y2="${y + 6}" stroke="${reached ? color : "#64748b"}" stroke-width="2"/>`
        + `<text x="${(mx - m.text.length * 3.4).toFixed(1)}" y="${y + 24}" fill="${reached ? "#e2e8f0" : "#64748b"}" font-size="12" font-family="${FONT}">${escapeXml(m.text)}</text>`;
    }).join("");
    return `<g opacity="${fadeIn.toFixed(2)}"><line x1="${left}" y1="${y}" x2="${right}" y2="${y}" stroke="#475569" stroke-width="2"/>`
      + `<line x1="${left}" y1="${y}" x2="${x.toFixed(1)}" y2="${y}" stroke="${color}" stroke-width="3"/>${ticks}`
      + `<circle cx="${x.toFixed(1)}" cy="${y}" r="6" fill="${color}"/>`
      + `<text x="1240" y="46" text-anchor="end" fill="${color}" font-size="30" font-weight="bold" font-family="${FONT}">${escapeXml(current.label)}</text></g>`;
  };
}

/** Day number (0-based) from 1 Jan, for placing dates on a timeline: `dayFraction(d, 13/3 → ...)`. */
export const dayOfYear = (day: number, month: number, year = 1954): number => Math.round((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86400000);

export interface CounterRow {
  label: string;
  /** Final value. */
  value: number;
  color: string;
  /** Free text after the number (e.g. "(Vietnamese sources)"). */
  note?: string;
}

export interface CounterOptions {
  title?: string;
  x?: number;
  y?: number;
  width?: number;
  /** Seconds the numbers take to count up, starting at `start`. */
  duration?: number;
  start?: number;
  /** Full bar value; default is the largest row. */
  max?: number;
}

/** Overlay with horizontal bars whose numbers count up from zero. */
export function counters(rows: CounterRow[], options: CounterOptions = {}): (time: number) => string {
  const x = options.x ?? 120, y = options.y ?? 160, width = options.width ?? 620;
  const start = options.start ?? 0, duration = options.duration ?? 2;
  const max = options.max ?? Math.max(...rows.map((r) => r.value));
  return (time) => {
    const appear = clamp((time - start + 0.4) / 0.4);
    if (appear <= 0) return "";
    const u = ease(clamp((time - start) / duration));
    const title = options.title ? `<text x="${x}" y="${y - 34}" fill="#e2e8f0" font-size="18" font-family="${FONT}">${escapeXml(options.title)}</text>` : "";
    const body = rows.map((r, i) => {
      const yy = y + i * 62;
      const v = Math.round(r.value * u);
      const w = (width * r.value * u) / max;
      return `<text x="${x}" y="${yy}" fill="#cbd5e1" font-size="15" font-family="${FONT}">${escapeXml(r.label)}</text>`
        + `<rect x="${x}" y="${yy + 8}" width="${Math.max(0, w).toFixed(1)}" height="16" fill="${r.color}" opacity="0.85" rx="2"/>`
        + `<text x="${(x + w + 10).toFixed(1)}" y="${yy + 22}" fill="${r.color}" font-size="20" font-weight="bold" font-family="${FONT}">${v.toLocaleString("en-US").replace(/,/g, ".")}${r.note ? ` <tspan fill="#94a3b8" font-size="12" font-weight="normal">${escapeXml(r.note)}</tspan>` : ""}</text>`;
    }).join("");
    return `<g opacity="${appear.toFixed(2)}">${title}${body}</g>`;
  };
}

/// <reference lib="dom" />
// Effect pictures painted on a canvas inside the browser (white, tinted when used), plus the painted sky.
import * as THREE from "three";
import type { EnvironmentSpec, SpriteTexture } from "../../core/spec.js";

function seeded(seed: number): () => number {
  let s = (seed % 2147483646) + 1;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

function surface(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = width; c.height = height;
  return [c, c.getContext("2d")!];
}

function radial(g: CanvasRenderingContext2D, x: number, y: number, r: number, stops: [number, string][]): void {
  const gradient = g.createRadialGradient(x, y, 0, x, y, r);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  g.fillStyle = gradient;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
}

const white = (a: number) => `rgba(255,255,255,${a})`;

const painters: Record<SpriteTexture, (g: CanvasRenderingContext2D, random: () => number) => void> = {
  glow(g) {
    radial(g, 128, 128, 128, [[0, white(1)], [0.18, white(0.7)], [0.45, white(0.22)], [0.75, white(0.05)], [1, white(0)]]);
  },
  flame(g, random) {
    g.filter = "blur(3px)";
    g.fillStyle = white(0.92);
    g.beginPath();
    g.moveTo(128, 6);
    g.bezierCurveTo(150, 70, 112, 92, 172, 110);
    g.bezierCurveTo(190, 90, 188, 66, 196, 52);
    g.bezierCurveTo(236, 120, 232, 214, 128, 248);
    g.bezierCurveTo(30, 222, 30, 140, 66, 82);
    g.bezierCurveTo(70, 112, 84, 122, 94, 124);
    g.bezierCurveTo(76, 72, 126, 52, 128, 6);
    g.fill();
    g.filter = "none";
    for (let i = 0; i < 26; i++) radial(g, 70 + random() * 116, 130 + random() * 100, 10 + random() * 22, [[0, white(0.55)], [1, white(0)]]);
  },
  puff(g, random) {
    // A cel-shaded cloud: a grey body with a lighter side towards the upper left.
    const lumps: [number, number, number][] = [[128, 132, 70]];
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2 + random() * 0.4, d = 50 + random() * 24;
      lumps.push([128 + Math.cos(a) * d, 128 + Math.sin(a) * d * 0.85, 24 + random() * 20]);
    }
    const discs = (dx: number, dy: number, scale: number, color: string) => {
      g.fillStyle = color;
      for (const [x, y, r] of lumps) { g.beginPath(); g.arc(x + dx * r, y + dy * r, r * scale, 0, Math.PI * 2); g.fill(); }
    };
    discs(0, 0, 1, "rgb(158,150,148)");
    g.globalCompositeOperation = "source-atop";
    discs(-0.16, -0.24, 0.8, "rgb(212,206,204)");
    discs(-0.26, -0.4, 0.46, "rgb(255,255,255)");
    g.globalCompositeOperation = "source-over";
  },
  ring(g) {
    radial(g, 128, 128, 128, [[0, white(0)], [0.7, white(0)], [0.86, white(0.35)], [0.93, white(1)], [1, white(0)]]);
  },
  shadow(g) {
    radial(g, 128, 128, 128, [[0, white(0.85)], [0.45, white(0.6)], [1, white(0)]]);
  },
  crack(g, random) {
    g.strokeStyle = white(1); g.lineCap = "round";
    for (let i = 0; i < 13; i++) {
      let a = (i / 13) * Math.PI * 2 + random() * 0.4, x = 128, y = 128, w = 6;
      for (let step = 0; step < 7 && Math.hypot(x - 128, y - 128) < 112; step++) {
        const nx = x + Math.cos(a) * (10 + random() * 16), ny = y + Math.sin(a) * (10 + random() * 16);
        g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
        x = nx; y = ny; a += (random() - 0.5) * 1.1; w *= 0.76;
      }
    }
  },
  star(g) {
    g.fillStyle = white(1);
    const spike = (angle: number, length: number, width: number) => {
      g.save(); g.translate(128, 128); g.rotate(angle);
      g.beginPath(); g.moveTo(-length, 0); g.lineTo(0, -width); g.lineTo(length, 0); g.lineTo(0, width); g.closePath(); g.fill();
      g.restore();
    };
    spike(0, 128, 5); spike(Math.PI / 2, 92, 4); spike(Math.PI / 4, 56, 3); spike(-Math.PI / 4, 56, 3);
    radial(g, 128, 128, 46, [[0, white(1)], [0.35, white(0.75)], [1, white(0)]]);
  },
};

const cache = new Map<SpriteTexture, THREE.Texture>();

export function spriteTexture(name: SpriteTexture): THREE.Texture {
  let texture = cache.get(name);
  if (!texture) {
    const [c, g] = surface(256, 256);
    painters[name](g, seeded(4321));
    texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    cache.set(name, texture);
  }
  return texture;
}

/** An equirectangular sky: top to horizon gradient, smoke, horizon glow and a broken skyline. */
export function panoramaTexture(spec: NonNullable<EnvironmentSpec["panorama"]>): THREE.Texture {
  const W = 4096, H = 2048, horizon = H / 2;
  const [c, g] = surface(W, H);
  const random = seeded(spec.seed ?? 11);
  const tint = (color: string, a: number) => { const k = new THREE.Color(color).convertLinearToSRGB(); return `rgba(${Math.round(k.r * 255)},${Math.round(k.g * 255)},${Math.round(k.b * 255)},${a})`; };
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, spec.top); sky.addColorStop(0.34, spec.top); sky.addColorStop(0.497, spec.horizon); sky.addColorStop(0.505, spec.ground); sky.addColorStop(1, spec.ground);
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  const wrapped = (x: number, draw: (x: number) => void) => { for (const dx of [-W, 0, W]) draw(x + dx); };
  const soft = (x: number, y: number, rx: number, ry: number, color: string, a: number) => wrapped(x, (px) => {
    g.save(); g.translate(px, y); g.scale(rx / 100, ry / 100);
    radial(g, 0, 0, 100, [[0, tint(color, a)], [0.6, tint(color, a * 0.55)], [1, tint(color, 0)]]);
    g.restore();
  });
  for (let i = 0; i < 900 && (spec.stars ?? 0) > 0; i++) {
    g.fillStyle = `rgba(255,236,220,${(spec.stars ?? 0) * (0.25 + random() * 0.7)})`;
    g.fillRect(random() * W, random() * horizon * 0.95, 2 + random() * 2, 2 + random() * 2);
  }
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 46; i++) soft(random() * W, horizon - random() * 60, 90 + random() * 260, 40 + random() * 150, spec.horizon, 0.22 + random() * 0.3);
  g.globalCompositeOperation = "source-over";
  const smoke = spec.smoke ?? "#160405";
  for (let i = 0; i < 340; i++) {
    const height = random() ** 0.8;
    soft(random() * W, horizon - 60 - height * 560, 60 + random() * 250, 24 + random() * 90, smoke, 0.1 + random() * 0.28);
  }
  // Keep the haze above the horizon.
  g.fillStyle = spec.ground; g.fillRect(0, horizon + 6, W, H - horizon - 6);
  const skyline = spec.skyline ?? "#0c0203";
  for (const [layer, lift, alpha] of [[0, 1.55, 0.6], [1, 1, 1]] as const) {
    let x = 0;
    while (x < W) {
      const w = 46 + random() * 130, h = (10 + random() * 58) * lift, roof = 10 + random() * 26;
      g.fillStyle = tint(skyline, alpha);
      g.beginPath();
      g.moveTo(x, horizon + 8); g.lineTo(x, horizon - h);
      g.lineTo(x - 14, horizon - h + 4);
      g.lineTo(x + w * 0.22, horizon - h - roof);
      g.lineTo(x + w * (random() < 0.3 ? 0.5 : 0.78), horizon - h - roof * (random() < 0.3 ? 0.3 : 1));
      g.lineTo(x + w + 14, horizon - h + 4); g.lineTo(x + w, horizon - h); g.lineTo(x + w, horizon + 8);
      g.fill();
      if (random() < 0.28) { g.fillRect(x + w * random(), horizon - h - roof - 20 - random() * 46, 3, 70); }
      if (layer === 1) for (let n = 0; n < 4; n++) if (random() < 0.3) { g.fillStyle = `rgba(255,${120 + Math.round(random() * 90)},40,0.9)`; g.fillRect(x + 8 + random() * (w - 20), horizon - h + 6 + random() * h * 0.5, 5, 8); }
      x += w * (0.75 + random() * 0.6);
    }
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.mapping = THREE.EquirectangularReflectionMapping;
  return texture;
}

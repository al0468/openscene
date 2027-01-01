/// <reference lib="dom" />
// Textures drawn on a canvas inside the browser: deterministic, and nothing to license.
import * as THREE from "three";
import type { EnvironmentSpec, ImageSpec, MaterialSpec } from "../../core/spec.js";

function seeded(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = width; c.height = height;
  return [c, c.getContext("2d")!];
}

/** Soft round blobs that wrap around the left and right edges. */
function blobs(g: CanvasRenderingContext2D, random: () => number, count: number, radius: [number, number], color: string): void {
  const { width, height } = g.canvas;
  g.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const x = random() * width, y = height * (0.08 + 0.84 * random()), r = radius[0] + random() * (radius[1] - radius[0]);
    for (const dx of [-width, 0, width]) { g.beginPath(); g.ellipse(x + dx, y, r, r * (0.5 + random() * 0.5), random() * 3, 0, Math.PI * 2); g.fill(); }
  }
}

const painters: Record<NonNullable<MaterialSpec["texture"]>, (g: CanvasRenderingContext2D, random: () => number) => void> = {
  paper(g, random) {
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 9000; i++) {
      const x = random() * 1024, y = random() * 512, a = random() * Math.PI, l = 3 + random() * 12;
      g.strokeStyle = `rgba(120,105,80,${0.04 + random() * 0.1})`;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  },
  layers(g, random) {
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, 1024, 512);
    for (let y = 0; y < 512; y += 8) { g.fillStyle = `rgba(95,85,70,${0.25 + random() * 0.25})`; g.fillRect(0, y, 1024, 1 + random() * 2); }
  },
  wood(g, random) {
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(0,0,0,${random() * 0.14})`; g.fillRect(0, random() * 512, 1024, 1 + random() * 7); }
  },
  earth(g, random) {
    g.fillStyle = "#1c5fa8"; g.fillRect(0, 0, 1024, 512);
    blobs(g, random, 26, [30, 75], "#3f8a5a");
    blobs(g, random, 140, [5, 28], "#3f8a5a");
    blobs(g, random, 70, [4, 18], "#8a8c5a");
    blobs(g, random, 420, [3, 14], "rgba(255,255,255,0.12)");
    g.fillStyle = "#eef4fa"; g.fillRect(0, 0, 1024, 26); g.fillRect(0, 486, 1024, 26);
  },
  moon(g, random) {
    g.fillStyle = "#d9d9d4"; g.fillRect(0, 0, 1024, 512);
    blobs(g, random, 24, [30, 90], "rgba(90,90,95,0.28)");
    for (let i = 0; i < 420; i++) {
      const x = random() * 1024, y = random() * 512, r = 2 + random() ** 3 * 30;
      g.fillStyle = "rgba(80,80,85,0.25)"; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      g.strokeStyle = "rgba(255,255,255,0.45)"; g.lineWidth = 1 + r / 14; g.beginPath(); g.arc(x, y, r, 0.6, 3.4); g.stroke();
    }
  },
  windows(g, random) {
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, 256, 512);
    for (let y = 12; y < 500; y += 24) for (let x = 12; x < 240; x += 28) { g.fillStyle = random() < 0.3 ? "#ffe2a0" : "#5d6478"; g.fillRect(x, y, 15, 12); }
  },
};

export function proceduralTexture(name: NonNullable<MaterialSpec["texture"]>, repeat: readonly [number, number] = [1, 1]): THREE.Texture {
  const [c, g] = canvas(name === "windows" ? 256 : 1024, 512);
  painters[name](g, seeded(1234));
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat[0], repeat[1]);
  texture.anisotropy = 8;
  return texture;
}

export function skyTexture(sky: NonNullable<EnvironmentSpec["sky"]>, width: number, height: number): THREE.Texture {
  const [c, g] = canvas(width, height);
  const gradient = g.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, sky.top); gradient.addColorStop(1, sky.bottom);
  g.fillStyle = gradient; g.fillRect(0, 0, width, height);
  const random = seeded(77);
  for (let i = 0; i < 260 && (sky.stars ?? 0) > 0; i++) {
    g.fillStyle = `rgba(255,255,255,${(sky.stars ?? 0) * (0.2 + random() * 0.6)})`;
    g.beginPath(); g.arc(random() * width, random() * height, 0.6 + random() * 1.8, 0, 7); g.fill();
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export interface LoadedImage {
  texture: THREE.Texture;
  pixels: number;
  /** Some pixels are see-through, so the mesh has to be blended. */
  alpha: boolean;
}

const seeThrough = (rgba: Uint8Array | Uint8ClampedArray): boolean => {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i]! < 255) return true;
  return false;
};

/** Turns the content of a `TextureImage` into a three.js texture. */
export async function imageTexture(spec: ImageSpec): Promise<LoadedImage> {
  const picture = new Image();
  picture.src = spec.url;
  await picture.decode().catch(() => { throw new Error("openscene: a textureImage() picture could not be decoded"); });
  const { naturalWidth: width, naturalHeight: height } = picture;
  const [, g] = canvas(width, height);
  g.drawImage(picture, 0, 0);
  const alpha = seeThrough(g.getImageData(0, 0, width, height).data);
  const texture = new THREE.Texture(picture);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return { texture, pixels: width * height, alpha };
}

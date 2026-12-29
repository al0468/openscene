import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import type { ImageSpec } from "./spec.js";

/** Raw pixels: `width × height` of RGB or RGBA bytes, row by row starting at the top. */
export interface PixelGrid {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

/** A picture to wrap onto a mesh with `material.image`. Make one with `textureImage()`. */
export class TextureImage {
  constructor(
    /** Fingerprint of the content: equal pictures are sent to the renderer once. */
    readonly key: string,
    readonly spec: ImageSpec,
  ) {}
}

const MAX_SIDE = 8192;
const fingerprint = (header: string, content: string | Buffer): string => createHash("sha1").update(header).update(content).digest("hex");

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type: string, content: Buffer): Buffer {
  const out = Buffer.alloc(content.length + 12);
  out.writeUInt32BE(content.length, 0);
  out.write(type, 4, "latin1");
  content.copy(out, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < content.length + 8; i++) crc = CRC[(crc ^ out[i]!) & 255]! ^ (crc >>> 8);
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, content.length + 8);
  return out;
}

/** Lossless PNG, compressed fast: a map that changes on every frame has to cross to the browser quickly. */
function png(width: number, height: number, channels: 3 | 4, data: Uint8Array | Uint8ClampedArray): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, channels === 4 ? 6 : 2, 0, 0, 0], 8);
  const stride = width * channels;
  const rows = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const to = y * (stride + 1), from = y * stride;
    rows[to] = 2; // "up" filter: each byte minus the one above, which packs smooth maps well
    for (let x = 0; x < stride; x++) rows[to + 1 + x] = data[from + x]! - (y ? data[from - stride + x]! : 0);
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows, { level: 1 })), chunk("IEND", Buffer.alloc(0))]);
}

function fromPixels({ width, height, data }: PixelGrid): TextureImage {
  if (![width, height].every((n) => Number.isInteger(n) && n >= 1 && n <= MAX_SIDE)) {
    throw new RangeError(`textureImage(): width and height must be whole numbers from 1 to ${MAX_SIDE}, got ${width} × ${height}`);
  }
  const pixels = width * height;
  if (data.length !== pixels * 3 && data.length !== pixels * 4) {
    throw new RangeError(`textureImage(): ${width} × ${height} needs ${pixels * 3} (RGB) or ${pixels * 4} (RGBA) bytes, got ${data.length}`);
  }
  const channels = data.length === pixels * 3 ? 3 : 4;
  // Encoded now, so the caller may reuse and overwrite its buffer for the next picture.
  const url = `data:image/png;base64,${png(width, height, channels, data).toString("base64")}`;
  return new TextureImage(fingerprint("url", url), { url });
}

function fromFile(path: string): string {
  const bytes = readFileSync(path);
  const type = bytes.toString("latin1", 1, 4) === "PNG" ? "png"
    : bytes[0] === 0xff && bytes[1] === 0xd8 ? "jpeg"
    : bytes.toString("latin1", 8, 12) === "WEBP" ? "webp"
    : undefined;
  if (!type) throw new Error(`textureImage(): "${path}" is not a PNG, JPEG or WebP file`);
  return `data:image/${type};base64,${bytes.toString("base64")}`;
}

/**
 * Prepares a picture for `material.image`: a PNG/JPEG/WebP file, a base64 data URI of one, or raw pixels.
 * For a `globe` use an equirectangular map: longitude -180..180 from left to right, latitude 90..-90 from top to bottom.
 */
export function textureImage(source: string | PixelGrid): TextureImage {
  if (typeof source !== "string") return fromPixels(source);
  if (source.startsWith("data:") && !/^data:image\/(png|jpeg|webp);base64,/.test(source)) {
    throw new Error("textureImage(): a data URI must be a base64 PNG, JPEG or WebP picture");
  }
  const url = source.startsWith("data:") ? source : fromFile(source);
  return new TextureImage(fingerprint("url", url), { url });
}

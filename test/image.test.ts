import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Scene, Dynamic, FrameRenderer, findChrome, latLon, textureImage, animateParam, type TextureImage, type Vec3 } from "../src/index.js";

let hasChrome = true;
try { findChrome(); } catch { hasChrome = false; }
const options = { skip: hasChrome ? false : "Chrome or Chromium is not installed" };

type RGB = [number, number, number];
const RED: RGB = [200, 30, 30], GREEN: RGB = [30, 160, 60], BLUE: RGB = [40, 70, 200], YELLOW: RGB = [220, 200, 40], WHITE: RGB = [240, 240, 240], GREY: RGB = [90, 90, 90];

/** Polar caps, and four meridian sectors centred on longitudes 0 (red), 90E (green), 90W (blue) and 180 (yellow). */
function sectors(red: RGB = RED): TextureImage {
  const width = 360, height = 180;
  const data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const lat = 90 - (y + 0.5), lon = x + 0.5 - 180;
      const color = lat > 55 ? WHITE : lat < -55 ? GREY : Math.abs(lon) < 45 ? red : lon >= 45 && lon < 135 ? GREEN : lon <= -45 && lon > -135 ? BLUE : YELLOW;
      data.set(color, (y * width + x) * 3);
    }
  }
  return textureImage({ width, height, data });
}

const globe = (image: TextureImage, extra: { shading?: "lit" | "flat"; opacity?: number } = {}) => ({
  kind: "mesh" as const, geometry: { kind: "globe" as const, radius: 2 }, at: [0, 0, 0] as Vec3, color: "#ffffff", shading: "flat" as const, material: { image }, ...extra,
});

/** A square frame with the globe (radius 100 px) seen from the given direction. */
function view(image: TextureImage, azimuth: number, elevation = 0, extra: Parameters<typeof globe>[1] = {}) {
  const scene = new Scene({ width: 240, height: 240, camera: { azimuth, elevation, scale: 50 } });
  scene.add(new Dynamic(() => [globe(image, extra)]));
  return scene.frameAt(0);
}

const open = () => FrameRenderer.open({ width: 240, height: 240, pixelRatio: 1, background: "#000000", glow: 0, font: "monospace" });

/** The color of a pixel, measured from the centre of the frame (right, down). */
function pixel(png: Buffer, dx = 0, dy = 0): RGB {
  const raw = execFileSync("ffmpeg", ["-loglevel", "error", "-i", "-", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { input: png, maxBuffer: 1e7 });
  const at = ((120 + dy) * 240 + 120 + dx) * 3;
  return [raw[at]!, raw[at + 1]!, raw[at + 2]!];
}

const near = (got: RGB, want: RGB, what: string) =>
  assert.ok(got.every((v, i) => Math.abs(v - want[i]!) <= 6), `${what}: got ${got}, expected ${want}`);

test("latLon follows the globe: longitude 0 on +x, 90E on +y, north on +z", () => {
  const close = (a: Vec3, b: Vec3) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]!) < 1e-9, `${a} != ${b}`));
  close(latLon(0, 0, 2), [2, 0, 0]);
  close(latLon(0, 90), [0, 1, 0]);
  close(latLon(90, 37), [0, 0, 1]);
  close(latLon(0, 180), [-1, 0, 0]);
});

test("textureImage checks its input and names a picture by its content", () => {
  const data = new Uint8Array([255, 0, 0, 0, 255, 0]);
  const first = textureImage({ width: 2, height: 1, data });
  assert.equal(textureImage({ width: 2, height: 1, data }).key, first.key);
  assert.notEqual(textureImage({ width: 1, height: 2, data }).key, first.key);
  data[0] = 0; // the caller may reuse its buffer
  assert.notEqual(textureImage({ width: 2, height: 1, data }).key, first.key);
  assert.match(first.spec.url, /^data:image\/png;base64,/);

  assert.throws(() => textureImage({ width: 2, height: 2, data }), /needs 12 \(RGB\) or 16 \(RGBA\)/);
  assert.throws(() => textureImage({ width: 0, height: 1, data }), RangeError);
  assert.throws(() => textureImage("data:text/plain;base64,AAAA"), /data URI/);
  const directory = mkdtempSync(join(tmpdir(), "openscene-"));
  writeFileSync(join(directory, "a.png"), "not a picture");
  assert.throws(() => textureImage(join(directory, "a.png")), /not a PNG/);
  rmSync(directory, { recursive: true, force: true });
});

test("a frame carries each picture once and refers to it by key", () => {
  const image = sectors();
  const scene = new Scene();
  scene.add(new Dynamic(() => [globe(image), { ...globe(image), at: [5, 0, 0] }]));
  const frame = scene.frameAt(0);
  assert.deepEqual(Object.keys(frame.images!), [image.key]);
  assert.ok(frame.nodes.every((n) => n.type === "mesh" && n.material!.image === image.key));
  const plain = new Scene();
  plain.add(new Dynamic(() => [{ ...globe(image), material: { texture: "moon" } }]));
  assert.equal("images" in plain.frameAt(0), false);
  const wrong = new Scene();
  wrong.add(new Dynamic(() => [{ ...globe(image), material: { image: "data:image/png;base64,AA" as never } }]));
  assert.throws(() => wrong.frameAt(0), /textureImage/);
});

test("the map lands where latLon says, with its own colors", options, async () => {
  const image = sectors();
  const renderer = await open();
  try {
    const front = await renderer.frame(view(image, 0));
    near(pixel(front), RED, "longitude 0 faces +x");
    near(pixel(front, 85), GREEN, "east is to the right");
    near(pixel(front, -85), BLUE, "west is to the left");
    near(pixel(front, 0, -92), WHITE, "north is up");
    near(pixel(front, 0, 92), GREY, "south is down");
    near(pixel(await renderer.frame(view(image, 90))), GREEN, "90E faces +y");
    near(pixel(await renderer.frame(view(image, 180))), YELLOW, "the date line faces -x");
    near(pixel(await renderer.frame(view(image, 0, 90))), WHITE, "seen from above");
  } finally {
    await renderer.close();
  }
});

test("a picture can change from frame to frame, also from a file and with motion blur", options, async () => {
  const directory = mkdtempSync(join(tmpdir(), "openscene-"));
  const renderer = await open();
  try {
    const red = sectors(), dim = sectors([100, 100, 100]);
    near(pixel(await renderer.frame(view(red, 0))), RED, "first picture");
    near(pixel(await renderer.frame(view(dim, 0))), [100, 100, 100], "second picture on the same mesh");
    near(pixel(await renderer.frame(view(red, 0))), RED, "back to the first, already held by the page");
    const [r, g] = pixel(await renderer.frame([view(dim, 0), view(red, 0)]));
    assert.ok(r > 110 && r < 190 && g > 40 && g < 90, `motion blur averages both pictures, got ${r}, ${g}`);

    const file = join(directory, "plain.png");
    execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "color=c=0x28468c:s=64x32", "-frames:v", "1", file]);
    near(pixel(await renderer.frame(view(textureImage(file), 0))), [40, 70, 140], "PNG file");
    const uri = `data:image/png;base64,${execFileSync("base64", ["-w0", file], { encoding: "utf8" })}`;
    near(pixel(await renderer.frame(view(textureImage(uri), 0))), [40, 70, 140], "data URI");
  } finally {
    await renderer.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a see-through picture shows what is behind, and a globe can fade out again", options, async () => {
  const clear = textureImage({ width: 2, height: 1, data: new Uint8Array([255, 255, 255, 0, 255, 255, 255, 0]) });
  const renderer = await open();
  try {
    near(pixel(await renderer.frame(view(clear, 0))), [0, 0, 0], "a fully transparent picture");
    const image = sectors();
    for (const shading of ["flat", "lit"] as const) {
      const full = pixel(await renderer.frame(view(image, 0, 0, { shading, opacity: 1 })));
      const faded = pixel(await renderer.frame(view(image, 0, 0, { shading, opacity: 0.3 })));
      assert.ok(faded[0] < full[0] * 0.6, `${shading}: opacity 0.3 after 1 must be darker, got ${faded} after ${full}`);
    }
  } finally {
    await renderer.close();
  }
});

test("a parameter can drive the map through the timeline", () => {
  const maps = [sectors(), sectors(BLUE)];
  const scene = new Scene();
  const earth = new Dynamic((t) => [globe(maps[t < 0.5 ? 0 : 1]!)]);
  scene.add(earth).play(animateParam(earth, 0, 1, 2));
  assert.deepEqual(Object.keys(scene.frameAt(0).images!), [maps[0]!.key]);
  assert.deepEqual(Object.keys(scene.frameAt(2).images!), [maps[1]!.key]);
});

test("a tube and a textured mesh can fade out after being opaque", options, async () => {
  const renderer = await open();
  try {
    const shapes = {
      tube: { kind: "tube" as const, points: [[0, 0, -1.5], [0, 0, 1.5]] as Vec3[], radii: 0.8, color: "#ffffff" },
      mesh: { kind: "mesh" as const, geometry: { kind: "sphere" as const, radius: 1.5 }, at: [0, 0, 0] as Vec3, color: "#ffffff", material: { texture: "paper" as const } },
    };
    for (const [name, shape] of Object.entries(shapes)) {
      const draw = async (opacity: number) => {
        const scene = new Scene({ width: 240, height: 240, camera: { azimuth: 0, elevation: 0, scale: 50 } });
        scene.add(new Dynamic(() => [{ ...shape, opacity }]));
        return pixel(await renderer.frame(scene.frameAt(0)))[0];
      };
      const full = await draw(1), faded = await draw(0.3);
      assert.ok(faded < full * 0.7, `${name}: ${faded} after ${full}`);
    }
  } finally {
    await renderer.close();
  }
});

test("pixels survive the trip to the browser exactly", options, async () => {
  const directory = mkdtempSync(join(tmpdir(), "openscene-"));
  try {
    const width = 31, height = 17;
    for (const channels of [3, 4]) {
      const data = Uint8Array.from({ length: width * height * channels }, (_, i) => (channels === 4 && i % 4 === 3 ? 255 : (i * 37 + 11) % 256));
      const file = join(directory, `${channels}.png`);
      writeFileSync(file, Buffer.from(textureImage({ width, height, data }).spec.url.split(",")[1]!, "base64"));
      const back = execFileSync("ffmpeg", ["-loglevel", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", channels === 3 ? "rgb24" : "rgba", "-"]);
      assert.deepEqual(new Uint8Array(back), data);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("render() redraws when the picture changes, also inside kept parts", options, async () => {
  const directory = mkdtempSync(join(tmpdir(), "openscene-"));
  try {
    const file = join(directory, "globe.mp4");
    const render = async (first: TextureImage, second: TextureImage) => {
      const scene = new Scene({ width: 240, height: 240, fps: 4, camera: { azimuth: 0, elevation: 0, scale: 50 } });
      const earth = new Dynamic((t) => [globe(t < 0.5 ? first : second)]);
      scene.add(earth).play(animateParam(earth, 0, 1, 1));
      await scene.render(file, { partSeconds: 1, keepParts: true });
      const raw = execFileSync("ffmpeg", ["-loglevel", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1e7 });
      return [0, 1, 2, 3].map((n) => raw[(n * 240 * 240 + 120 * 240 + 120) * 3]!);
    };
    const about = (got: number[], want: number[]) => assert.ok(got.every((v, i) => Math.abs(v - want[i]!) <= 12), `got ${got}, expected ${want}`);
    about(await render(sectors(), sectors([60, 60, 60])), [200, 200, 60, 60]);
    about(await render(sectors(), sectors([130, 130, 130])), [200, 200, 130, 130]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

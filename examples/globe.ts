// A made-up planet whose sea slowly rises: a map computed in code, wrapped onto a globe, changing with time.
import { Scene, Dynamic, animateParam, latLon, rotateZ, textureImage, type Primitive, type TextureImage, type Vec3 } from "../src/index.js";
import { pixelRatio, output } from "./settings.js";

const WIDTH = 720, HEIGHT = 360, RADIUS = 2;

// Heights come from a few waves through space, so there is no seam and no data file.
const heights = new Float32Array(WIDTH * HEIGHT);
for (let y = 0; y < HEIGHT; y++) {
  for (let x = 0; x < WIDTH; x++) {
    const [a, b, c] = latLon(90 - ((y + 0.5) * 180) / HEIGHT, ((x + 0.5) * 360) / WIDTH - 180);
    heights[y * WIDTH + x] = Math.sin(3 * a + 1.7 * b) + Math.sin(4 * c - 2 * a) + 0.6 * Math.sin(7 * b + 5 * c) + 0.3 * Math.sin(13 * a + 11 * c);
  }
}

const maps = new Map<number, TextureImage>();
/** The map with the sea at `level`. Each level is made once: the render asks for it on many frames. */
function mapAt(level: number): TextureImage {
  const step = Math.round(level * 25) / 25;
  let map = maps.get(step);
  if (!map) {
    const data = new Uint8Array(WIDTH * HEIGHT * 3);
    heights.forEach((height, i) => {
      const above = height - step;
      const color = above < 0 ? [20, 60 + 50 * Math.max(0, 1 + above), 130 + 50 * Math.max(0, 1 + above)]
        : above < 0.7 ? [60 + 90 * above, 140, 70]
        : above < 1.3 ? [140, 110, 75]
        : [235, 238, 242];
      data.set(color, i * 3);
    });
    maps.set(step, (map = textureImage({ width: WIDTH, height: HEIGHT, data })));
  }
  return map;
}

const CITIES = [{ name: "A", lat: 20, lon: 10 }, { name: "B", lat: -5, lon: 70 }];

const planet = new Dynamic((t, camera): Primitive[] => {
  const spin = -60 + 110 * t; // degrees
  const turn = (p: Vec3) => rotateZ(p, spin);
  const list: Primitive[] = [
    { kind: "mesh", geometry: { kind: "globe", radius: RADIUS }, at: [0, 0, 0], rotation: [0, 0, (spin * Math.PI) / 180], color: "#ffffff", material: { image: mapAt(-0.4 + 1.2 * t) } },
    { kind: "mesh", geometry: { kind: "sphere", radius: RADIUS * 1.08 }, at: [0, 0, 0], color: "#6fb7ff", keepColor: true, material: { halo: true } },
    { kind: "path", points: Array.from({ length: 129 }, (_, i) => latLon(0, (i * 360) / 128, RADIUS * 1.004)), color: "#ffffff", width: 1.5, opacity: 0.5 },
  ];
  for (const city of CITIES) {
    const at = turn(latLon(city.lat, city.lon, RADIUS * 1.01));
    const eye = camera.viewDirection(at);
    // Text is drawn over the picture, so hide a marker once it turns to the far side.
    if (at[0] * eye[0] + at[1] * eye[1] + at[2] * eye[2] <= 0) continue;
    list.push({ kind: "ball", center: at, radius: 0.04, color: "#ffffff", solid: true }, { kind: "label", at, text: city.name, color: "#ffffff", dx: 16, dy: -14 });
  }
  return list;
});

const scene = new Scene({ pixelRatio, camera: { azimuth: 0, elevation: 20, scale: 130 } });
scene.environment(() => ({
  sky: { top: "#000000", bottom: "#000000", stars: 0.6 },
  ambient: { color: "#8fa4e0", intensity: 0.7 },
  lights: [{ color: "#fff4e0", intensity: 2.6, from: [0.8, -0.6, 0.35] }],
}));
scene.add(planet).caption("Hành tinh giả định: mực biển dâng dần");
scene.play(animateParam(planet, 0, 1, 8)).wait(1);

await scene.render(output("globe"));

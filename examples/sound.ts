/** Nghe thử các hiệu ứng âm thanh: tiếng gõ chữ, sóng biển, suối, mưa, trống... */
import { pixelRatio, output } from "./settings.js";
import { Scene, Dynamic, withSound, label, create, fadeIn, animateParam, type Primitive, type SoundName } from "../src/index.js";

const scene = new Scene({ pixelRatio, typingSound: 0.8, fps: 24, camera: { azimuth: -90, elevation: 0 } });
const W = "#ffffff";
const steps = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);
const line = (points: [number, number, number][], width = 2.5): Primitive => ({ kind: "path", points, color: W, width });

const water = (height: number, speed: number) => new Dynamic((t) =>
  [0, 1, 2].map((k) => line(steps(120).map((u) => {
    const x = -5 + 10 * u;
    return [x, 0, -0.5 * k + height * Math.sin(2 * x - speed * t + k)];
  }))));
const rain = new Dynamic((t) => steps(70).map((u) => {
  const x = -5 + ((u * 61.7) % 1) * 10, z = 2.2 - ((u * 23.9 + t * 0.9) % 1) * 4.2;
  return line([[x, 0, z], [x - 0.08, 0, z - 0.3]], 1.5);
}));
const drum = new Dynamic(() => [2, 1.6, 0.9].map((r) =>
  line(steps(90).map((u) => [r * Math.cos(6.2832 * u), 0, r * Math.sin(6.2832 * u)]))));

function part(title: string, picture: Dynamic, sounds: SoundName[], seconds = 5): void {
  scene.title(title);
  scene.caption(`Hiệu ứng: ${sounds.join(" + ")}`);
  for (const name of sounds) withSound(picture, name, name === "drum" ? { every: 0.9 } : {});
  scene.play(fadeIn(picture, 0.5), animateParam(picture, 0, seconds, seconds));
  scene.clear(0.5);
}

part("Biển", water(0.3, 2), ["waves"], 7);
part("Sông suối", water(0.15, 5), ["stream", "birds"]);
part("Mưa giông", rain, ["rain", "thunder"]);
part("Trống đồng", drum, ["gong", "drum"]);
scene.play(create(label([0, 0, 0], "Hết phần nghe thử", W, 40), 1.5));
scene.sfx("ping").wait(2);

await scene.render(output("sound"));

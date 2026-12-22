import { Scene, squarePyramid, segment, point, dimension, create, fadeIn, orbit } from "../src/index.js";
import { pixelRatio, output } from "./settings.js";

const baseSide = 4;
const height = 3.6;
const scene = new Scene({ pixelRatio, camera: { azimuth: 15, elevation: 18, scale: 100, fov: 30 } });
const pyramid = squarePyramid(baseSide, height);
const center: [number, number, number] = [0, 0, -height / 2];
const apex = pyramid.vertex("S");

scene.title("Thể tích hình chóp tứ giác đều S.ABCD");
scene.play(create(pyramid, 2.5));
scene.caption("Đáy ABCD là hình vuông cạnh a = 4");
scene.play(fadeIn(dimension(pyramid.vertex("A"), pyramid.vertex("B"), "a = 4", [0.45, 0, 0])));
scene.wait(1);

scene.caption("O là tâm đáy, SO là đường cao h = 3,6");
scene.play(
  create(segment(pyramid.vertex("A"), pyramid.vertex("C"), { color: "#94a3b8" })),
  create(segment(pyramid.vertex("B"), pyramid.vertex("D"), { color: "#94a3b8" })),
);
scene.play(fadeIn(point(center, "O")), create(segment(center, apex, { color: "#f472b6", width: 4 })));
scene.wait(1);

scene.caption("Xoay hình: cạnh khuất tự đổi thành nét đứt");
scene.play(orbit(100, 5, 6));
scene.caption(`V = ⅓ · a² · h = ⅓ · 16 · 3,6 = ${pyramid.volume.toFixed(1).replace(".", ",")}`);
scene.wait(3);

await scene.render(output("pyramid"));

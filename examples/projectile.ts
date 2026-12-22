import { pixelRatio, output } from "./settings.js";
import { Scene, projectile, projectileBody, arrow, label, create, animateParam } from "../src/index.js";

const motion = projectile({ speed: 20, angle: 45 });
const scale = 0.22; // 1 m = 0.22 units
const scene = new Scene({ pixelRatio,
  camera: { azimuth: -90, elevation: 0, scale: 105, target: [(motion.range * scale) / 2, 0, 1.2] },
});
const body = projectileBody(motion, scale, 0.07);
const decimal = (x: number) => x.toFixed(2).replace(".", ",");

scene.title("Chuyển động ném xiên: v₀ = 20 m/s, α = 45°");
scene.play(
  create(arrow([0, 0, 0], [motion.range * scale + 1, 0, 0], "x", "#94a3b8"), 1),
  create(arrow([0, 0, 0], [0, 0, 3.8], "y", "#94a3b8"), 1),
);
scene.add(body);
scene.caption("vₓ nằm ngang không đổi · v_y thẳng đứng thay đổi đều");
scene.wait(1.5);
scene.play(animateParam(body, 0, motion.flightTime, 6));
scene.add(label([(motion.range * scale) / 2, 0, motion.maxHeight * scale + 0.6], `H = ${decimal(motion.maxHeight)} m`, "#fbbf24"));
scene.add(label([motion.range * scale - 1.1, 0, -0.4], `L = ${decimal(motion.range)} m`, "#fbbf24"));
scene.caption(`H = v₀²·sin²α / 2g  |  L = v₀²·sin2α / g  |  t = ${decimal(motion.flightTime)} s`);
scene.wait(3);

await scene.render(output("projectile"));

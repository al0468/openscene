/**
 * Draws a cube edge by edge: each edge is drawn with a pencil sound, each vertex gets a "ting".
 * A ghost solid hides nothing visually but makes edges behind it dashed while they are being drawn.
 */
import { Scene, cube, segment, label, fadeIn, orbit, mul, type Vec3 } from "../src/index.js";
import { pixelRatio, output } from "./settings.js";

const scene = new Scene({ typingSound: 0.7, pixelRatio, camera: { azimuth: 22, elevation: 20, scale: 102, fov: 30, target: [0, 0, -0.05] } });
const solid = cube(3);
const named = new Set<string>();
let note = 0;

/** Shows a vertex name with a "ting"; every note is higher than the previous one. */
function showVertex(name: string): void {
  if (named.has(name)) return;
  named.add(name);
  const position: Vec3 = mul(solid.vertex(name), 1.17);
  scene.sfx("ping", { volume: 0.5, pitch: 0.75 * 2 ** (note++ / 8) });
  scene.start(fadeIn(label(position, name, "#ffffff", 28), 0.25));
}

function drawEdge(from: string, to: string): void {
  showVertex(from);
  scene.draw(segment(solid.vertex(from), solid.vertex(to), { width: 3.5 }), 0.8);
  showVertex(to);
  scene.wait(0.15);
}

scene.add(cube(3, { names: [], ghost: true }));
scene.title("Dựng hình lập phương ABCD.A'B'C'D'");
scene.wait(1.5);

scene.caption("Vẽ đáy ABCD");
for (const [a, b] of [["A", "B"], ["B", "C"], ["C", "D"], ["D", "A"]] as const) drawEdge(a, b);

scene.caption("Dựng bốn cạnh bên");
for (const v of ["A", "B", "C", "D"]) drawEdge(v, `${v}'`);

scene.caption("Khép mặt trên A'B'C'D'");
for (const [a, b] of [["A'", "B'"], ["B'", "C'"], ["C'", "D'"], ["D'", "A'"]] as const) drawEdge(a, b);

scene.caption("Xoay hình: cạnh khuất tự đổi thành nét đứt");
scene.sfx("gong", { volume: 0.5 });
scene.play(fadeIn(cube(3, { names: [], edgeColor: "#ffffff", faceOpacity: 0.16 }), 1));
scene.sfx("whoosh");
scene.play(orbit(130, 5, 8));
scene.caption("Cạnh a = 3 nên thể tích V = a³ = 27");
scene.sfx("ping");
scene.wait(3.5);

await scene.render(output("solids-3d"));

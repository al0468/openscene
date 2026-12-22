/**
 * Timeline basics: play, start, wait.
 * The time (seconds) of every step is printed, and preview frames are saved to out/frames/basics/.
 */
import { Scene, fadeIn, fadeOut, moveBy, point, label, segment, view } from "../src/index.js";
import { pixelRatio, output } from "./settings.js";

const scene = new Scene({ pixelRatio, camera: { azimuth: -90, elevation: 0, scale: 100, target: [0, 0, 0] } });
const v = view({ scale: 100 });
const log = (step: string) => console.log(`${scene.duration.toFixed(1).padStart(5)} s  ${step}`);

const a = point(v.at(-300, 0), "A");
const b = point(v.at(0, 0), "B");
const c = point(v.at(300, 0), "C");
const ground = segment(v.at(-420, 80), v.at(420, 80));

scene.title("Dòng thời gian");

// play: runs to the end before the next command (time moves forward).
scene.play(fadeIn(a, 1));
log("A appears");

// play with several animations: they run together and time moves by the longest one.
scene.play(fadeIn(b, 1), fadeIn(c, 2));
log("B and C appear together");

// wait: time passes, nothing happens.
scene.wait(1);

// start: begins an animation without moving time, so the next command runs at the same time.
scene.start(moveBy(a, [0, 0, 1.5], 3));
scene.caption("A đang bay lên, trong khi mình viết tiếp");
scene.wait(1);
scene.play(moveBy(c, [0, 0, 1], 1));
scene.wait(1.2);
log("A finished moving");

scene.play(fadeIn(ground, 0.5), fadeOut(b, 0.5));
scene.add(label(v.at(0, -120), "Thứ tự lệnh quyết định thời điểm", "#ffffff", 22));
scene.wait(1);

console.log(`Total: ${scene.duration.toFixed(1)} s`);
for (const t of [0.5, 2, 4.2, 6.5]) await scene.snapshot(t, `out/frames/basics/t${t}.png`);
await scene.render(output("basics"));

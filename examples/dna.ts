import { pixelRatio, output } from "./settings.js";
import { Scene, dna, hydrogenBonds, create, rotate, dimension } from "../src/index.js";

const sequence = "ATGCGTACGTTAGCATGCCA";
const helix = dna(sequence);
const scene = new Scene({ pixelRatio, camera: { azimuth: 0, elevation: 8, scale: 66, target: [0, 0, -0.15] } });

scene.title("Cấu trúc xoắn kép của ADN");
scene.caption("Nguyên tắc bổ sung: A – T, G – C");
scene.play(create(helix, 3));
scene.play(rotate(helix, 180, 5));
scene.add(dimension([0, 1.3, -helix.length / 2], [0, 1.3, -helix.length / 2 + 3.4], "3,4 nm", [0, 0.5, 0]));
scene.caption(`Mỗi chu kì xoắn: 10 cặp nu, cao 3,4 nm\nĐoạn ${sequence.length} cặp nu có ${hydrogenBonds(sequence)} liên kết hiđro`);
scene.play(rotate(helix, 180, 5));
scene.wait(1);

await scene.render(output("dna"));

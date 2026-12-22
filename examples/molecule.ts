import { pixelRatio, output } from "./settings.js";
import { Scene, water, carbonDioxide, methane, label, fadeIn, orbit } from "../src/index.js";

const scene = new Scene({ pixelRatio, camera: { azimuth: 10, elevation: 15, scale: 150 } });
const molecules = [water(), carbonDioxide(), methane()];
const names = ["H₂O · gấp khúc · 104,5°", "CO₂ · thẳng · 180°", "CH₄ · tứ diện · 109,5°"];

scene.title("Hình dạng phân tử trong không gian");
molecules.forEach((molecule, i) => {
  // Xếp ba phân tử theo phương ngang của màn hình.
  const offset = (i - 1) * 2.9;
  const shift = (p: readonly [number, number, number]): [number, number, number] => [p[0], p[1] + offset, p[2]];
  molecule.atoms.forEach((atom) => (atom.at = shift(atom.at)));
  scene.play(fadeIn(molecule), fadeIn(label([0, offset, -1.6], names[i]!, "#fde68a", 22)));
});
scene.wait(1);
scene.play(orbit(40, 3));
scene.play(orbit(-60, 4, 10));
scene.wait(1);

await scene.render(output("molecule"));

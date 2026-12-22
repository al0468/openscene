/** 1000 năm vật lý: các hình vẽ mang tính minh hoạ, không đúng tỉ lệ. */
import {
  Scene, Dynamic, label, create, typeIn, fadeIn, animateParam, orbit, focus, defocus, setCamera,
  projectile, type Animation, type CameraState, type Primitive, type SceneObject, type Vec3,
} from "../src/index.js";
import { pixelRatio, output } from "./settings.js";

const TAU = 2 * Math.PI;
const W = "#ffffff";
const DIM = "#94a3b8";
const FRONT: Partial<CameraState> = { azimuth: -90, elevation: 0, scale: 100, target: [0, 0, 0] };

const steps = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);
const path = (points: Vec3[], width = 2.5, extra: Partial<Extract<Primitive, { kind: "path" }>> = {}): Primitive =>
  ({ kind: "path", points, color: W, width, autoHide: false, ...extra });
const dot = (center: Vec3, radius: number, opacity = 1): Primitive =>
  ({ kind: "ball", center, radius, color: W, solid: true, opacity });
const text = (at: Vec3, t: string, size = 22, color = W): Primitive => ({ kind: "label", at, text: t, color, size });
/** Đường tròn / elip trong mặt phẳng đứng Oxz. */
const ring = (x: number, z: number, rx: number, rz = rx, from = 0, to = TAU): Vec3[] =>
  steps(96).map((u) => [x + rx * Math.cos(from + (to - from) * u), 0, z + rz * Math.sin(from + (to - from) * u)]);
/** Đường tròn nằm ngang. */
const flat = (r: number, z = 0): Vec3[] => steps(96).map((u) => [r * Math.cos(TAU * u), r * Math.sin(TAU * u), z]);
const shape = (build: (t: number) => Primitive[]) => new Dynamic(build);

const scene = new Scene({ pixelRatio, captionMargin: 62 });

// Thanh thời gian 1000 → 2026.
const marks: { time: number; year: number }[] = [{ time: 0, year: 1000 }];
scene.overlay((time) => {
  let i = 0;
  while (i + 1 < marks.length && marks[i + 1]!.time <= time) i++;
  const now = marks[i]!;
  const before = marks[Math.max(0, i - 1)]!;
  const u = Math.min(1, (time - now.time) / 1.2);
  const year = before.year + (now.year - before.year) * u * u * (3 - 2 * u);
  const x = (y: number) => 140 + ((y - 1000) / 1026) * 1000;
  const tick = (y: number) =>
    `<line x1="${x(y)}" y1="694" x2="${x(y)}" y2="702" stroke="#666"/><text x="${x(y) - 15}" y="716" fill="#777" font-size="12" font-family="DejaVu Sans Mono">${y}</text>`;
  return `<line x1="140" y1="698" x2="1140" y2="698" stroke="#444"/>${[1000, 1200, 1400, 1600, 1800, 2026].map(tick).join("")}<line x1="140" y1="698" x2="${x(year).toFixed(1)}" y2="698" stroke="#fff" stroke-width="2"/><circle cx="${x(year).toFixed(1)}" cy="698" r="5" fill="#fff"/>`;
});

interface Chapter {
  year: number;
  title: string;
  caption: string;
  camera?: Partial<CameraState>;
  /** Đối tượng vẽ dần lúc mở chương. */
  draw?: SceneObject[];
  /** Phần chuyển động chính. */
  move?: SceneObject;
  seconds?: number;
  extra?: Animation[];
}

function chapter(c: Chapter): void {
  marks.push({ time: scene.duration, year: c.year });
  // Thu nhỏ và nâng hình để chừa chỗ cho tiêu đề và lời giải thích.
  const view = { ...FRONT, ...c.camera } as CameraState;
  const scale = view.scale * 0.84;
  scene.play(setCamera({ ...view, scale, target: [view.target[0], view.target[1], view.target[2] - 22 / scale] }));
  scene.title(`${c.year} · ${c.title}`);
  scene.caption(c.caption);
  const intro: Animation[] = [focus(0.8), ...(c.draw ?? []).map((o) => create(o, 1.8))];
  if (c.move) intro.push(fadeIn(c.move, 0.8));
  scene.play(...intro);
  const seconds = c.seconds ?? 4.5;
  scene.play(...(c.move ? [animateParam(c.move, 0, seconds, seconds)] : []), ...(c.extra ?? []), ...(c.move || c.extra ? [] : [{ duration: seconds, apply: () => {} }]));
  scene.wait(Math.max(0.6, scene.typingTime(c.caption) + 1.2 - seconds - 1.8));
  scene.clear(0.6, defocus(0.6));
}

// ── Mở đầu ──
const big = label([0, 0, 0.5], "1000 NĂM VẬT LÝ", W, 72);
const sub = label([0, 0, -0.7], "Con người đã hiểu vũ trụ như thế nào?", W, 26);
scene.play(setCamera(FRONT));
scene.play(typeIn(big, 1.6));
scene.play(typeIn(sub, 1.6));
scene.wait(1.6);
scene.clear(0.7, defocus(0.7));

// ── 1021: buồng tối ──
const flame: Vec3[] = [[-4, 0, 0.9], [-3.82, 0, 1.25], [-4, 0, 1.75], [-4.18, 0, 1.25], [-4, 0, 0.9]];
chapter({
  year: 1021,
  title: "Ibn al-Haytham",
  caption: "Ánh sáng truyền thẳng từ vật đến mắt.\nQua một lỗ nhỏ, ảnh bị lộn ngược.",
  draw: [
    shape(() => [
      path(flame), path([[-4, 0, -1.4], [-4, 0, 0.9]], 6),
      path([[0, 0, 0.12], [0, 0, 2.2]], 4), path([[0, 0, -0.12], [0, 0, -2.2]], 4),
      path([[3, 0, -2.2], [3, 0, 2.2]], 4),
    ]),
  ],
  // Ảnh = vật đối xứng qua lỗ, thu nhỏ theo tỉ lệ khoảng cách 3/4.
  move: shape((t) => {
    const u = Math.min(1, t / 2.5);
    const image = (p: Vec3): Vec3 => [-0.75 * p[0], 0, -0.75 * p[2]];
    const ray = (p: Vec3) => path([p, [p[0] + (image(p)[0] - p[0]) * u, 0, p[2] * (1 - u) + image(p)[2] * u]], 1.5, { opacity: 0.7 });
    return [
      ray([-4, 0, 1.75]), ray([-4, 0, -1.4]),
      ...(u >= 1 ? [path(flame.map(image)), path([image([-4, 0, -1.4]), image([-4, 0, 0.9])], 5)] : []),
    ];
  }),
});

// ── 1543: nhật tâm ──
const planets = [[1, 1.9], [1.7, 1.15], [2.5, 0.75], [3.3, 0.45], [4.3, 0.2]] as const;
chapter({
  year: 1543,
  title: "Copernicus",
  caption: "Mặt Trời nằm ở trung tâm.\nTrái Đất chỉ là một hành tinh quay quanh nó.",
  camera: { elevation: 32, scale: 90 },
  draw: [shape(() => planets.map(([r]) => path(flat(r), 1.5, { opacity: 0.5 })))],
  move: shape((t) => [
    dot([0, 0, 0], 0.34),
    ...planets.map(([r, w], i) => dot([r * Math.cos(w * t + i * 2), r * Math.sin(w * t + i * 2), 0], 0.1)),
  ]),
  extra: [orbit(35, 4.5)],
});

// ── 1609: Kepler ──
const A = 3.6, E = 0.65, B = A * Math.sqrt(1 - E * E);
/** Giải phương trình Kepler M = E - e·sinE bằng phương pháp Newton. */
const kepler = (M: number): Vec3 => {
  let x = M;
  for (let i = 0; i < 20; i++) x -= (x - E * Math.sin(x) - M) / (1 - E * Math.cos(x));
  return [A * Math.cos(x), 0, B * Math.sin(x)];
};
chapter({
  year: 1609,
  title: "Kepler",
  caption: "Quỹ đạo là hình elip. Trong cùng một khoảng thời gian,\nđường nối với Mặt Trời quét những diện tích bằng nhau.",
  draw: [shape(() => [path(ring(0, 0, A, B), 2), dot([A * E, 0, 0], 0.25)])],
  move: shape((t) => {
    const M = (TAU * t) / 4.5 + Math.PI * 0.6;
    const sector: Vec3[] = [[A * E, 0, 0], ...steps(30).map((u) => kepler(M - 0.55 + 0.55 * u))];
    return [{ kind: "face", points: sector, color: W, opacity: 0.8 }, path([...sector, sector[0]!], 1.5), dot(kepler(M), 0.13)];
  }),
  seconds: 5.5,
});

// ── 1638: Galileo ──
const throwIt = projectile({ speed: 10, angle: 0, height: 5, g: 10 });
const place = (p: Vec3): Vec3 => [-4 + p[0] * 0.8, 0, -2 + p[2] * 0.75];
chapter({
  year: 1638,
  title: "Galileo",
  caption: "Rơi và ném ngang chạm đất cùng lúc.\nQuỹ đạo ném là một đường parabol.",
  draw: [shape(() => [path([[-4.8, 0, -2], [4.8, 0, -2]], 2), path([place([0, 0, 5]), [-4, 0, -2]], 1.5, { dashed: true })])],
  move: shape((t) => {
    const s = Math.min(1, t / 3) * throwIt.flightTime;
    const out: Primitive[] = [path(steps(60).map((u) => place(throwIt.position(s * u))), 2, { dashed: true })];
    for (const k of [0, 0.25, 0.5, 0.75, 1]) {
      const at = k * throwIt.flightTime;
      if (at <= s) {
        const p = place(throwIt.position(at));
        out.push(dot(p, 0.07, 0.6), dot([-4, 0, p[2]], 0.07, 0.6), path([[-4, 0, p[2]], p], 1, { opacity: 0.35 }));
      }
    }
    const p = place(throwIt.position(s));
    return [...out, dot(p, 0.16), dot([-4, 0, p[2]], 0.16)];
  }),
});

// ── 1687: khẩu pháo của Newton ──
/** Tích phân quỹ đạo quanh hành tinh (GM = 1, bắn ngang từ r = 1,45). */
function cannon(speed: number): Vec3[] {
  let x = 0, z = 1.45, vx = speed, vz = 0, angle = 0;
  const out: Vec3[] = [];
  const dt = 0.004;
  for (let i = 0; i < 8000 && Math.abs(angle) < TAU; i++) {
    const r = Math.hypot(x, z);
    if (r < 1) break;
    vx -= (x / r ** 3) * dt;
    vz -= (z / r ** 3) * dt;
    const before = Math.atan2(x, z);
    x += vx * dt;
    z += vz * dt;
    let step = Math.atan2(x, z) - before;
    if (step < -Math.PI) step += TAU;
    angle += step;
    if (i % 12 === 0) out.push([x * 1.35, 0, z * 1.35 - 0.2]);
  }
  return out;
}
const circular = Math.sqrt(1 / 1.45);
const shots = [0.55, 0.72, 0.85, 1].map((k) => cannon(circular * k));
chapter({
  year: 1687,
  title: "Newton",
  caption: "Quả táo rơi và Mặt Trăng quay: cùng một lực hấp dẫn.\nBắn đủ nhanh, vật sẽ rơi mãi quanh Trái Đất.",
  draw: [shape(() => [path(ring(0, -0.2, 1.35), 3), path([[0, 0, 1.15], [0, 0, 1.76]], 6), text([4.2, 0, 0.3], "F = G·m₁·m₂/r²", 24)])],
  move: shape((t) =>
    shots.flatMap((s, i): Primitive[] => {
      const u = Math.max(0, Math.min(1, (t - i * 0.9) / 1.8));
      const points = s.slice(0, Math.ceil(u * s.length));
      return points.length > 1 ? [path(points, 2), dot(points[points.length - 1]!, 0.08)] : [];
    }),
  ),
  seconds: 5,
});

// ── 1801: hai khe Young ──
const slits = [0.55, -0.55], LAMBDA = 0.5;
chapter({
  year: 1801,
  title: "Thomas Young",
  caption: "Ánh sáng qua hai khe hẹp tạo vân sáng, vân tối.\nÁnh sáng có tính chất sóng.",
  draw: [shape(() => [
    path([[-2.5, 0, 2.4], [-2.5, 0, 0.65]], 5), path([[-2.5, 0, 0.45], [-2.5, 0, -0.45]], 5),
    path([[-2.5, 0, -0.65], [-2.5, 0, -2.4]], 5), path([[3.2, 0, -2.4], [3.2, 0, 2.4]], 2),
  ])],
  move: shape((t) => {
    const out: Primitive[] = [];
    for (const z of slits) {
      for (let k = 0; k < 11; k++) {
        const r = ((k + ((t * 1.6) % 1)) * LAMBDA);
        // Cắt cung để sóng không lấn vào tiêu đề và lời giải thích.
        const half = Math.min(0.8, Math.asin(Math.min(1, (2.4 - Math.abs(z)) / r)));
        out.push(path(ring(-2.5, z, r, r, -half, half), 1.4, { opacity: 0.55 * Math.max(0, 1 - r / 5.6) }));
      }
    }
    // Cường độ trên màn tỉ lệ cos²(π·Δd/λ).
    for (let z = -2.3; z <= 2.3; z += 0.05) {
      const delta = Math.hypot(5.7, z - slits[0]!) - Math.hypot(5.7, z - slits[1]!);
      const I = Math.cos((Math.PI * delta) / LAMBDA) ** 2;
      out.push(path([[3.45, 0, z], [3.45 + 1.1 * I, 0, z]], 3, { opacity: Math.min(1, t / 2) * (0.1 + 0.9 * I) }));
    }
    return out;
  }),
});

// ── 1865: sóng điện từ ──
chapter({
  year: 1865,
  title: "Faraday và Maxwell",
  caption: "Điện trường và từ trường sinh ra lẫn nhau, lan đi\nthành sóng điện từ. Ánh sáng cũng là một sóng như thế.",
  camera: { azimuth: -62, elevation: 20, scale: 105 },
  draw: [shape(() => [path([[-4.5, 0, 0], [4.7, 0, 0]], 1.5, { arrow: true }), text([-4.2, 0, 1.9], "E"), text([-4.2, -1.9, 0], "B")])],
  move: shape((t) => {
    const wave = (x: number) => 1.4 * Math.sin(2.1 * x - 3.5 * t);
    const xs = steps(160).map((u) => -4.2 + 8.4 * u);
    return [
      path(xs.map((x): Vec3 => [x, 0, wave(x)]), 3),
      path(xs.map((x): Vec3 => [x, wave(x), 0]), 3, { opacity: 0.6 }),
      ...xs.filter((_, i) => i % 5 === 0).flatMap((x) => [
        path([[x, 0, 0], [x, 0, wave(x)]], 1, { opacity: 0.55 }),
        path([[x, 0, 0], [x, wave(x), 0]], 1, { opacity: 0.3 }),
      ]),
    ];
  }),
  extra: [orbit(18, 4.5)],
});

// ── 1905: E = mc² ──
chapter({
  year: 1905,
  title: "Einstein: thuyết tương đối hẹp",
  caption: "Tốc độ ánh sáng như nhau với mọi người quan sát.\nKhối lượng và năng lượng là hai mặt của một thứ.",
  draw: [shape(() => [text([0, 0, 0], "E = mc²", 110)])],
  move: shape((t) => [0, 1, 2].map((k) => {
    const u = (t / 2.4 + k / 3) % 1;
    return path(ring(0, 0, 2.6 + 3 * u, 1.2 + 1.8 * u), 1.5, { opacity: 0.6 * (1 - u) });
  })),
});

// ── 1913: Bohr ──
chapter({
  year: 1913,
  title: "Niels Bohr",
  caption: "Electron chỉ ở trên những mức năng lượng xác định.\nKhi nhảy xuống mức thấp, nó phát ra một photon.",
  draw: [shape(() => [dot([0, 0, 0], 0.22), ...[0.65, 1.45, 2.4].map((r) => path(ring(0, 0, r), 1.5, { opacity: 0.6 }))])],
  move: shape((t) => {
    const jumped = t > 2.2;
    const r = jumped ? 1.45 : 2.4;
    const a = jumped ? 2.4 * 1.8 + (t - 2.2) * 3.4 : t * 1.8 + 0.2;
    const out = [dot([r * Math.cos(a), 0, r * Math.sin(a)], 0.12)];
    if (jumped) {
      const start = Math.min(4, 2 + (t - 2.2) * 1.2);
      out.push(path(steps(60).map((u): Vec3 => [start + 1.6 * u, 0, 0.18 * Math.sin(u * TAU * 5)]), 2.5, { arrow: true }));
    }
    return out;
  }),
});

// ── 1915: không-thời gian cong ──
const well = (x: number, y: number): Vec3 => [x, y, -1.9 / Math.sqrt(x * x + y * y + 0.7) + 0.5];
const grid = steps(16).map((u) => -4 + 8 * u);
chapter({
  year: 1915,
  title: "Einstein: thuyết tương đối rộng",
  caption: "Khối lượng làm cong không-thời gian.\nĐộ cong ấy chính là thứ ta gọi là hấp dẫn.",
  camera: { azimuth: -70, elevation: 30, scale: 95, target: [0, 0, -0.5] },
  draw: [shape(() => grid.flatMap((a) => [
    path(steps(48).map((u) => well(a, -4 + 8 * u)), 1, { opacity: 0.55 }),
    path(steps(48).map((u) => well(-4 + 8 * u, a)), 1, { opacity: 0.55 }),
  ]))],
  move: shape((t) => [dot([0, 0, -1.3], 0.5), dot(well(2 * Math.cos(1.7 * t), 2 * Math.sin(1.7 * t)), 0.14)]),
  extra: [orbit(30, 4.5)],
});

// ── 1926: đám mây xác suất ──
let seed = 7;
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
/** Lấy mẫu |ψ₁ₛ|²: r theo phân bố Gamma(3), hướng đều trên mặt cầu. */
const cloud: Vec3[] = Array.from({ length: 900 }, () => {
  const r = Math.min(2, -0.36 * Math.log(random() * random() * random()));
  const c = 2 * random() - 1, p = TAU * random(), s = Math.sqrt(1 - c * c);
  return [r * s * Math.cos(p), r * s * Math.sin(p), r * c];
});
chapter({
  year: 1926,
  title: "Cơ học lượng tử",
  caption: "Không còn quỹ đạo chắc chắn, chỉ còn xác suất.\nSchrödinger viết phương trình cho hàm sóng ψ.",
  camera: { elevation: 15 },
  draw: [shape(() => [text([0, 0, -2.4], "iħ ∂ψ/∂t = Ĥψ", 30)])],
  move: shape((t) => cloud.slice(0, Math.floor(cloud.length * Math.min(1, t / 3.5))).map((p) => dot(p, 0.022, 0.75))),
  extra: [orbit(50, 4.5)],
});

// ── 2012: hạt Higgs ──
const tracks = Array.from({ length: 34 }, () => {
  const angle = TAU * random(), bend = (random() - 0.5) * 1.3, length = 1.2 + 2.6 * random();
  return steps(30).map((u): Vec3 => [length * u * Math.cos(angle + bend * u), 0, 0.8 * length * u * Math.sin(angle + bend * u)]);
});
chapter({
  year: 2012,
  title: "Hạt Higgs",
  caption: "Máy gia tốc LHC (CERN) tìm thấy hạt Higgs,\nmảnh ghép còn thiếu của Mô hình Chuẩn.",
  draw: [shape(() => [path(ring(0, 0, 3.3, 2.7), 1.5, { opacity: 0.35 }), path(ring(0, 0, 2.2, 1.8), 1, { opacity: 0.25 })])],
  move: shape((t) => {
    if (t < 1.2) {
      const x = 4.8 * (1 - t / 1.2);
      return [dot([-x, 0, 0], 0.14), dot([x, 0, 0], 0.14)];
    }
    const u = Math.min(1, (t - 1.2) / 1.4);
    return [
      dot([0, 0, 0], 0.15 + 0.6 * Math.max(0, 1 - (t - 1.2) * 2)),
      ...tracks.map((p) => path(p.slice(0, 1 + Math.ceil(30 * u)), 1.6, { opacity: 0.8 })),
    ];
  }),
});

// ── 2015: sóng hấp dẫn ──
/** Pha và biên độ "chirp": tần số tăng dần đến lúc hai hố đen sáp nhập. */
const MERGE = 3.8;
const phase = (t: number) => 22 * (1 - Math.pow(Math.max(0, 1 - t / MERGE), 0.625));
const strain = (t: number) =>
  t < MERGE ? Math.pow(Math.max(0.04, 1 - t / MERGE), -0.25) * 0.28 * Math.cos(2 * phase(t))
            : 0.63 * Math.exp(-(t - MERGE) * 4) * Math.cos(2 * phase(MERGE) + (t - MERGE) * 30);
chapter({
  year: 2015,
  title: "Sóng hấp dẫn",
  caption: "LIGO ghi nhận hai hố đen sáp nhập.\nKhông-thời gian rung động, đúng như Einstein tiên đoán.",
  move: shape((t) => {
    const sep = 1.5 * Math.pow(Math.max(0, 1 - t / MERGE), 0.25);
    const hole = (side: number): Primitive => ({
      kind: "ball", center: [side * sep * Math.cos(phase(t)), 0, 0.9 + side * sep * 0.45 * Math.sin(phase(t))], radius: 0.34, color: W,
    });
    return [
      ...[0, 1, 2, 3].map((k) => {
        const u = (t * 0.7 + k / 4) % 1;
        return path(ring(0, 0.9, 1.7 + 3.4 * u, 0.7 + 1.1 * u), 1.2, { opacity: 0.5 * (1 - u) });
      }),
      ...(sep > 0.05 ? [hole(1), hole(-1)] : [{ kind: "ball", center: [0, 0, 0.9], radius: 0.55, color: W } as Primitive]),
      path(steps(500).map((u): Vec3 => [-5 + 10 * u * Math.min(1, t / 5), 0, -1.7 + strain(5 * u * Math.min(1, t / 5))]), 2),
    ];
  }),
  seconds: 5,
});

// ── Kết ──
marks.push({ time: scene.duration, year: 2026 });
const end1 = label([0, 0, 0.8], "Vật chất tối là gì?", W, 34);
const end2 = label([0, 0, 0], "Hấp dẫn và lượng tử hợp nhất ra sao?", W, 34);
const end3 = label([0, 0, -1.3], "Câu chuyện vẫn đang được viết tiếp_", W, 26);
scene.play(setCamera(FRONT));
scene.play(typeIn(end1, 1.1));
scene.play(typeIn(end2, 1.8));
scene.wait(0.6);
scene.play(typeIn(end3, 1.8));
scene.wait(2.5);
scene.clear(1, defocus(1));

const [, , mode, out] = process.argv;
if (mode === "--frames") {
  // Xem nhanh vài khung hình để kiểm tra bố cục.
  const times = marks.slice(1).map((m, i, all) => (all[i + 1]?.time ?? scene.duration) - 1.2);
  for (const [i, t] of times.entries()) await scene.snapshot(t, `${out}/f${String(i).padStart(2, "0")}.png`);
} else {
  console.log(`Rendering ${scene.duration.toFixed(1)} giây video...`);
  await scene.render(output("history-physics"));
}

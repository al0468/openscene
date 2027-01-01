<p align="center">
  <img src="assets/logo/logo.svg" alt="Openscene" width="480">
</p>

<p align="center"><a href="README.md">English</a> · <b>Tiếng Việt</b></p>

# Openscene

Openscene là thư viện TypeScript biến một đoạn script thành video. Bạn mô tả cái gì xuất hiện, lúc nào và chuyển động ra sao;
Openscene vẽ bằng [three.js](https://threejs.org) trong Chrome chạy ẩn rồi xuất MP4 bằng `ffmpeg`.
Thư viện dành cho video giải thích: toán, vật lý, hóa học, sinh học, thiên văn, lịch sử và kể chuyện.

## Điểm nổi bật

- **Dựng bằng code, không kéo thả.** Đổi một con số thì mọi thứ phụ thuộc vào nó đổi theo.
- **Camera 3D thật.** Hình phẳng và cảnh phối cảnh dùng chung một cách viết.
- **Khung hình chỉ phụ thuộc thời gian.** Xem trước giây bất kỳ mà không phải render phần còn lại.
- **Có sẵn các mảng nội dung.** Đồ thị, khối có nét khuất, LaTeX, mô hình vật lý, phân tử, ADN, nhân vật, bản đồ và người que đánh nhau 3D.
- **Âm thanh tự tạo.** Tiếng gõ phím, trống, nước… được tổng hợp bằng code; bạn cũng có thể trộn nhạc riêng.
- **Mặc định đen trắng**, có theme `color` khi cần màu.

## Yêu cầu

- Node.js 20 trở lên
- `ffmpeg` và `ffprobe` có trong PATH
- Google Chrome hoặc Chromium (nếu thư viện không tự tìm thấy, đặt `OPENSCENE_CHROME` hoặc `CHROME_PATH`)

Máy không có GPU sẽ render bằng WebGL phần mềm, khoảng 0,3 giây cho mỗi khung hình 1080p.

## Cài đặt

```bash
git clone https://github.com/al0468/openscene.git
cd openscene
npm install
npm test           # kiểm tra thư viện
npm run examples   # render các video mẫu vào out/
```

## Video đầu tiên

Lưu đoạn sau thành `examples/my-video.ts`:

```ts
import { Scene, cube, create, orbit } from "../src/index.js";

const scene = new Scene({ camera: { scale: 140 } });
const solid = cube(2);

scene.title("Hình lập phương");
scene.play(create(solid, 2));   // vẽ dần các cạnh
scene.play(orbit(120, 4));      // xoay camera; cạnh khuất thành nét đứt
scene.caption(`V = a³ = ${solid.volume}`);
scene.wait(2);

await scene.render("out/cube.mp4");
```

```bash
npm run build && node dist/examples/my-video.js
```

## Khi làm video

| Bạn muốn | Dùng |
| --- | --- |
| Xem một thời điểm | `scene.snapshot(3, "out/frame.png")` |
| Xem nhiều thời điểm cùng lúc | `scene.contactSheet([0, 5, 10], "out/sheet.png")` |
| Xem thử không cần render (không có tiếng) | `scene.exportPreview("out/preview.html")` |
| Render video | `scene.render("out/video.mp4")` |
| Render video dài theo chương | `renderChapters([intro, main], "out/video.mp4")` |
| 1080p, hoặc 9:16 cho Shorts | `new Scene({ ...FULL_HD })`, `VERTICAL_FULL_HD` |
| Logo cuối intro và đoạn kết 5 giây | `cornerLogo(scene)`, `brandOutro()` |

## Hai cách import

- `openscene`: đầy đủ, gồm cả render (Node.js).
- `openscene/core`: timeline, camera, animation, hình cơ bản và `frameAt()`, không cần Node hay Chrome nên chạy được cả trong trình duyệt.

## Tài liệu

- [Tài liệu tham chiếu](docs/REFERENCE.md) (tiếng Anh): mọi tùy chọn, hàm và mảng nội dung.
- [`examples/`](examples): các script mẫu hoàn chỉnh.

## Giới hạn

- Chưa tự tạo giọng đọc và phụ đề.
- Caption và tiêu đề không tự xuống dòng; dùng `\n`.
- Render chậm khi máy không có GPU.

## Giấy phép

[MIT](LICENSE) © 2026 al0468. Font JetBrains Mono đi kèm có [giấy phép riêng](fonts/LICENSE-JetBrainsMono.txt).

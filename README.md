<p align="center">
  <img src="assets/logo/logo.svg" alt="Openscene" width="480">
</p>

<p align="center"><b>English</b> · <a href="README.vi.md">Tiếng Việt</a></p>

# Openscene

Openscene is a TypeScript library that turns a script into a video. You describe what appears, when, and how it moves;
Openscene draws it with [three.js](https://threejs.org) in a headless Chrome and encodes an MP4 with `ffmpeg`.
It is made for explainers: math, physics, chemistry, biology, astronomy, history and stories.

## Highlights

- **Code, not a timeline editor.** Change a number and everything that depends on it updates.
- **A real 3D camera.** Flat diagrams and perspective scenes use the same code.
- **Frames depend only on time.** Preview any second without rendering the rest.
- **Built-in subjects.** Graphs, solids with hidden edges, LaTeX, physics models, molecules, DNA, characters, maps and 3D stick fights.
- **Generated sound.** Typing, drums, water and more are synthesized in code; you can also mix your own music.
- **Black and white by default**, with a `color` theme when you need it.

## Requirements

- Node.js 20 or newer
- `ffmpeg` and `ffprobe` on your PATH
- Google Chrome or Chromium (set `OPENSCENE_CHROME` or `CHROME_PATH` if it is not found)

Without a GPU, Chrome renders with software WebGL, at roughly 0.3 s per 1080p frame.

## Getting started

```bash
git clone https://github.com/al0468/openscene.git
cd openscene
npm install
npm test           # checks the library
npm run examples   # renders the sample videos into out/
```

## Your first video

Save this as `examples/my-video.ts`:

```ts
import { Scene, cube, create, orbit } from "../src/index.js";

const scene = new Scene({ camera: { scale: 140 } });
const solid = cube(2);

scene.title("The cube");
scene.play(create(solid, 2));   // draw the edges
scene.play(orbit(120, 4));      // turn the camera; hidden edges become dashed
scene.caption(`V = a³ = ${solid.volume}`);
scene.wait(2);

await scene.render("out/cube.mp4");
```

```bash
npm run build && node dist/examples/my-video.js
```

## Working on a video

| To do this | Use |
| --- | --- |
| Check one moment | `scene.snapshot(3, "out/frame.png")` |
| Check many moments at once | `scene.contactSheet([0, 5, 10], "out/sheet.png")` |
| Watch it without rendering (no sound) | `scene.exportPreview("out/preview.html")` |
| Render the video | `scene.render("out/video.mp4")` |
| Render a long video in chapters | `renderChapters([intro, main], "out/video.mp4")` |
| 1080p, or 9:16 for Shorts | `new Scene({ ...FULL_HD })`, `VERTICAL_FULL_HD` |
| Intro logo and 5 s ending | `cornerLogo(scene)`, `brandOutro()` |

## Packages

- `openscene`: everything, including rendering (Node.js).
- `openscene/core`: timeline, camera, animation, shapes and `frameAt()`, with no Node or Chrome, so it also runs in a browser.

## Documentation

- [Reference](docs/REFERENCE.md): every option, function and subject.
- [`examples/`](examples): small complete scripts.

## Limitations

- No automatic voice narration or subtitles.
- Captions and titles do not wrap; use `\n`.
- Rendering is slow without a GPU.

## License

[MIT](LICENSE) © 2026 al0468. The bundled JetBrains Mono font has [its own license](fonts/LICENSE-JetBrainsMono.txt).

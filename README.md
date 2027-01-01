<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo/logo-dark.png">
    <img src="assets/logo/logo.png" alt="Openscene: everything in line art" width="480">
  </picture>
</p>

# Openscene

A TypeScript library for Node.js that renders visual explainer videos for math, physics, chemistry, biology and more.
You describe a scene in code (what appears, when, and how it moves) and Openscene renders it as an MP4 video with a black background, white line art, typed text and generated sound.

Version 1.0 draws everything with [three.js](https://threejs.org) (real WebGL, run in a headless Chrome) and encodes the frames with `ffmpeg`. Because the camera is a real 3D camera, a flat explainer and a perspective scene use the same code.

## Contents

- [Why Openscene](#why-openscene)
- [Requirements](#requirements)
- [Getting started](#getting-started)
- [Your first video](#your-first-video)
- [Using the core alone](#using-the-core-alone)
- [Core concepts](#core-concepts)
  - [Coordinates](#coordinates)
  - [The timeline](#the-timeline)
  - [How a frame is made](#how-a-frame-is-made)
- [Reference](#reference)
  - [Scene options](#scene-options)
  - [Scene methods](#scene-methods)
  - [Titles and captions](#titles-and-captions)
  - [Camera](#camera)
  - [Placing things by screen pixels](#placing-things-by-screen-pixels)
  - [Animations](#animations)
  - [Basic shapes](#basic-shapes)
  - [Objects, state and primitives](#objects-state-and-primitives)
  - [Visual style](#visual-style)
- [Subjects](#subjects)
  - [Math: solids and graphs](#math-solids-and-graphs)
  - [Math: animated equations](#math-animated-equations)
  - [Physics: motion models](#physics-motion-models)
  - [Astronomy: spacetime and black holes](#astronomy-spacetime-and-black-holes)
  - [Characters](#characters)
  - [3D stick fights](#3d-stick-fights)
  - [Chemistry](#chemistry)
  - [Biology](#biology)
- [Audio](#audio)
  - [Music files](#music-files)
  - [Sound effects](#sound-effects)
- [Output](#output)
  - [Single frames](#single-frames)
  - [Long videos and chapters](#long-videos-and-chapters)
  - [Ending with a logo](#ending-with-a-logo)
- [Examples](#examples)
- [Tips](#tips)
- [Troubleshooting](#troubleshooting)
- [Tests](#tests)
- [Limitations](#limitations)
- [Roadmap](#roadmap)
- [License](#license)

## Why Openscene

- **Code, not a timeline editor.** Change a number and every dependent thing updates. Repeat a layout by writing a function.
- **Made for explanations.** Graphs, 3D solids with hidden edges, molecules, DNA, human figures, physics models and equations that morph from one step to the next are built in.
- **Frames only depend on time.** Any second of the video can be previewed on its own without rendering the rest.
- **Sound is generated.** Typing, pencil, water, drums and more are synthesized in code, so there are no files to license.

## Requirements

- Node.js 20 or newer
- `ffmpeg` (and `ffprobe`) available on your PATH
  - Ubuntu: `sudo apt install ffmpeg`
  - macOS: `brew install ffmpeg`
  - Windows: install ffmpeg and add it to PATH
- Google Chrome or Chromium. It is found in the usual places; otherwise set `OPENSCENE_CHROME` (or `CHROME_PATH`) to its path.
  - Without a GPU it renders with software WebGL (SwiftShader), which works but takes about 0.3 s per 1080p frame.

## Getting started

```bash
npm install
npm test           # optional: checks the library itself
npm run examples   # renders the sample videos into out/
```

Run any single file after building:

```bash
npm run build
node dist/examples/basics.js
```

Set `PIXEL_RATIO=0.5` to render the examples at half size for a quick look (1 = 1080p).

## Your first video

1. Copy an example, for instance `examples/basics.ts` (it prints a timeline as it runs), to `examples/my-video.ts`.
2. Edit it, then build and run:

```bash
npm run build && node dist/examples/my-video.js
```

A complete script is short:

```ts
import { Scene, cube, create, orbit } from "../src/index.js";   // from "openscene" once installed as a package

const scene = new Scene({ camera: { scale: 140 } });
const solid = cube(2);

scene.title("The cube");
scene.play(create(solid, 2));   // draw the edges progressively
scene.play(orbit(120, 4));      // rotate the camera; hidden edges become dashed
scene.caption(`V = a³ = ${solid.volume}`);
scene.wait(2);

await scene.render("out/cube.mp4");
```

While you are laying things out, save single frames instead of rendering the whole video (see [Single frames](#single-frames)).

## Using the core alone

`openscene/core` holds what is needed to build a scene and compute any frame of it (`frameAt`), with no Node, files or
Chrome, so it also runs in a browser: timeline, camera, animation, basic 2D shapes and 3D solids (`cube`, `sphere`…), shots, captions and the sound synthesizer.

```ts
import { Scene, axes, create } from "openscene/core";

const scene = new Scene();
scene.play(create(axes(3), 1));
const frame = scene.frameAt(0.5);   // plain data
```

Its `Scene` has no `render()`, `snapshot()`, `contactSheet()` or `soundtrack()`; the `Scene` from `"openscene"` adds them.
Subjects (math, history, biology…) are imported from `"openscene"`. A subject may use the core, never the renderer.

## Core concepts

### Coordinates

Coordinates follow the textbook convention: `x` and `y` lie on the ground and **`z` points up**. A point is `[x, y, z]`.

The camera is orthographic by default (parallel projection, like figures in a textbook). Set `fov` to get a perspective camera (nearer things look bigger). The default camera looks at the scene from a corner.
For flat 2D drawings (graphs, equations, pendulums), look straight at the x–z plane:

```ts
new Scene({ camera: { azimuth: -90, elevation: 0, scale: 100 } });   // x to the right, z up
```

Lengths are in your own units. `camera.scale` says how many pixels one unit takes, so with `scale: 100` a 2-unit cube is 200 px wide.

### The timeline

A scene keeps a clock (`scene.duration`). Each command either runs something at the current time or moves the clock:

| Command | Runs at the current time | Moves the clock |
| --- | --- | --- |
| `scene.play(a, b)` | yes, in parallel | by the longest animation |
| `scene.start(a)` | yes, in the background | no |
| `scene.wait(s)` | no | by `s` seconds |
| `scene.title(t)` / `scene.caption(t)` | yes | no |

```ts
scene.play(fadeIn(a, 1));                    // clock: 1
scene.play(fadeIn(b, 1), fadeIn(c, 2));      // b and c together, clock: 3
scene.start(moveBy(a, [0, 0, 1.5], 3));      // a moves during seconds 3 to 6
scene.wait(1);                               // clock: 4, a is still moving
scene.play(moveBy(c, [0, 0, 1], 1));         // c moves during seconds 4 to 5, while a moves
```

`title()` and `caption()` do not advance time, so follow them with `play()` or `wait()`.
An object stays on screen until you fade it out or call `scene.clear()`.

### How a frame is made

Nothing is drawn while your script runs: each command only records what should happen and when. When you render, for every frame at time `t` Openscene:

1. resets every object to its starting state,
2. replays all recorded animations that have started by `t`, each with its progress from 0 to 1,
3. compiles the objects into a small description of the frame (camera, lines, meshes, text),
4. sends it to a headless Chrome page that draws it with three.js (fat lines, depth-tested solids, bloom glow, text layers) and returns a PNG, which is streamed to `ffmpeg`.

Because step 1 starts from scratch, a frame depends only on its time. This is why previews of any second are cheap and why animations can be written in any order.

## Reference

### Scene options

Everything is optional: `new Scene({ ... })`.

| Option | Default | Meaning |
| --- | --- | --- |
| `width` | `1280` | Layout width in pixels. |
| `height` | `720` | Layout height in pixels. |
| `fps` | `30` | Frames per second. Rendering time grows in proportion. |
| `theme` | `"mono"` | `"mono"`: black background, white lines, colors turned white unless `keepColor`. `"color"`: keeps the original colors. |
| `background` | `#000000` (mono), `#0f172a` (color) | Background color. |
| `captionSize`, `titleSize` | `23`, `32` | Font size of captions and titles in design pixels. Raise them for tall 1080×1920 videos. |
| `samples` | `4` | Anti-aliasing samples. `2` or `0` render much faster on a machine without a GPU. |
| `glow` | `0` | Soft glow around bright lines. Off by default because it makes rendering slower; try `0.4` to `1`. |
| `pixelRatio` | `1` | Output size multiplier. `1.5` renders a 1280×720 layout as 1920×1080 without changing the layout. |
| `typingSpeed` | `30` | Characters typed per second in titles and captions. |
| `typingSound` | off | Keyboard clicks while text is typed. `true` is full volume; a number sets the volume, such as `0.5`. |
| `captionMargin` | `32` | Distance in pixels from the last caption line to the bottom edge. |
| `camera` | see [Camera](#camera) | Initial camera. You can pass only some fields. |

### Scene methods

| Method | What it does |
| --- | --- |
| `add(...objects)` | Shows objects at the current time. Animations that introduce an object (`fadeIn`, `create`, `typeIn`) add it for you. |
| `play(...animations)` | Runs animations in parallel and advances the clock by the longest one. |
| `start(animation)` | Runs one animation in the background without advancing the clock. |
| `wait(seconds = 1)` | Advances the clock. A negative or non-numeric value throws. |
| `title(text, color?)` | Types a title at the top. Replaces the previous title. |
| `caption(text, color?)` | Types a caption at the bottom. Replaces the previous caption. |
| `typingTime(text)` | Seconds needed to type `text` at the scene's typing speed. |
| `post((t) => settings)` | Full-frame finishing as a function of time: `flash`, `impact` (two-tone frame), `radial` (zoom blur), `aberration`, `vignette`, `saturation`, `contrast`. |
| `motionBlur((t) => samples, { shutter })` | Real motion blur: up to 16 moments inside the open shutter are averaged. Rendering time grows with the sample count. |
| `draw(object, seconds = 1, { sound?, volume? })` | Draws an object stroke by stroke with a quiet pencil sound (volume `0.4`). |
| `clear(seconds = 0.6, ...also)` | Fades out everything on screen, including the title and caption. Extra animations in `also` run at the same time. |
| `overlay(draw)` | Adds an SVG layer in screen coordinates that is never blurred, such as a progress bar. `draw(time)` returns SVG text. |
| `audio(path, options)` | Adds a music file. See [Music files](#music-files). |
| `sfx(name, options)` | Plays a built-in sound. See [Sound effects](#sound-effects). |
| `soundtrack(file)` | Saves only the sound effects as a WAV file. |
| `snapshot(seconds, file)` | Saves one frame as `.png`. |
| `render(file)` | Renders the full MP4. |
| `renderSilent(file, from, to)` | Renders only the picture of a time range (seconds). Render a long video in parts, then join them with `concatVideos`, so an interruption costs one part. |
| `frameAt(seconds)` | Returns the plain-data description of one frame (camera, nodes, texts, captions, overlay). No browser is needed, so it is handy for tests. |
| `duration` | Current length of the scene in seconds (read only). |

### Titles and captions

Titles and captions appear as if they were being typed, with a blinking cursor (the title's cursor disappears once it is typed; the caption's keeps blinking). Their layout is fixed on purpose, to keep videos consistent:

| | Title | Caption |
| --- | --- | --- |
| Position | Top, first line 58 px from the top edge | Bottom, last line `captionMargin` px from the bottom edge |
| Size | 32 px | 23 px |
| Default color | `#f8fafc` | `#fde68a` (turned white in the mono theme) |
| Alignment | Centered horizontally | Centered horizontally |

- A new `title()` replaces the previous title, and a new `caption()` replaces the previous caption. They are independent of each other.
- Text does not wrap by itself. Put `\n` where you want a new line. Around 90 characters fit on one caption line.
- Keep captions short: let the picture carry the explanation.

### Camera

The camera state has these fields (all optional in `new Scene({ camera: { ... } })`):

| Field | Default | Meaning |
| --- | --- | --- |
| `azimuth` | `25` | Rotation around the vertical axis in degrees. `-90` looks straight at the x–z plane. |
| `elevation` | `20` | Viewing angle from above in degrees. `0` looks from the side. |
| `scale` | `100` | Pixels per world unit. |
| `target` | `[0, 0, 0]` | The point shown at the center of the frame. |
| `fov` | `0` | Lens angle in degrees. `0` = orthographic; `35`–`60` = natural perspective; above `80` = wide angle. `scale` keeps meaning pixels per unit at the target, so changing `fov` alone gives a dolly zoom. Points behind the camera are not drawn. |
| `roll` | `0` | Tilts the frame around the viewing direction, in degrees. |
| `blur` | `0` | Blur in pixels, normally changed with `defocus()` and `focus()`. |

Change it during the video with `orbit`, `zoom`, `lens`, `roll`, `defocus`, `focus` or `setCamera` (see [Animations](#animations)).

### Placing things by screen pixels

`view({ scale, origin })` helps when you think in screen pixels instead of world units. It creates a flat 2D view (x to the right, z up).

| Option | Default | Meaning |
| --- | --- | --- |
| `scale` | `90` | Pixels per world unit. |
| `origin` | `[0, 0]` | Where the world origin appears on screen, in pixels from the center of the screen (right, down). |

| Member | What it gives you |
| --- | --- |
| `v.apply()` | An animation that cuts the camera to this view. |
| `v.at(px, py)` | The world position of a screen pixel, measured from the center of the screen. |
| `v.pixel(x, z)` | The screen pixel of a world point. |

```ts
const v = view({ scale: 90, origin: [-300, 150] });   // the graph's origin sits left of and below the center
scene.play(v.apply());
const eq = equation([...], { at: v.at(270, -70) });   // text on the right side of the screen
```

### Animations

Every animation is `{ duration, apply(p) }` where `p` goes from 0 to 1. Most use a smooth ease (slow start and end) unless noted.

| Function | Default duration | What it does |
| --- | --- | --- |
| `create(object, seconds)` | 1.5 | Draws the strokes progressively and shows the object. |
| `typeIn(object, seconds)` | 1 | Types the labels of an object one character at a time, at a constant rate. |
| `fadeIn(object, seconds)` | 0.8 | Opacity from 0 to 1 and shows the object. |
| `fadeOut(object, seconds)` | 0.8 | Opacity to 0. |
| `moveBy(object, [dx, dy, dz], seconds)` | 1 | Moves the object by an offset. |
| `rotate(object, degrees, seconds)` | 2 | Rotates the object around the vertical axis through its pivot. |
| `orbit(degrees, seconds, elevationDelta = 0)` | 4 | Rotates the camera around the scene. |
| `zoom(factor, seconds)` | 1 | Multiplies the camera scale by `factor`. |
| `animateParam(object, from, to, seconds)` | required | Moves `object.state.param` from `from` to `to` at a constant rate. Used for time-driven objects (pendulum, spring, flight). |
| `defocus(seconds, amount = 16)` | 0.6 | Blurs the whole drawing. |
| `focus(seconds, amount = 16)` | 0.8 | Brings a blurred drawing back into focus. |
| `setCamera({ ... })` | instant | Cuts the camera to new values (a scene cut). |
| `stepThrough(equation, hold, move)` | see [equations](#math-animated-equations) | Walks an equation through all its lines. |

You can write your own animation with the same shape:

```ts
// blink: opacity swings three times during the animation
const blink = (o: SceneObject, duration = 1.5): Animation => ({
  duration,
  apply: (p) => void (o.state.opacity *= 0.5 + 0.5 * Math.cos(p * 3 * 2 * Math.PI)),
});
scene.play(blink(a));
```

### Basic shapes

All of them take world coordinates and return an object you can pass to `add`, `create`, `fadeIn`, `draw` and so on.

| Function | What it makes | Notes |
| --- | --- | --- |
| `point(at, name, color?)` | A dot with a name beside it. | Color default `#fbbf24`. |
| `segment(a, b, { color, width, dashed })` | A line segment. | All style fields optional. |
| `arrow(from, to, label?, color?)` | An arrow with an optional label at the tip. | Color default `#f97316`. |
| `curve(fn, from, to, color?, steps = 120)` | A path through `fn(t)` for `t` from `from` to `to`. | `fn` returns `[x, y, z]`. |
| `polygon(points, color?, opacity = 0.35)` | A filled polygon with an outline. | |
| `label(at, text, color?, size = 24)` | Text anchored at a point. | Use `typeIn` to type it. |
| `dimension(a, b, text, offset?, color?)` | A dimension line between two points, pushed out by `offset`, with a text label. | |
| `axes(length = 3, color?)` | Oxyz axes with arrowheads and names. | |

### Objects, state and primitives

Every object has a **state** that animations change and the renderer reads:

| State field | Initial | Meaning |
| --- | --- | --- |
| `opacity` | `1` | 0 is invisible, 1 is fully visible. |
| `progress` | `1` | Fraction of the strokes drawn (0 to 1). |
| `offset` | `[0, 0, 0]` | Translation. |
| `angle` | `0` | Rotation around the vertical axis through `pivot` (degrees). |
| `param` | `0` | A free value for objects whose shape depends on it. |

To make your own object quickly, use `Dynamic`. Its function receives `state.param` and returns a list of primitives:

```ts
const wave = new Dynamic((t) => [
  { kind: "path", points: Array.from({ length: 100 }, (_, i): Vec3 => [i / 10, 0, Math.sin(i / 10 + t)]), color: "#ffffff", width: 3 },
]);
scene.play(fadeIn(wave, 0.5));
scene.play(animateParam(wave, 0, 6, 6));   // t runs from 0 to 6 seconds
```

For anything more specific, extend `SceneObject` and implement `primitives(camera)`.

A **primitive** is the smallest thing the renderer draws:

| `kind` | Fields |
| --- | --- |
| `path` | `points`, `color`, `width?`, `dashed?`, `autoHide?` (default true: dashed when hidden by a solid), `arrow?`, `opacity?`, `keepColor?` |
| `face` | `points`, `color`, `opacity`, `occlude?` (hides what is behind it), `keepColor?` |
| `ball` | `center`, `radius`, `color`, `solid?` (filled even in mono), `opacity?` |
| `mesh` | `geometry` (`sphere`, `globe`, `box`, `cylinder`, `torus`), `material?` (see [Textures](#textures-sky-and-lights)), `at`, `rotation?`, `scale?`, `color`, `opacity?`, `shading?` (`lit` or `flat`), `edges?` (draws textbook line art: visible edges solid, hidden dashed), `keepColor?` |
| `label` | `at`, `text`, `color`, `size?`, `dx?` and `dy?` (pixel offset), `opacity?`, `keepColor?`, `fixed?` |

Attach a sound to an object with `withSound(object, name, options)`: it plays while the object is on screen.

### Visual style

By default, scenes use a black background and white line art. Tell objects apart with labels, opacity and dashed lines. To keep a real color (a flag, a highlight) in the mono theme, set `keepColor: true`:

```ts
const redSquare = new Dynamic(() => [
  { kind: "face", points: [[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1]], color: "#da251d", opacity: 1, keepColor: true },
]);
```

`new Scene({ theme: "color" })` keeps all colors. `focus()` and `defocus()` blur the drawing for transitions.
Text uses a monospace font (`DejaVu Sans Mono`, then `Menlo`, `Consolas`, `monospace`), so special characters such as `′ ⁿ ⁻ ² √ → ·` need a font that has them.

### Textures, sky and lights

A `mesh` primitive takes an optional `material`, and a scene takes an `environment`. Without them, pictures look as before.

```ts
scene.environment((t) => ({
  sky: { top: "#050818", bottom: "#182452", stars: 0.7 },
  ambient: { color: "#8fa4e0", intensity: 0.9 },
  lights: [{ color: "#fff2dd", intensity: 2, from: [-0.6, -0.5, 0.8] }],
  shadow: { center: [0, 0, 0], radius: 8 },        // shadows from the first light
  focus: { distance: 20, aperture: 0.002 },        // depth of field
}));
```

`material`: `texture` (`paper`, `layers`, `wood`, `earth`, `moon`, `windows`; drawn in code), `repeat`, `roughness`, `emissive`, `halo` (atmosphere rim for a sphere) and `shadow`. Use `theme: "color"` to keep the colors.

#### Your own pictures and globes

`textureImage()` turns a picture into something `material.image` can wrap onto a mesh. It takes a PNG, JPEG or WebP file, a base64 data URI, or raw pixels (`{ width, height, data }`, RGB or RGBA bytes, first row at the top).

The `globe` geometry is a smooth sphere with its poles on the z axis, made for equirectangular maps: longitude -180..180 from left to right, latitude 90..-90 from top to bottom. `latLon(latitude, longitude, radius)` gives the point at a place on it, for markers and lines.

```ts
const data = new Uint8Array(720 * 360 * 3);                     // fill it from your own data
const map = textureImage({ width: 720, height: 360, data });

const earth = new Dynamic(() => [
  { kind: "mesh", geometry: { kind: "globe", radius: 2 }, at: [0, 0, 0], color: "#ffffff", material: { image: map } },
  { kind: "ball", center: latLon(10.8, 106.7, 2.02), radius: 0.03, color: "#ffffff", solid: true },
]);
```

- **Colors.** `color` tints the picture (`#ffffff` leaves it as it is), in both themes. The default `lit` shading follows the lights, so there is a day side and a night side. `shading: "flat"` shows the exact colors of the picture.
- **Transparency.** See-through pixels stay see-through (clouds on a slightly larger globe).
- **A map that changes.** Return a different `TextureImage` from a `Dynamic`. Make each one once and keep it if it comes back, because a render may ask for the same frame twice. At 1080p without a GPU, a 1440×720 map that changes on every frame adds about 0.1 s per frame.
- **Turning.** `rotation: [0, 0, spin]` (radians) spins the globe about its axis. Turn markers with it: `rotateZ(latLon(...), degrees)`.
- **Far side.** Lines on the surface are hidden behind the globe by themselves. Labels are drawn over everything, so leave them out when `camera.viewDirection(point)` points away from the point's side of the globe.

`examples/globe.ts` puts these together: a made-up planet whose sea rises.

## Subjects

### Math: solids and graphs

Solids are convex shapes centered at the origin. Hidden edges are drawn dashed automatically.

| Function | Parameters |
| --- | --- |
| `box(a, b, h, options?)` | Rectangular box, base `a × b`, height `h`. |
| `cube(a, options?)` | Cube with edge `a`. |
| `squarePyramid(a, h, options?)` | Square base of edge `a`, height `h`. |
| `tetrahedron(a, options?)` | Regular tetrahedron with edge `a`. |
| `prism(n, r, h, options?)` | Regular `n`-sided prism, circumradius `r`, height `h`. |
| `cylinder(r, h, options?)` | Radius `r`, height `h`. |
| `cone(r, h, options?)` | Radius `r`, height `h`. |
| `sphere(r, color?)` | Sphere with radius `r`. |

Options (`SolidOptions`): `color`, `edgeColor`, `faceOpacity`, and `names` (vertex names in order; `box` and `cube` default to `A B C D A' B' C' D'`).
Every solid has `volume` and `surfaceArea`, so numbers on screen can come straight from the object:

```ts
const s = squarePyramid(2, 3);
scene.caption(`V = ${s.volume.toFixed(2)}`);
```

**Graphs.** `functionPlot(f, [xMin, xMax], { color, yLimit = 5, steps = 400 })` draws y = f(x) in the x–z plane. The line breaks where the function is undefined or `|f(x)|` exceeds `yLimit`. Use a camera with `azimuth: -90, elevation: 0`.

### Math: animated equations

`equation(steps, options)` shows one line of math that changes step by step. Characters shared by two lines glide to their new place, removed ones fade out and new ones fade in.

| Option | Default | Meaning |
| --- | --- | --- |
| `at` | `[0, 0, 0]` | Center (or left end with `align: "left"`) of the line in world coordinates. |
| `size` | `28` | Font size in pixels. |
| `color` | `#ffffff` | Text color. |
| `keepColor` | `false` | Keep the color in the mono theme. |
| `align` | `"center"` | `"center"` or `"left"`. |

```ts
const eq = equation(["(x + h)² − x²", "x² + 2xh + h² − x²", "2xh + h²"], { at: v.at(0, 0), size: 30 });
scene.start(fadeIn(eq, 0.6));
scene.play(stepThrough(eq, 2.2, 1.1));   // hold each line 2.2 s, morph for 1.1 s
```

- **Stacked fractions:** write `[[top|bottom]]`, for example `"f′(x) = lim [[f(x+h) − f(x)|h]]"`.
- **`stepThrough(eq, hold = 2.2, move = 1.1)`** returns one animation that walks through all lines.
- **`walk(scene, eq, captions, { hold = 3, move = 1.1 })`** does the whole routine: shows the equation, types one caption per step, holds long enough to read, and morphs to the next line. It needs exactly one caption per step.
- **By hand:** set `eq.state.param` yourself (`1.5` is halfway between the second and third line) or use `animateParam(eq, from, to, seconds)`.
- `equation` uses Unicode text. For real typesetting use `latex`, below.

#### LaTeX formulas

`latex(tex, options)` typesets a formula with MathJax and draws it as vector shapes, so it stays sharp at any size. Pass several strings for a formula that changes step by step; `stepThrough` and `walk` work as with `equation`.

```ts
const roots = latex(
  [String.raw`x^2 - 5x + 6 = 0`, String.raw`x = \frac{5 \pm \sqrt{25 - 24}}{2}`, String.raw`x = \frac{5 \pm 1}{2}`],
  { at: [0, 0, 1], size: 46 },
);
scene.add(roots);
scene.play(stepThrough(roots, 2, 1));
```

- Options are `at`, `size` (1 em in design pixels, default `32`), `color`, `keepColor` and `align`, as for `equation`.
- `screen: [x, y]` pins the formula to the frame (design pixels from the top left) instead of a world point, so it stays put while the camera moves. `at` and `moveBy` are then ignored.
- Write the source with `String.raw` so backslashes are not doubled.
- Available: AMS math (matrices, `aligned`, `cases`...), `\ce{}` chemistry, `\textcolor`, `\boldsymbol`, `\cancel`, `\newcommand`, and Vietnamese inside `\text{}`.
- A mistake in the source throws an error that quotes it.
- Formulas are drawn flat over the picture, like labels: solids do not hide them. `create` and `typeIn` reveal them shape by shape, without typing sounds.
- Captions and titles stay plain text; put a `latex` object where you want the formula.

### Physics: motion models

All of these can be evaluated at any time in any order, so frames stay independent. Most are exact formulas; `pendulum` and `gravityOrbit` are integrated numerically (see `integrate`). Units are SI (meters, seconds, kilograms).

| Function | Parameters (defaults) | Result |
| --- | --- | --- |
| `projectile({ speed, angle, height = 0, g = 9.81 })` | `angle` in degrees | `flightTime`, `range`, `maxHeight`, `position(t)`, `velocity(t)` |
| `projectileBody(p, scale = 1, vectorScale = 0.15)` | `p` from `projectile` | A ready-made flying body with path and velocity arrows. `param` is time. |
| `ballistic({ position, velocity, g = 9.81, ground = 0, restitution = 0, friction = 1, stopBelow = 0.4 })` | `position` `[x, z]`, `velocity` `[vx, vz]`; `restitution`: kept vertical speed per bounce (0 to 1); `friction`: kept horizontal speed per bounce; `ground`: height of the ball's center when resting | `at(t)` → `{ x, z, vx, vz }`, `apexes`, `landings`, `hops`, `duration` |
| `pendulum({ length, angle, g = 9.81, damping = 0, duration = 60 })` | `angle` in degrees; `damping` in 1/s | `angleAt(t)`, `position(t)` (relative to the pivot), `energy(t)`, `period` (exact, undamped), `smallAnglePeriod` |
| `spring({ mass, stiffness, damping = 0, displacement = 1, velocity = 0 })` | `stiffness` in N/m; `damping` in N·s/m | `at(t)` → `{ x, v }`, `period` (undefined if over-damped), `dampingRatio`, `naturalFrequency`, `energy(t)` |
| `collide({ m1, v1, m2, v2, e = 1 })` | `e`: 1 elastic, 0 sticky | Velocities `v1`, `v2` after the collision and `lostEnergy` |
| `collision({ ...collide, x1, x2, half1 = 0, half2 = 0 })` | Positions of the centers and half widths | `at(t)` → `{ x1, x2, v1, v2 }`, `contactTime`, `after`, `momentum` |
| `gravityOrbit({ mu, position, velocity, duration, step = 0.001 })` | `mu` = G·M; the central body sits at the origin | `at(t)` → `{ x, z, vx, vz }`, `energy`, `period`, `semiMajorAxis`, `angularMomentum` |
| `integrate(initial, derivative, duration, step = 0.001)` | `derivative(t, y)` returns `y'` | A simulation with `at(t)`. Use it for your own equations. |

**Using a model with a drawing.** The usual pattern is a `Dynamic` object whose parameter is time, driven by `animateParam`:

```ts
const model = pendulum({ length: 1.5, angle: 60, duration: 10 });
const pivot = v.at(0, -200);
const bob = new Dynamic((t) => {
  const [dx, dz] = model.position(t);
  const at: Vec3 = [pivot[0] + dx, 0, pivot[2] + dz];
  return [
    { kind: "path", points: [pivot, at], color: "#ffffff", width: 3, autoHide: false },
    { kind: "ball", center: at, radius: 0.12, color: "#ffffff", solid: true },
  ];
});
scene.play(fadeIn(bob, 0.6));
scene.play(animateParam(bob, 0, 10, 10));   // real time; use 20 for 2× slow motion
```

Print numbers from the model (`model.period`, `trajectory.apexes[0].z`) so that what you write on screen always matches the motion.

**How `integrate` works.** It advances the state in small steps (fourth-order Runge–Kutta, 0.001 s by default) and stores every step. `at(t)` then interpolates between stored steps, so any time can be asked for in any order. It does not detect collisions by itself, and very stiff systems may need a smaller `step`.

### Astronomy: spacetime and black holes

Formulas for non-rotating black holes (units: meters, seconds, kilograms) and drawings of a bent spacetime sheet. The constants `SPEED_OF_LIGHT`, `GRAVITATIONAL_CONSTANT`, `SOLAR_MASS_KG` and `EARTH_MASS_KG` are exported too.

| Function | Parameters (defaults) | Result |
| --- | --- | --- |
| `schwarzschildRadius(massKg)` | Mass in kilograms | Radius of the event horizon in meters: `2GM / c²` (about 2.95 km for the Sun, 8.87 mm for the Earth) |
| `photonSphereRadius(massKg)` | Mass in kilograms | `1.5` times the Schwarzschild radius, in meters |
| `gravitationalTimeDilationFactor(massKg, radiusMeters)` | Distance from the center | How fast a clock at rest there ticks compared with one far away: `sqrt(1 − r_s / r)`. Throws at or inside the horizon. |
| `lightDeflectionAngle(massKg, impactParameterMeters)` | Distance at which the ray passes the mass | Bending of the ray in radians: `4GM / (c² b)` (weak field). About 1.75″ for starlight grazing the Sun; half of that is the older Newtonian estimate. Throws for rays that would be captured. |
| `criticalImpactParameter(massKg)` | Mass in kilograms | `(3√3 / 2) · r_s` in meters: rays passing closer are captured by the black hole |
| `toArcseconds(radians)` | Angle in radians | The angle in arcseconds. `SOLAR_RADIUS_M` and `ARCSECONDS_PER_RADIAN` are exported too. |
| `gravityWellHeight(radius, strength, { depth = 2, width = 1.1, halfSize = 5 })` | `strength` from 0 to 1 | Height of the sheet at that distance from the mass (0 at the rim, negative inside) |
| `spacetimeGrid({ divisions = 20, color = "#bdbdbd", lineWidth = 1.6, samples = 96, halfSize = 6.25, depth = 2, width = 1.1, focusStrength = 1, maxOpacity = 0.7, fadeStart = 0.3 })` | `param` (0 to 1) is how much the mass bends the grid | A grid that fades into the dark at its rim, so it has no visible edge. Near the mass the lines get thicker and gain a soft halo. |
| `heavyMass({ radius = 0.32, depth, width, halfSize })` | Same `param` as the grid | A sphere with a soft halo that sinks to the bottom of the well |
| `rollingBody({ start, velocity, duration, attraction = 3, softening = 0.8, radius = 0.12, depth, width, halfSize })` | `start` `[x, y]`, `velocity` `[vx, vy]`; `param` is time in seconds | A small body whose path bends toward the mass, with a trail behind it |

Give the grid, the mass and the body the same `depth`, `width` and `halfSize`, so that they agree on the shape of the well:

```ts
const well = { depth: 2.2, width: 1.1, halfSize: 6.25 };
const grid = spacetimeGrid({ ...well });
const mass = heavyMass({ ...well, radius: 0.32 });
const body = rollingBody({ ...well, start: [-4.6, 2.8], velocity: [1.6, -0.1], attraction: 4, duration: 4.2 });

scene.draw(grid, 2);
scene.play(fadeIn(mass, 0.8));
scene.play(animateParam(grid, 0, 1, 3), animateParam(mass, 0, 1, 3));   // the sheet bends
scene.add(body);
scene.play(animateParam(body, 0, 4.2, 4.2));
```

The bent sheet is an illustration, not an exact picture: it shows how mass curves space, but it cannot show the curvature of time. Say so on screen. `rollingBody` follows a softened Newtonian pull, so it is good for showing the idea but it is not a general-relativity orbit. The scene looks best with a light glow (for example `new Scene({ glow: 0.4 })`). The grid has many short pieces, so rendering takes longer than for simple shapes.

### Characters

`human({ at = [0, 0, 0], height = 1.75, color = "#ffffff", width = 6, facing = 0, body = "flat" })` is a human figure: simple lines for the body and a solid white ball for the head. Its lower foot always touches the ground, whatever the pose.

| Option | Meaning |
| --- | --- |
| `color` | Color of the whole figure. Default white; any other color is kept even in the mono theme. |
| `facing` | Direction the figure looks, in degrees around the vertical axis: `0` toward +x, `90` toward +y, `180` toward -x. |
| `body` | `"flat"` (default) or `"3d"`. Both draw the head as a solid white ball; `"3d"` is meant for figures seen from the front or at an angle. |

A **pose** has joint angles in degrees. Limbs hang straight down at `0` and swing forward (toward +x) when positive:

| Field | Meaning |
| --- | --- |
| `lean` | Torso lean, forward positive. |
| `armL`, `armR` | `[shoulder, elbow]`. The forearm points at `shoulder + elbow`. |
| `legL`, `legR` | `[hip, knee]`. The shin points at `hip - knee`. |
| Third number of a limb | Optional. Raises the limb sideways by that many degrees: `armL: [0, 0, 90]` is an arm held straight out. |
| Fourth number of a limb | Optional. Gives the forearm or shin its own sideways angle (default: the third number). `legL: [0, 0, 52, 0]` is a horse stance: thighs out, shins straight down. |
| `twist` | Optional. Turns the arms about the spine (wind-ups). |
| `tilt` | Optional. Sideways tilt of the upper body in degrees, toward the figure's left when positive (dives, cartwheels). |
| `nod` | Optional. Head nod in degrees, forward and down when positive. |
| `headTilt` | Optional. Head tilt toward the left shoulder when positive. |
| `hop` | Optional. Lifts the whole body off the ground, as a fraction of the figure's height (`0.05` is a small jump). |
| `sway` | Optional. Slides the whole body sideways toward the figure's left, as a fraction of its height (weight shifts, side steps). |

`blendPoses(a, b, u)` mixes two poses (`0` gives `a`, `1` gives `b`), which is handy for rebounds between hits when you animate to music.

`REST` is the standing pose.

**Reading the numbers.** Each limb is `[swing, bend, spread?]`:

- **swing** lifts the whole arm (or thigh) forward: `0` hangs down, `90` points straight ahead, `180` points straight up, negative swings backward.
- **bend** folds the elbow or knee: `0` is straight, `90` is a right angle.
- **spread** (optional) moves the limb away from the body: `0` stays in the walking plane, `90` is a "T" pose.

| Pose | Fields |
| --- | --- |
| Standing | `armL: [0, 0]`, `legL: [0, 0]` |
| Arms straight up (cheer) | `armL: [165, 0, 22]`, `armR: [165, 0, 22]` |
| Arms out like a "T" | `armL: [0, 0, 90]`, `armR: [0, 0, 90]` |
| Pointing forward | `armR: [90, 0]` |
| Knee raised (kick, march) | `legR: [80, 90]` |
| Leaning forward to run | `lean: 10`, `armL: [-40, 80]`, `armR: [40, 80]` |
| Falling sideways (dive) | `tilt: 78` |

The quickest way to learn them is to change one number, export a frame with `scene.snapshot`, and compare. Name the poses you reuse (`const CHEER = pose(...)`) and keep a short comment next to each, as the human examples do.

| Function | What it does |
| --- | --- |
| `act(man, keys, seconds, { curve })` | Moves through key poses. `at` is from 0 to 1 inside the animation; the last pose is kept, and a first key after 0 starts from the current pose. `curve: "smooth"` (default) eases to a stop at each key; `"spline"` flows through them, for kicks and throws. |
| `man.reachLeg(dx, dz)` / `man.reachArm(dx, dz)` | Inverse kinematics: the `[hip, knee]` or `[shoulder, elbow]` angles that put the ankle or hand `dx` forward and `dz` up from the hip or shoulder. Lands a foot exactly on a ball. |
| `man.hipHeight(pose)` | Height of the hip for a pose (the lowest foot or toe touches the ground). |
| `walkBy(man, dx, seconds, { swing = 1, settle = true })` | Walks `dx` along x with swinging arms and legs and ends in `REST`. Use `swing` around `1.7` to run; `settle: false` keeps the stride so a kick or jump can follow. |
| `man.joints(pose?, origin?)` | World position of `head`, `neck`, `hip`, elbows, hands, knees and feet. Useful to start a ball from the hand. |
| `carry(man, thing, { hand, grip, align })` | Makes any object follow a hand, whatever the pose. With `align: "forearm"` the thing also turns with the forearm: build a sword or staff along +x and it follows every swing. Build `thing` around its origin (the point the hand grips) and add the result to the scene instead of `thing`. |
| `thrown(man, thing, { release, velocity, ground, restitution })` | The same, then thrown: drive its parameter with `animateParam(obj, -swing, end, seconds)`. While the parameter is negative the thing follows the hand; from `0` it leaves the hand position of the `release` pose with `velocity: [forward, up]` (a negative `up` slams it down), then falls and bounces. `ground` is the height of the thing's origin when it rests on the floor. Things do not spin. |
| `ballObject(radius, color)` | A ball centered on the origin, ready to carry or throw. |

```ts
const man = human({ height: 1.75 });
scene.start(act(man, [
  { at: 0, pose: REST }, { at: 0.5, pose: WINDUP }, { at: 0.7, pose: RELEASE }, { at: 1, pose: FOLLOW },
], 1.6));
```

### Texts in a JSON file

Keep a video's wording (titles, captions, labels) apart from its code:

```ts
const T = loadTexts(new URL("../../examples/my-video.json", import.meta.url));   // { "intro": { "01": "Title" } }
scene.title(T("intro.01"));
```

A missing key throws with its name instead of rendering an empty caption. Keeping the text of a long video in one JSON file lets the wording be edited without touching the script.

### History: crowds, vehicles, maps and clocks

Side-view props live in the x–z plane (camera azimuth -90, elevation 0); maps are drawn from above (elevation 90).

```ts
import { squad, tow, tank, howitzer, antiAircraft, plane, bunker, flag, explosion, parachute, moving, sinceShot,
         contour, route, unit, strongpoint, dateClock, counters } from "openscene";

// 6 soldiers crouch, run for 3 s at 1.8 units/s, fire, then cheer; soldier 3 falls at 8 s.
const men = squad({ at: [-5, 0], count: 6, spacing: -0.6, color: "#ef4444", falls: { 3: 8 },
  phases: [{ until: 2, mode: "crouch" }, { until: 5, mode: "run", speed: 1.8 }, { until: 9, mode: "fire" }, { until: 400, mode: "cheer" }] });
scene.add(men);
scene.start(animateParam(men, 0, 400, 400));        // the squad's param is seconds since it appeared

// A prop that moves at a steady speed and fires at the listed times:
const gun = moving((at) => howitzer({ at, scale: 0.5 }), () => [-8, 0, 0], sinceShot([1, 2, 3]));
```

- `squad` modes: `stand`, `march`, `run`, `fire`, `crouch`, `cheer`, `surrender`. `slope` tilts the ground; `unarmed` hides rifles; `tow(squad, anchor)` draws ropes from a moving point to the soldiers' hands.
- Props: `tank`, `howitzer`, `antiAircraft`, `plane`, `truck`, `loadedBicycle`, `bunker`, `flag` (red cloth and yellow star by default, `star: null` for a plain flag), `explosion`, `puffTrail`, `parachute`. Each takes `at`, `dir`, `scale`, `color`, `pitch`.
- Maps: `contour`, `route` (animated arrows), `unit`, `strongpoint`, `tag`.
- Overlays: `dateClock(keys, marks)` shows a timeline bar and the current date; `counters(rows)` shows bars whose numbers count up.
- New sounds: `rifle`, `explosion`, `rocket`, `shout` (a synthesized crowd roar, not words), `engine`. `addAudio(video, tracks, output, { keepOriginal: true })` keeps the video's own effects when you add music.

These features were built for long videos such as a ten-minute historical story.

### 3D stick fights

A rigged stick fighter, a camera that frames and cuts like an action edit, and anime-style effects. Everything is a function of time, so any frame can be drawn on its own.

**Fighter.** `new Fighter(keys, color, { build? })` is a solid 3D figure with a jointed spine, shoulders and hips. Arms and legs use two-bone IK, so bone lengths never change. Each key is `{ t, pose, at: [x, y, z], yaw, flip?, ease?, reach?, arc? }`:

- `pose` is a name in `FIGHT_POSES`.
- `ease` is how the key is approached: `smooth`, `snap`, `strike` (draws back first), `linear`, `out`, `in`.
- `reach: { rh: point }` makes a hand or foot (`lh`, `rh`, `lf`, `rf`) touch a world point at that key, for real contacts.
- Hips lead, hands follow through and planted feet stay where they are.

`joints(t)` returns world positions (for framing, trails and overlap checks). Call `setTime(t)` before drawing, or wrap it in `timed(duration, (t) => primitives)`.

```ts
const hero = new Fighter(
  [{ t: 0, pose: "guard", at: [0, 0, 0], yaw: 0 }, { t: 0.3, pose: "punch", at: [0.4, 0, 0], yaw: 0, ease: "strike" }],
  "#ffffff",
);
const body = timed(1, (t) => { hero.setTime(t); return hero.primitives(); });
scene.play(body.animation);
```

**Camera.**

- `fitShot(points, { azimuth, elevation, fov, roll, fill })` frames world points from a direction; `averageShot` smooths a following camera.
- `shakeCamera(state, t, shakes)` adds impact jolts; `cameraPath(duration, (t) => state)` drives the camera from any function; `cameraTrack(shots, duration, shakes)` plays a list of cuts.
- `timeWarp([[videoTime, animationTime], …])` gives hit-stops and slow motion: pass `warp(t)` to the fighters.

**Effects.** They return primitives; the flat ones take `cameraBasis(camera)` so they face the lens.

- Hits and motion: `animeImpact`, `slashArc`, `limbTrail`, `sparks`, `needles`, `rushStreaks`.
- World: `animeFireball`, `dustRing`, `groundCrack`, `contactShadow`, `flameAura`, `glowEmbers`.
- A set: `burningVillage({ seed })` returns `{ ground, fires }`; redraw the fires with `villageFires(t, fires)`.
- Raw shapes for your own effects: `tube` (tapered, round caps), `sprite` (`glow`, `flame`, `puff`, `ring`, `shadow`, `crack`, `star`) and `ribbon`.
- Sky and depth: `environment({ panorama, fog })`.

To keep the sound of a video file, use `scene.audio("clip.mp4", { start: 0, offset: 11 })` (`offset` skips into the source).

Limits: poses are keyframed by hand, there is no automatic collision response, and very fast limbs need many blur samples, which makes rendering slow without a GPU.

### Chemistry

`water()`, `carbonDioxide()` and `methane()` return ready molecules in ball-and-stick style, with real bond lengths and angles.
Build your own with `new Molecule(atoms, bonds)`:

- `atoms`: `{ element, at }[]` where `element` is `"H"`, `"C"`, `"N"` or `"O"` and `at` is in ångströms.
- `bonds`: `[i, j, order][]`: indexes of two atoms and the bond order (1, 2 or 3).

### Biology

`dna(sequence)` draws a B-form double helix (units: nanometers; 10 base pairs per turn, 0.34 nm rise per pair, 2 nm diameter). `sequence` uses `A`, `T`, `G`, `C`, and any other letter throws an error. It has a `length` in nm.

`complement(sequence)` returns the pairing strand, and `hydrogenBonds(sequence)` counts 2 bonds for A–T and 3 for G–C.

## Audio

### Music files

```ts
scene.audio("music.mp3", { volume: 0.7, fadeIn: 2, fadeOut: 4, loop: true });
```

| Option | Default | Meaning |
| --- | --- | --- |
| `start` | current time | When playback starts in the video (seconds). |
| `offset` | `0` | Seconds to skip at the beginning of the file. |
| `volume` | `1` | `1` is the original volume. |
| `fadeIn` / `fadeOut` | `0` | Fade lengths in seconds. |
| `loop` | `false` | Repeat if the music is shorter than the video. |

Call `audio()` several times to mix layers. Any format `ffmpeg` reads works (mp3, wav, m4a, ogg, flac).

To add music to a video that is already rendered, the picture is copied as is, so it takes seconds:

In code: `await addAudio("out/video.mp4", [{ path: "music.mp3", volume: 0.4, fadeIn: 2, fadeOut: 5 }], "out/with-music.mp4")` replaces the existing sound of any video file; the picture is copied as is.
Only use music you have the right to use. Commercial film scores need a license before you publish them.

### Sound effects

All effects are synthesized in code: no files to download and nothing to license.

```ts
const scene = new Scene({ typingSound: true });   // or a volume, e.g. 0.6

scene.sfx("gong");                                // plays from the current time
scene.sfx("drum", { every: 0.8, duration: 4 });   // repeats

const river = withSound(curve((x) => [x, 0, Math.sin(x)], -5, 5), "stream");
scene.add(river);                                 // plays while the river is on screen
```

| Ambient (any length) | One-shot |
| --- | --- |
| `stream`, `waves`, `rain`, `wind`, `fire`, `birds`, `space`, `draw`, `tape`, `correction`, `pencil`, `engine`, `hum`, `fizz`, `heartbeat`, `night`, `gallop`, `rustle`, `clock` | `key`, `click`, `drum`, `gong`, `cannon`, `thunder`, `sword`, `splash`, `whoosh`, `ping`, `rifle`, `explosion`, `rocket`, `shout`, `correct`, `strike`, `snap`, `thud`, `spring`, `spark`, `drip`, `ignite`, `pop`, `page`, `horn`, `stamp`, `warp`, `twinkle`, `swell`, `chirp` |

By subject: math `correct` (answer found), `strike` (cross out), `snap` (line into place); physics `thud`, `spring`, `click`, `clock`, `hum`, `spark`; chemistry `fizz`, `drip`, `ignite`; biology `heartbeat`, `pop`, `night`; history `page`, `gallop`, `horn`, `rustle` (map), `stamp` (seal); space and relativity `warp` (spacetime bends), `twinkle` (stars appear), `swell` (a dramatic reveal), `chirp` (gravitational waves, stylized), plus `space`, `whoosh`, `hum`, `ping`.

| `sfx` option | Meaning |
| --- | --- |
| `start` | Absolute time in seconds (default: the current time). |
| `volume` | `1` is the default loudness. |
| `duration` | How long an ambient sound plays (default: until the end of the video). |
| `every` | Repeat a one-shot sound every N seconds. |
| `pitch` | Pitch of a one-shot sound: `2` is one octave higher. |

**Ambient sounds without `duration` play until the end of the video**, so two of them stack up. Give a `duration` to every ambient sound that should stop. A warning is printed when such a sound overlaps another of the same name.

For a single tick use the one-shot `click` (`{ every: 1, duration: 5 }` repeats it, `{ pitch: 0.77 }` gives the "tock"). `clock` is the running tick-tock. `tick` is its old name, still accepted:

```ts
scene.sfx("click");                               // one tick
scene.sfx("clock", { duration: 3 });              // tick-tock for 3 seconds
```

`scene.draw(object, seconds)` uses the quiet `pencil` sound. Other stroke sounds are `correction`, `tape` and `draw`.

To add the effects to a video that is already rendered, without drawing frames again:

```ts
await scene.soundtrack("out/effects.wav");
await addAudio("out/video.mp4", [{ path: "out/effects.wav", fadeIn: 0, fadeOut: 0 }], "out/with-sound.mp4");
```

When joining chapters with `concatVideos`, give every chapter sound (for example with `typingSound`) or none of them.

## Output

### Single frames

```ts
await scene.snapshot(3, "out/frame.png");   // the frame at second 3
```

Use this while you lay things out: it renders one frame in about a second instead of the whole video.

### Preview in a browser

```ts
await scene.exportPreview("out/preview.html");            // 15 moments per second
await scene.exportPreview("out/part.html", { from: 10, to: 20, fps: 30 });
```

One self-contained file with play, pause and a time slider. It draws with the same code as the video, LaTeX and pictures
included, at the layout size (`pixelRatio` 1), so there is no MP4 to wait for. It has **no sound and no motion blur**,
and needs a browser with WebGL 2 and `DecompressionStream` (iOS 16.4 or newer).

### Long videos and chapters

Render each chapter as its own scene and let Openscene join them without re-encoding:

```ts
import { renderChapters } from "openscene";

await renderChapters([intro, middle, ending], "out/video.mp4");
```

Chapters are written to `out/video-chapters/00.mp4`, `01.mp4` and so on. Finished chapters are kept and skipped next time, so after editing one scene delete only its file and run again. Pass `{ dir, onChapter }` to change the folder or follow the progress.

To join files you already have, use `await concatVideos(["out/01.mp4", "out/02.mp4"], "out/full.mp4")`.
All parts must share the same resolution and frame rate, and should either all have audio or all be silent.

### Logo in the middle of a video

`logoIntro()` takes the same options as `logoOutro()` but defaults to a quicker card (2.5 s, 0.5 s fades, logo at 40% of the frame). Place it after the hook, at a natural break, and join the pieces with `concatVideos`.

### Brand rules (1.2)

```ts
const scene = new Scene({ ...FULL_HD, typingSound: true });   // 1920×1080; VERTICAL_FULL_HD for Shorts
// ...intro; near its end:
cornerLogo(scene);          // bottom right: fades in over 3 s, then out
scene.wait(4);
// ...the rest of the video
await scene.render("out/video.mp4");
const outro = brandOutro({ ...FULL_HD, typingSound: true });  // official logo, whole frame, exactly 5 s
await outro.render("out/outro.mp4");
await concatVideos(["out/video.mp4", "out/outro.mp4"], "out/final.mp4");
```

`cornerLogo` takes `at`, `fadeIn` (3), `hold` (0), `fadeOut` (1), `widthFraction` (0.16), `margin` (24). It does not move the clock. A long caption can reach the corner, so keep captions short while it shows. Both use the official logo, stored as vector outlines so it needs no installed font.

When joining, both files need sound, or neither. If the main video is silent and the outro has its ping, the joined file has no sound: pass `sound: false` to `brandOutro`, or add music afterwards with `addAudio`.

### Ending with a logo

`logoOutro()` returns a short scene in which your logo fades in, stays, and fades out over the video background. Render it with the same size, frame rate and sound setting as the video, then join the two with `concatVideos`:

```ts
const outro = logoOutro({
  pixelRatio: 1.5, fps: 60, background: "#121110", typingSound: 0.5,   // same as the video
  logoPath: "assets/logo/logo-dark.svg",
});
await outro.render("out/outro.mp4");
await concatVideos(["out/video.mp4", "out/outro.mp4"], "out/final.mp4");
```

| Option | Meaning |
| --- | --- |
| `logoPath` | SVG file with a `viewBox`. A full-screen background rectangle inside it is ignored, so the video's own background shows. |
| `seconds = 4.5`, `fadeIn = 1.2`, `fadeOut = 1.3` | Total length and the two fades (they must fit inside the length). |
| `widthFraction = 0.5` | Width of the logo as a fraction of the frame. |
| `sound = "ping"` | A soft sound as the logo appears; `false` for none. |

A logo that uses `<text>` needs its fonts installed on the machine that renders it. Add the background music to the joined video afterwards with `addAudio`.

## Sound mixing, muting and resumable parts

```ts
// One continuous music track whose volume follows keys: [seconds, volume]. No restart, no gaps.
scene.audio("music.mp3", { loop: true, volume: 1, fadeIn: 0, fadeOut: 0,
  envelope: [[0, 0.3], [33, 0.3], [35.5, 0.7], [41.5, 0.3], [739.5, 0.3], [742, 0.7], [746, 0]] });

// Silence one sound everywhere (or the keyboard clicks with "typing") without editing each call.
const scene = new Scene({ mute: ["tick", "typing"] });

// Draw an overlay only inside a time window, and list when each overlay really draws (to catch leaks).
scene.overlay((t) => `<text ...>d = 5</text>`, { from: 104, to: 114 });
console.log(scene.overlayRanges());

// Parts are fingerprinted: a part is drawn again when its frames, the stage (size, background, glow, samples)
// or the library version changed.
await scene.render("out/video.mp4", { partSeconds: 30, keepParts: true });
```

A render that fails leaves no cut-off video, and an older file with the same name stays as it was.
`share` needs `partSeconds`, and `width`, `height`, `fps` and `pixelRatio` must be positive numbers.

## Writing events in any order

The script clock only goes forward. `scene.at(seconds)` moves it to an absolute time (and warns if that time has passed),
and `schedule(scene, events)` sorts `[seconds, action]` events by time before running them, so you can write them in any order.

```ts
schedule(scene, [
  [10, () => scene.caption("d = 5")],
  [5, () => scene.add(triangle)],
]);
```

## Voxel blocks (Minecraft-style cubes)

A `voxels` primitive draws a grid of cubes. Textures are small pixel-art tiles painted by the library (nothing is copied from any game).
Block names: `grass`, `dirt`, `stone`, `sand`, `water`, `log`, `leaves`, `planks`, `coal`.

```ts
// blocks are [x, y, z, name]; the block fills x..x+1, y..y+1, z..z+1, and z is the height
{ kind: "voxels", blocks: [[0, 0, 0, "grass"], [1, 0, 0, "stone"]], at: [0, 0, 0], size: 1, opacity: 1 }
```

Scenes with thousands of blocks render slowly (about 3 to 4 minutes per 30 seconds of video on 2 CPUs), so render in parts
(`partSeconds`, `share: [k, n]`, `keepParts: true`) and preview with `contactSheet`.

## Helpers for long scripts

`Rig` (an object whose numbers are restored every frame), `tween` (moves those numbers), `Layer` (draws primitives times an opacity `op`, hidden at start),
`show(scene, layer, from, to)` (fades a layer in and out; it is gone after `to`, so it cannot leak into later scenes),
`dolly` / `setShot` (camera moves with absolute values), `timeline(scene)` (`goto/run/say/sound` with a forward-only clock), `between`, `smooth`, `clamp01`.
Set a layer's `op` only through its `defaults` (`{ op: 1 }`) or `f`, never outside the constructor, because it is restored every frame.

## Checking a video quickly

```ts
// Progress while rendering: true prints a line every 5 seconds to stderr; or pass a function; or set OPENSCENE_PROGRESS=1.
await scene.render("out/video.mp4", { partSeconds: 30, progress: true });

// Several moments in one picture, with the time on each (labels need a system DejaVu font).
await scene.contactSheet([0, 5, 10, 15, 20, 25], "out/sheet.png", { columns: 3, thumbWidth: 640 });
```

## Vertical video (9:16)

Use `width: 1080, height: 1920` and design the layout again, do not crop a horizontal video. Keep one main subject, raise `captionSize` (for example 48)
and `captionMargin`, and keep important things away from the edges, especially the bottom (about 20 % is covered by the TikTok and YouTube Shorts interface).

## Examples

`examples/` holds a few small, general examples that show how the library works. Their on-screen text is Vietnamese; the code is in English.

| File in `examples/` | Video |
| --- | --- |
| `basics.ts` | The timeline: `play`, `start`, `wait` (prints a timing table) |
| `pyramid.ts` | Volume of a square pyramid, with a perspective camera |
| `projectile.ts` | Projectile motion |
| `molecule.ts` | Shapes of H₂O, CO₂ and CH₄ |
| `dna.ts` | The DNA double helix |
| `history-physics.ts` | 1000 years of physics |
| `sound.ts` | Sound effects demo |
| `solids-3d.ts` | Drawing a cube edge by edge, with sound |
| `globe.ts` | A map computed in code on a turning globe, changing with time |

`npm run examples` renders all of them into `out/examples/`. Use `PIXEL_RATIO=0.5` for a quick draft.

## Tips

- **Preview first.** Use `snapshot` at the moments that matter, and render once the layout is right.
- **Draft quickly.** While experimenting, use `fps: 24` and the default `pixelRatio: 1`. For the final video use `fps: 30` and `pixelRatio: 1.5`.
- **Expect render time.** Time grows with the number of frames: a 3-minute video at 30 fps is about 5,400 frames. 60 fps roughly doubles the time. Static moments are cheaper because identical frames are reused.
- **Same frame rate everywhere.** Change `fps` in one place and delete cached chapters; chapters with different fps or size cannot be joined.
- **File size.** Long or 60 fps videos can become large. Some upload sites limit file size, so check before you share.
- **Layout.** Use `view` to place text by pixels, and keep the first and last 60 px of the screen free for the title and caption.
- **Numbers on screen.** Compute them from the model (`model.period`, `solid.volume`) instead of typing them, so they never disagree with the picture.

## Troubleshooting

| Problem | Likely cause and fix |
| --- | --- |
| `Chrome or Chromium was not found` | Install Chrome or Chromium, or set `OPENSCENE_CHROME` to its path. See [Requirements](#requirements). |
| The video is black or WebGL fails | The browser has no WebGL. Openscene starts Chrome with software WebGL; check that your Chrome is recent and runs headless. |
| `spawn ffmpeg ENOENT` | `ffmpeg` is not installed or not on your PATH. |
| Nothing appears for an object | It was never introduced. Use `fadeIn`, `create`, `typeIn` or `scene.add(...)`. |
| An object is blank during part of the video | Its opacity or progress is 0 at that time, or a `scene.clear()` removed it earlier. |
| A flat drawing looks tilted | The default camera is rotated. Set `azimuth: -90, elevation: 0`. |
| Text is cut off at the screen edge | Captions do not wrap. Shorten the text or add `\n`. |
| A special character shows as a box | Your system fonts do not have it in a monospace font. Try another font or a simpler symbol. |
| `concatVideos` fails or the video glitches | Chapters differ in resolution, `fps` or audio. Render them all with the same settings. |
| Old content appears after you changed a chapter | A cached chapter file was reused. Delete that chapter's file and run again. |

## Tests

```bash
npm test
```

The tests check the library itself: geometry, camera maths, how frames are compiled (hidden edges become dashed, frames depend only on time), a real WebGL render and mp4 encoding (skipped when Chrome is missing), audio synthesis, equation animation, the physics models against textbook formulas (pendulum period, conservation of momentum and energy, orbit period), the black hole formulas (Schwarzschild radius, time dilation, light bending) together with the shape and fading of the spacetime grid, and the logo ending. They do not check how a video looks or sounds, so preview your own videos.

## Limitations

- Captions, titles and `equation` use Unicode characters. LaTeX is available through `latex` only, and does not wrap lines.
- There is no automatic voice narration.
- Edges are hidden by the depth buffer: any solid with faces hides lines behind it (spheres included), and hidden parts are dashed.
- Titles and captions have a fixed size and position, and text does not wrap.
- Rendering is not fast on a machine without a GPU (about 0.3 s per 1080p frame); a GPU makes Chrome much quicker.

## Roadmap

1. Step-by-step solutions
2. Cross-sections, distances, and angles between lines and planes
3. Physics: circuits, optics. Chemistry: reactions. Biology: cell division
4. Voice-over and subtitles
5. A live preview in the browser

## License

[MIT](LICENSE) © 2026 al0468

# Openscene brand assets

Final logo (white strokes on black is the primary version; `-dark` files have the black background).

| File | Use |
| --- | --- |
| `logo-dark.png/.svg`, `logo.png/.svg` | Wordmark "Openscene" (the O is the ring), tagline "Everything in line art" |
| `icon-dark.png/.svg`, `icon.png/.svg` | The O alone, for avatars and favicons |
| `banner-dark.png/.svg`, `banner.png/.svg` | YouTube channel banner, 2560×1440 (safe area in the middle) |

Rendered with `rsvg-convert file.svg -o file.png`. Wordmark font: Inter 500; tagline: DejaVu Sans Mono. Since 1.2 the text in `logo*.svg` is stored as vector outlines.
Video thumbnails can be built with the library itself, as a normal script.

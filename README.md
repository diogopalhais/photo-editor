# Photo editor

<a href="https://github.com/diogopalhais/photo-editor/actions/workflows/pages.yml"><img alt="Tests and publishing" src="https://shieldcn.dev/github/ci/diogopalhais/photo-editor.svg?workflow=pages.yml&variant=secondary&mode=dark"></a> <a href="LICENSE"><img alt="Code license: MIT" src="https://shieldcn.dev/badge/code%20license-MIT.svg?variant=secondary&mode=dark"></a> <a href="https://github.com/diogopalhais/photo-editor/commits/main"><img alt="Last commit" src="https://shieldcn.dev/github/last-commit/diogopalhais/photo-editor.svg?variant=secondary&mode=dark"></a>

Crop a photo, give it a film look and make the file smaller. It runs in your browser with nothing to install, and your photo never leaves your device.

**Open it:** [diogopalhais.xyz/photo-editor](https://diogopalhais.xyz/photo-editor/)

![The editor on a desktop: a photo of an old college with the Negative 01 look, and beside it a grid of film rolls with sliders for strength, grain and halation](docs/images/look.jpg)

## Use it

Drop, paste or choose a photo, then use the four tools in any order:

- **Crop:** free or fixed shapes, including 6:7 and XPan, on either side. Rotate, flip and straighten.
- **Adjust:** brightness, contrast, highlights, midtones, shadows, fade, warmth, tint, saturation, cool or warm tones for dark and bright areas, vignette and edge blur. Double-click a slider to reset it.
- **Look:** 119 films in 301 versions, grouped by style. Set the strength, grain and halation, save favourites, or add your own `.cube` file.
- **Export:** JPEG or WebP. You see the real file size before you save.

Hold **Compare**, or the photo itself, to see the original. **Undo** and **Redo** cover every change to the photo.

Double-tap the photo, or select the percentage below it, to see it at 100% and check the grain. You can also pinch to zoom, and drag to move.

On a computer, you can use the keyboard:

| Key | Action |
| --- | --- |
| C, A, L, E | Crop, Adjust, Look, Export |
| R, F | Rotate, flip |
| Z | 100% or the whole photo |
| Arrow keys | Move a zoomed photo |
| B (hold) | Show the original |
| ⌘Z, ⇧⌘Z (Ctrl on Windows) | Undo, redo |

You can install it as an app from the browser's menu, such as "Install" in Chrome or "Add to Home Screen" on an iPhone. Then it also works without a connection.

![The Adjust tool on a desktop: sliders for light, colour and edges, and the photo with soft, darker corners](docs/images/adjust.jpg)

On a phone, the controls are below the photo:

<p>
  <img width="32%" alt="The Look tool on a phone, with the Gold 200 film chosen" src="docs/images/phone-look.jpg">
  <img width="32%" alt="The Crop tool on a phone, with a 4:5 shape" src="docs/images/phone-crop.jpg">
  <img width="32%" alt="The Export tool on a phone, with a file size of 433 KB above the Save photo button" src="docs/images/phone-export.jpg">
</p>

## Run it locally

You need [Node.js](https://nodejs.org) 26 and [pnpm](https://pnpm.io).

```bash
git clone https://github.com/diogopalhais/photo-editor.git
cd photo-editor
pnpm install
pnpm dev
```

Then open http://localhost:5180.

- **Unit tests:** `pnpm test`
- **Browser tests:** `pnpm test:browser`. Run `pnpm exec playwright install chromium webkit` once before.
- **Make the project's own looks again:** `pnpm looks`, after you change a recipe in [film.ts](src/looks/film.ts).
- **Make the app icons again:** `pnpm icons`, after you change [icon.svg](public/icon.svg).

## Looks and licence

- **Code and five looks:** [MIT](LICENSE). Negative 01, Gold 200, UltraMax 400, C200 and 800T are made for this project, by eye. They are not measured from real film.
- **Seven looks:** derived from [spektrafilm](https://github.com/andreavolpato/spektrafilm) by Andrea Volpato, [CC BY-SA 4.0](src/looks/spektrafilm/SPEKTRAFILM_LICENSE.txt). Vision3 500T and 250D, CineStill 400D and 50D, Ektar 100, 400H and Superia X-Tra 400. We changed their tone and colour balance, and CineStill 400D is an estimate. See [CHANGELOG.txt](src/looks/spektrafilm/CHANGELOG.txt).
- **The other 289 looks:** from [Film-Luts](https://github.com/YahiaAngelo/Film-Luts), which collects them from [G’MIC](https://gmic.eu). The MIT licence here does not cover them, and other people may hold rights in them. See [SOURCE.md](src/looks/film-luts/SOURCE.md).
- **Film names:** trademarks of their owners. They only say which film a look imitates, and this project has no connection with those companies.
- **Photos in the screenshots:** [Vadim Sherbakov](https://unsplash.com/photos/d6ebY-faOO0) and [Bonnie Meisels](https://unsplash.com/photos/Y5uyOoct2pg), on Unsplash.

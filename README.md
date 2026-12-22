# Photo editor

Crop a photo, give it a film look and make the file smaller. Everything runs in your browser, so your photo stays on your device.

**Open it:** [diogopalhais.xyz/photo-editor](https://diogopalhais.xyz/photo-editor/)

## Features

- **Look:** 114 films with 294 looks, grouped by style, with favourites. Change the strength, grain and halation, or add your own `.cube` file.
- **Adjust:** brightness, contrast, highlights, midtones, shadows, warmth, tint, saturation, vignette and edge blur.
- **Crop:** free or fixed shapes, rotate and straighten.
- **Export:** JPEG or WebP, with the real file size shown before you save.

## Run it locally

You need Node 26 and pnpm.

```sh
pnpm install
pnpm dev
```

Then open http://localhost:5180.

- `pnpm test` runs the unit tests.
- `pnpm test:browser` runs the browser tests. Run `pnpm exec playwright install chromium webkit` once before.
- `pnpm looks` makes the project's own looks again, after a change in `src/looks/film.ts`.

## Where the looks come from

- **Negative 01, Gold 200, UltraMax 400, C200 and 800T** are made for this project, by eye. They are not measured from real film.
- **The other 289 looks** come from [Film-Luts](https://github.com/YahiaAngelo/Film-Luts), which collects them from [G’MIC](https://gmic.eu). Other people may hold rights in them. See [SOURCE.md](src/looks/film-luts/SOURCE.md).

Film names are trademarks of their owners and only say which film a look imitates. This project has no connection with those companies.

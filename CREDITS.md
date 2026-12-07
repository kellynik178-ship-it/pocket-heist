# Credits

Pocket Heist is an original game. Nothing in the playable build is copied from another game, including Rob a Garden.

## Art

All sprites, tiles, icons, the favicon, and interface graphics are drawn in code (`src/render.ts`, `src/style.css`, `public/favicon.svg`). No downloaded images are used.

## Sound

All sound effects are synthesized in the browser with WebAudio (`src/audio.ts`). No audio files are shipped.

## Fonts

The page uses the operating-system fonts Trebuchet MS and Segoe UI, then a generic sans-serif. No font files are embedded.

## Third-party code

The game logic, rendering, and build are project source. Dependencies used only to develop and bundle it:

- [Vite](https://vite.dev/) (build tool)
- [TypeScript](https://www.typescriptlang.org/) (typecheck)
- [Playwright Core](https://playwright.dev/) (local headless checks, not part of the game download)

## CrazyGames SDK

The HTML page loads `https://sdk.crazygames.com/crazygames-sdk-v3.js` from CrazyGames. That script is not bundled into `dist/` and is the only runtime request outside the game files. If it fails to load, or the SDK environment is `disabled`, the game keeps running and stores progress in `localStorage`.

## Licence

Original code, art, and sound in this repository are released under the MIT License (see `LICENSE`).

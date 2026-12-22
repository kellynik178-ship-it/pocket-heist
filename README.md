# Pocket Heist

A raccoon slips out of a den, through a hall, and into the corner shop **Nibble Nook** to pocket snacks and trinkets while the night clerk's flashlight is pointed the other way. Carry the haul home, bank it on the chest, and spend the coins on sneakier paws. Then go again.

This is an original top-down heist. It is not a garden game and does not reuse another game's setting, characters, or levels.

## Play locally

```bash
npm install
npm test
npm run dev
```

Open the URL Vite prints (usually `http://127.0.0.1:5173`). Use a static server for the production build:

```bash
npm run build
npm run preview
```

`npm run build` typechecks, then writes a static site to `dist/` with relative asset paths. Zip the **contents** of `dist/` (so `index.html` is at the archive root) for CrazyGames. Do not open `index.html` from `file://`; ES modules need a server.

On a machine without Node, any static host can serve `dist/` as-is. GitHub Actions (`.github/workflows/build.yml`) runs the tests, rebuilds `dist/`, and deploys that folder to GitHub Pages on each push to `main`. The Vite `base` is `./`, so the page loads from a project-site subpath.

## Controls

| Desktop | Action |
| --- | --- |
| WASD or arrow keys | Move. Keys follow the physical WASD position, so AZERTY uses the same fingers. |
| E or Space | Hold to pocket loot. Press on the chest to bank, or on the board to open upgrades. |
| P | Pause |

On phones and tablets, CrazyGames `SDK.user.systemInfo.device.type` (`mobile` or `tablet`) shows a joystick and a Grab button. Desktop shows the keyboard hints and hides the joystick. The game does not look at `ontouchstart` or `maxTouchPoints`, because many laptops have touchscreens.

Outside CrazyGames (`environment` is not `crazygames`), add `?controls=touch` or `?controls=keys` to preview a layout. That query is ignored on CrazyGames.

## Loop

Scout the hall, grab what fits in your pockets, leave before the cone fills, and bank the coins in the den. Getting caught drops the current haul. With no spare slips left, you are sent home. Upgrades:

- **Sneak shoes** — move faster
- **Deep pockets** — more pockets
- **Soft paws** — shorter, narrower flashlight
- **Quick paws** — faster grabs
- **Spare slips** — extra chances after a catch

A **lucky coupon**, bought with coins, doubles the next banked haul. The same bonus is sometimes offered after a bank as an optional ad, a coin payment, or a skip. The watch and skip buttons match in size, font, and color. The offer is not shown on every bank, and a coupon is never stacked on an ad.

## CrazyGames SDK

The page loads `https://sdk.crazygames.com/crazygames-sdk-v3.js` and calls `CrazyGames.SDK.init()`. Every later call is skipped unless `SDK.environment` is `local` or `crazygames`. `disabled` (GitHub Pages, other hosts, a failed script, an ad blocker) still plays the full game.

- `loadingStart` / `loadingStop` wrap the moment the game becomes playable.
- `gameplayStart` / `gameplayStop` wrap real play: start, resume, and the revive after a slip. They stop for pause, the upgrade shop, the double-haul choice, and ads.
- `game.settings.muteAudio` forces silence and wins over the in-game sound button. Listeners follow later changes. `?muteAudio=true` mutes even when the SDK is absent.
- Progress uses `SDK.data` when that environment is active. If `data` throws, or the SDK is disabled, progress falls back to `localStorage`.
- Midgame ads run only on a break: after a bust, or after a bank that is not already offering a reward. Opening the upgrade shop, pause, mute, or any other menu never requests a midgame ad. Never while sneaking.
- Rewarded ads are optional, shown with a video icon, and can be skipped. If `adError` fires, the haul stays single and play continues. Audio mutes only inside `adStarted`, and unmutes on finish or error. Input is ignored while an ad is loading or playing.
- If the SDK never answers, the game resumes (about six seconds while an ad is still loading, longer only after one has started) so a blocked script cannot freeze the heist.

You land in the den already able to move. There is no title-screen click.

## CrazyGames submission checklist

- [ ] Upload a zip of the **contents** of `dist/` with `index.html` at the root.
- [ ] Initial download is the built folder size (see the release notes; it must stay under 20MB, and under CrazyGames' 50MB basic limit).
- [ ] In the portal, turn **Progress Save** on so `SDK.data` is enabled.
- [ ] Game is landscape, responsive, and readable at 800×450.
- [ ] No custom fullscreen button. No external links, ads, or cross-promo inside the game.
- [ ] English UI. Mute control present. Site mute (`muteAudio`) cannot be overridden.
- [ ] Desktop: keyboard. Mobile/tablet: joystick and Grab, chosen from SDK device type.
- [ ] `gameplayStart` fires when the den is playable, not behind a menu.
- [ ] `gameplayStop` covers pause, the upgrade shop, the reward choice, and ads. `gameplayStart` returns on resume and after a slip.
- [ ] Midgame only between heists. Rewarded double is optional, skippable with an equal button, also buyable with coins or a coupon, not offered every bank, and never chained.
- [ ] An ad error or an ad blocker does not grant the double and does not soft-lock.
- [ ] Test on `localhost` (SDK `local`, including `?muteAudio=true`) and on a non-CrazyGames host (SDK `disabled`).
- [ ] Preview in the CrazyGames QA tool before submitting.
- [ ] Confirm original art and sound in `CREDITS.md`. No unlicensed assets.

## Headless check

```bash
npm run build
npm run capture
```

`scripts/capture.mjs` serves `dist/`, drives Chrome, and writes screenshots plus a short gameplay video under `artifacts/`.

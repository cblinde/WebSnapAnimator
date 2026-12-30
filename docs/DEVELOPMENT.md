# Developer Guide

For everyone who wants to build, test, change or share Web Snap Animator. Version 0.21.0, as of 2026-12-30.

## 1. Requirements

| Tool | Version | Purpose |
| --- | --- | --- |
| Node.js | ≥ 20 (tested with 26.12.1) | Build, server, scripts, tests |
| npm | comes with Node (tested 12.2.0) | Dependencies |
| Chrome or Edge | current (tested Chrome 159) | Browser tests; for `test:e2e` without a download (`playwright-core` uses the local Chrome) |
| ffmpeg and ffprobe | on the `PATH` | Checks the exported videos (optional; without ffmpeg the browser tests keep running and the video checks are skipped) |

Everything is installed inside the project folder only (`node_modules/`, `dist/`, `logs/`, `release/`). No global npm packages, no browser download.

## 2. Quick start

```bash
npm install          # dependencies (package-lock.json, npm ci works too)
npm run build        # type check + Vite build to dist/
npm run serve -- --no-open   # mini web server on http://127.0.0.1:5173/
npm run serve:lan    # mini web server in LAN mode (phones in the same Wi-Fi)
npm test             # unit tests (Vitest)
npm run test:e2e     # browser tests (Playwright + Chrome + ffprobe)
npm run release      # release zip in release/
```

Alternative: `node scripts/setup.mjs` checks Node, installs when needed, builds when needed and writes to `logs/install.log`. The `.cmd` files in the project folder call this script.

| npm script | File | Purpose |
| --- | --- | --- |
| `dev` | Vite | Development server with hot reload on `127.0.0.1:5173` (development only) |
| `typecheck` | `tsc --noEmit` | Type check |
| `build` | `tsc --noEmit && vite build` | Type check + production build to `dist/` (sources without source maps, target ES2022) |
| `preview` | Vite | Show the built app through Vite |
| `serve` | `server/serve.mjs` | Mini web server for `dist/` (options: `--port=`, `--dir=`, `--no-open`, `--lan`, `--host=<addr>`, `--help`) |
| `serve:lan` | `server/serve.mjs --lan` | like `serve`, but on all interfaces (for phones in the Wi-Fi), without opening a browser |
| `test` | Vitest | Unit tests in `tests/unit/**/*.test.ts` |
| `test:e2e` | `tests/e2e/run-e2e.mjs` | Browser tests incl. export checks, writes `tests/e2e/artifacts/` |
| `release` | `scripts/build-release.mjs` | Release zip |

## 3. Project structure

```
index.html                  markup, templates for export controls, license dialog, meta data
package.json                scripts, dependencies, license, author
package-lock.json           exactly pinned versions (lockfileVersion 3)
tsconfig.json               strict, noUnusedLocals/-Parameters, ES2022, DOM
vite.config.ts              base './', server 127.0.0.1, Vitest include
Web-Snap-Animator.cmd     one click: setup when needed, then server + browser
Phone.cmd                   one click for the phone: setup when needed, then server with --lan
Install.cmd / Start.cmd     install only / start only
LICENSE                     MIT license of the app
THIRD_PARTY_NOTICES.md      third-party notices (repository)
licenses/                   license texts three.js (MIT), mediabunny (MPL-2.0)
public/licenses/            the same texts + app license + notices, copied to dist/licenses/
public/manifest.webmanifest PWA manifest (name, icons, standalone, theme #0f0f13)
public/icons/               icon-192.png, icon-512.png, apple-touch-icon.png (made by scripts/make-icons.ps1)
server/serve.mjs            mini web server (Node, no dependencies; default 127.0.0.1, --lan = all interfaces)
scripts/setup.mjs           installer logic (checks Node, installs, builds, logs)
scripts/make-icons.ps1      draws the app icons with System.Drawing (PowerShell, one-off, result is included)
scripts/build-release.mjs   zip creation through a staging folder
src/                        source code (see ARCHITECTURE.md)
tests/unit/                 unit tests (Vitest)
tests/fixtures/             make-fixtures.mjs (generates the test images with ffmpeg; images are not in Git)
tests/e2e/run-e2e.mjs       browser end-to-end test
tests/e2e/artifacts/        screenshots, videos, logs, report.json (not in Git/zip)
docs/                       documentation (this folder)
dist/                       build result (not in Git; included in the release zip)
release/                    release zips (not in Git)
logs/                       setup log (not in Git/zip)
```

## 4. Conventions

- **Language:** UI texts, user-facing error messages, documentation and docs prose are English. Code identifiers and code comments are English too.
- **Headers:** Every `.ts`, `.mjs` and `.js` file starts with `// SPDX-License-Identifier: MIT` (after a shebang, if any). `index.html` has a matching comment.
- **Formatting:** 2 spaces, single quotes, semicolon at line end, `type` imports where possible, `import type` for pure types. No Prettier/ESLint in the project; `tsc` with `strict`, `noUnusedLocals` and `noUnusedParameters` is the gatekeeper.
- **No external runtime assets:** no CDN references, no web fonts, no images from the network. Everything the app needs at runtime is in the bundle or in `public/`.
- **Dependencies:** only `three` and `mediabunny` at runtime. New runtime dependencies need an entry in `src/licensing.ts`, `THIRD_PARTY_NOTICES.md`, `licenses/`, `public/licenses/` and `docs/LICENSES.md`.
- **State:** The view changes state only through `AppController` methods and updates itself through `sync(scopes)`. The scene gets finished data (`setCards`, `setLayout`, `setCamera`, `setBackdrop`).
- **Export wording:** Summary, hint, warnings and file name come from `ExportPlan` (`src/export/capabilities.ts`), not from the view.
- **Determinism:** Randomness only through `mulberry32`/`hashSeed` with a seed. No `Math.random()` in scene, layout, camera or frames (only “Shuffle” and “Reroll” in the UI use `Math.random`).
- **Keep docs current:** Changes to behaviour, operation, export or tests belong in the same change as `README.md`, the matching file in `docs/` and `docs/TEST_REPORT.md`.

## 5. Typical change workflow

1. `npm install` (if needed), `npm test` as the starting point.
2. Implement the change. For a new parameter: `src/types.ts` (type + default value), control in `index.html` with `data-setting="group.key"`, a formatter in `src/ui/ui.ts` (`OUTPUT_FORMATTERS`) if needed, behaviour in `src/app.ts`/`sceneManager.ts`.
3. `npm run build` (type check + build).
4. `npm test` and, for UI/export/scene changes, `npm run test:e2e`.
5. Update docs and `docs/TEST_REPORT.md`.
6. Bump the version (see section 8), run `npm run release` for a new zip, then commit in Git.

### Adding a new parameter (example `camera.foo`)

1. `src/types.ts`: field in `CameraSettings` and default value in `DEFAULT_SETTINGS.camera`.
2. `src/scene/cameraRig.ts` (or `sceneManager.ts`): use the value.
3. `index.html`: control, e.g.
   `<label class="field"><span>Foo</span><input type="range" data-setting="camera.foo" min="0" max="1" step="0.01" /><output data-output="camera.foo"></output></label>`
4. `src/ui/ui.ts`: if it is a number with a unit, add an entry in `OUTPUT_FORMATTERS`; if the change needs a rebuild, handle it in the `switch` of `setSetting`.
5. Extend `tests/unit/…` and, if needed, `tests/e2e/run-e2e.mjs`; update `docs/USER_GUIDE.md` and `docs/ARCHITECTURE.md`.

### Adding an export profile

See [EXPORT.md](EXPORT.md), section 11.

### Test images

`tests/fixtures/make-fixtures.mjs` creates the test images with ffmpeg: JPEG landscape (`photo_landscape_01.jpg`, `photo_landscape_07.jpg`), JPEG portrait (`photo_portrait_02.jpg`), PNG square (`photo_square_03.png`), WebP landscape (`photo_wide_04.webp`), WebP portrait (`photo_portrait_05.webp`), AVIF landscape (`photo_avif_06.avif`) and the background image `bg_sky.jpg`. There is also `not_an_image.txt` as an invalid file. The images are not in Git: the browser test runs the generator automatically when files are missing. Run `node tests/fixtures/make-fixtures.mjs` to create them by hand (ffmpeg is required). The file list for the file input is in `tests/e2e/run-e2e.mjs` (`fixtureFiles`); `requiredFixtures` at the top of the script lists the files the test needs. Add new fixtures there and adjust the expected photo counts in the tests.

## 6. Tests

### Unit tests (`npm test`, Vitest, Node environment)

9 files, 75 tests:

| File | Tests | Checks |
| --- | --- | --- |
| `math.test.ts` | 3 | PRNG determinism, seed hashing, math helpers |
| `layoutEngine.test.ts` | 10 | Seed determinism, card counts, tunnel period, clearance, overlap, tilt/scale |
| `nonOverlap.test.ts` | 3 | No card intersections in any of the 12 modes: oriented bounding boxes (SAT) with mixed aspects, extreme spread/spacing/scale/tilt/view settings, 14/40/120 cards, tunnel spacing 0.5–3.4 and tilt 0–89° |
| `cameraRig.test.ts` | 9 | Seamless loop, flight direction, clearance, sway/roll, fade, 0 photos without NaN, ellipse sway with constant speed and calm heading, speed factor (flight speed, half time = half path, loop seamless after duration ÷ speed) |
| `motionModes.test.ts` | 21 | Motion modes (rain, pile, orbit, carousel, bloom, wave, warp, flipbook, vortex, ferris, drift): mode flags and loop flag, determinism with 0 and 200 cards, rain falls/fades/wraps, pile top view with sequential landing and stacking, orbit circle with cards turning their front to the camera, carousel turn and tiers with cards facing the camera, bloom gathers/bursts/wraps with fixed camera and fronts towards the camera, cards fade out inside the gather radius, single photo bursts smaller and stays opaque, flipbook pages are hinged at the bottom/top edge, wave grid/bob/opacity/fixed camera, warp rush/fade/seamless loop, flipbook dense scan (a page always on screen, at least one not edge-on), card 0 upright at the start, flip up/hold/flip away, overlapping handover, order of slots, single photo, vortex rise in a funnel, narrow bottom / wide top, edge fade, spiralling cards facing the camera, ferris wheels turning with upright cards, quarter turn, opposite neighbours, more wheels with more photos, drift around home spots, amplitudes, opaque, fixed camera, speed factor; framing follows the view (portrait and square move the camera back, orbit circle grows, rain/warp lanes narrow; the FOV does not move camera or layout but zooms the view), narrow formats spread the cards up and down (tunnel corridor, wave grid, clouds, bloom ball); orbit, carousel and bloom always show card fronts for 1, 2, 3 and 7 photos; distance fade off in the motion modes (no transparency when cards overlap); slider table (inactive sliders per motion mode, every slider active in the tunnel); hidden sliders are inert (changing a hidden layout or camera slider leaves camera pose, sway range, fade range, layout and card poses unchanged, while Gentle sway does change them) |
| `atlas.test.ts` | 4 | Single card, 250 mixed cards without overlap, 1/200 case, error when a card is too big |
| `frameGenerator.test.ts` | 3 | Captions, texture edge length, cache key |
| `capabilities.test.ts` | 17 | Profile choice, alpha/matte decision, hint levels, texts, MediaRecorder opaque, blocking, bitrate, estimated file size, file name, speed factor in the export plan (duration ÷ speed) |
| `licensing.test.ts` | 5 | License data matches `package.json` and `package-lock.json`, runtime licenses and texts are named |

Unit tests must not need browser APIs (except pure types). That is why `tests/unit` has no `node:fs` imports (the type check only knows `vite/client`); the browser test does the file and HTTP checks of the license texts.

### Browser tests (`npm run test:e2e`)

`tests/e2e/run-e2e.mjs` (Playwright-core, no test runner dependency):

- starts `server/serve.mjs` on port 5199 (`E2E_PORT` overridable), finds Chrome/Edge (`CHROME_PATH` overridable),
- opens the built app at 1440×900, loads fixtures through the real file input, drag & drop and `addPhotoFiles`,
- also starts `server/serve.mjs --lan` on port 5205 (`E2E_LAN_PORT` overridable) and checks the output, manifest/icon delivery and path protection,
- opens the app a second time in a phone context (390×844, `isMobile`, `hasTouch`, `deviceScaleFactor: 2`) and checks the drawer/backdrop, touch sizes, manifest, touch operation (upload, sort with ↑, frame switch, export in portrait),
- checks 40 cases (list in `docs/TEST_REPORT.md`), among them seven real exports (five on the desktop, one in the phone context, one 4-second alpha export with a hidden tab), the eleven motion modes (rain, pile, orbit, carousel, bloom, wave, warp, flipbook, vortex, ferris, drift: movement, seamless wrap, non-empty frame, own fade edges; dense scan over the loop incl. t = 0 in the front-facing modes; one-photo check; portrait and square framing: all card centres inside the frame; inactive sliders hidden per mode and all visible again in tunnel), card backs (white, same photo, another photo; pixel probe from the front and the back), video formats (portrait, square, landscape: plan, labels, preview shape, and a real 720×1280 portrait export), cancel, 217 photos, license dialog and keyboard, estimated file size, panel synchronisation and tab hint, speed factor, upright background image (pixel check, test image via ffmpeg), working parallax, and the reset of all settings to their defaults,
- validates exports with `ffprobe` (codec, size, frames, duration, tags) and `ffmpeg` (full decoding, alpha plane, corner colours),
- writes screenshots, videos, `e2e.log` and `report.json` to `tests/e2e/artifacts/` (not in Git/zip),
- ends with exit code 0 or 1 and prints a summary.

Tips for stable tests:

- **Download:** Always register `page.waitForEvent('download')` **before** the click on “Start export”. Small exports otherwise finish before the listener is ready.
- **Wait instead of sleeping:** Wait for states (`page.waitForFunction` on `controller` fields), not for fixed delays. The project runs headless with software WebGL (SwiftShader), so timings vary.
- **Console errors:** The test fails on every unexpected `console.error` or `pageerror` and on every request to a foreign address.
- **Drawer (mobile):** After tapping ☰, the slide-in animation takes about 0.2 s. Wait for states (`!panel-collapsed` **and** width > 280), otherwise you measure in the middle of the animation.
- **Hidden tab:** `document.hidden` is read-only. Tests Export 7/8 replace it with `Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })`, fire `visibilitychange` and set it back to `false` at the end. This checks the UI deterministically without real browser throttling.
- **LAN test:** Some environments (e.g. sandboxed terminals) force a loopback preload for Node through `NODE_OPTIONS`; then the LAN address is not reachable from outside. In that case the test treats it as an environment limit (note in the log) but still checks the output, manifest/icons and path protection through `127.0.0.1`. On a normal machine the access through the LAN address is checked too.
- **Failed tests:** The script keeps running and lists all errors at the end. Single tests can be temporarily disabled with a condition in the script; a small separate Playwright script against `npm run serve` is better.
- **Artifacts:** `report.json` holds name, duration, result and error message per test, plus `stressInfo` (217-photo run).

## 7. Debugging

- `window.__polaroidApp` (console): `controller`, `ui`. Useful: `controller.settings`, `controller.layout`, `controller.frames.length`, `controller.getPlan()`, `controller.scene.getStats()`, `controller.scene.getCardCount()`, `controller.scene.getMeshCount()`, `controller.scene.getAtlasTextureCount()`, `controller.caps`.
- `controller.scene.rig.getPose(t)` returns position, look target and roll at a given time.
- The stage is a normal canvas with `preserveDrawingBuffer: true`; `#gl.toDataURL()` or a screenshot in the DevTools shows the current frame.
- **Finding a memory leak:** Compare `scene.getStats()` before and after an action. `geometriesDisposed`/`materialsDisposed`/`texturesDisposed` must rise, `getAtlasTextureCount()` must not grow.
- **Black or missing cards:** Check whether `controller.frames.length === controller.photos.length` and `controller.busyFrames === false`.
- **Hanging export:** Check the console for errors; `controller.cancelExport()` triggers the cancel. The export runs in the page, not in a worker.
- **Reset settings:** `controller.resetSettings()` (button `#btn-reset-settings`) replaces `settings` with a deep copy of `DEFAULT_SETTINGS`, keeps photos and the background image, is ignored during an export and shows the toast “Settings reset to defaults.”.

## 8. Build and release

```bash
npm run build      # must pass without errors
npm test           # 75/75
npm run test:e2e   # 40/40, with ffprobe
npm run release    # release/Web-Snap-Animator-0.21.zip
```

`scripts/build-release.mjs`:

1. checks that `dist/index.html`, `README.md`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, `Phone.cmd`, `dist/manifest.webmanifest`, `dist/icons/icon-192.png` and the three license texts in `dist/licenses/` exist,
2. copies to a staging folder `<Temp>/web-snap-animator-release-…/Web-Snap-Animator-0.19/`:
   `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `README.md`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, the four `.cmd` files (`Web-Snap-Animator.cmd`, `Phone.cmd`, `Install.cmd`, `Start.cmd`), `src/`, `public/` (incl. manifest and icons), `licenses/`, `server/`, `scripts/`, `docs/`, `dist/`, `tests/unit`, `tests/e2e/run-e2e.mjs`, `tests/fixtures/make-fixtures.mjs` (without generated test images),
3. writes `VERSION` (name, version, build time),
4. packs with PowerShell `Compress-Archive` (Windows) or `zip` (POSIX) to `release/Web-Snap-Animator-0.21.zip` and deletes the staging folder.

Not in the zip: `node_modules/`, `release/`, `logs/`, `tests/e2e/artifacts/`.

**Checking the zip (after every release):** Unpack the zip into a temp folder, start `node server/serve.mjs --port=5183 --no-open` from there, fetch `/` and one asset, fetch `/licenses/LICENSE.txt`, optionally run a short browser smoke test (load two photos, HD export). The procedure is described in `docs/TEST_REPORT.md`, section 8.

**Bumping the version – required after every change:** After every change to the app, bump the version and save a new release zip; older zips in `release/` stay.

1. Set `package.json` and `package-lock.json` (`version`, first two entries), `src/version.ts` (`APP_VERSION`), `index.html` (comment and version badge) and the docs (version, zip name, `docs/TEST_REPORT.md`) to the new version. The zip name is built from the first two number parts: `0.21.0` → `release/Web-Snap-Animator-0.21.zip`.
2. Run `npm run build`, `npm test`, `npm run test:e2e` (browser test 1 checks the version badge) and `npm run release`.
3. Check the zip (see above), add numbers in `docs/TEST_REPORT.md` (size, files, date) if needed, and build the zip again.

**Git:** The source code is published on GitHub: https://github.com/cblinde/WebSnapAnimator (`origin`). Ignored are `node_modules/`, `dist/`, `release/`, `logs/`, `tests/e2e/artifacts/`, `*.log`, `.freebuff/` and the generated test images in `tests/fixtures/`. After every change: bump the version, build the release zip, then commit (e.g. `git add -A && git commit -m "…"`) and push.

## 9. Mini web server (`server/serve.mjs`)

- Options: `--port=5173`, `--dir=dist`, `--no-open`, `--lan`, `--host=<addr>`, `--help`.
- Binds only to `127.0.0.1` by default; with `--lan` to `0.0.0.0` (all interfaces), with `--host=<addr>` to a fixed address. If the port is taken, it tries up to 20 following ports.
- In LAN mode it lists all IPv4 addresses of the computer (without loopback) as `Phone:  http://<ip>:<port>/   (open on a phone in the same Wi-Fi)` and mentions the possible Windows firewall prompt. File delivery stays the same (only `dist/`, only GET/HEAD, path protection).
- Resolves `/` and folders to `index.html`, serves files from `dist/` with a MIME table (among others `.txt` as `text/plain; charset=utf-8` for the license texts, `.webmanifest` as `application/manifest+json; charset=utf-8`), `no-cache` only for HTML, otherwise `public, max-age=3600`.
- Unknown paths without a file extension fall back to `index.html` (SPA), missing files with an extension return 404, path breakouts outside `dist/` return 403/404, methods other than GET/HEAD return 405.
- Sets `X-Content-Type-Options: nosniff`.
- Console output is English: `Web Snap Animator – mini web server`, `URL:`, `Phone:`, `Note:`, `Folder:`, `Press Ctrl+C to stop`.

## 10. Common development problems

| Problem | Solution |
| --- | --- |
| `tsc` reports missing Node types in `tests/unit` | `tests/unit` runs in Node, but without `@types/node`. Either test without Node imports (preferred) or add `@types/node` as a dev dependency and extend `"types"` in `tsconfig.json`. |
| `test:e2e` finds no Chrome | Set `CHROME_PATH` to `chrome.exe`/`msedge.exe`. |
| `test:e2e` fails on video checks | Install ffmpeg/ffprobe and put them on the `PATH`; a version with a VP9 decoder is needed (standard builds have it). |
| `test:e2e` port is taken | `E2E_PORT=5201 npm run test:e2e` (Git Bash) or `set E2E_PORT=5201` (cmd). |
| Download test fails at random | Register the listener before the click, see section 6. |
| `release` stops with “… is missing” | Run `npm run build` first; the license texts in `public/licenses/` must exist. |
| Vite dev server shows 404 for `./licenses/…` | Files are in `public/licenses/`; Vite serves `public/` under `/`. Use the path `./licenses/...`, not `../licenses/`. |
| After `npm update`, `licensing.test.ts` fails | Match the versions in `src/licensing.ts` to `package-lock.json` (and update doc entries if licenses change). |
| Phone cannot reach the server | Same Wi-Fi, allow the firewall prompt for Node.js, take the address from the `Phone:` line. In the test: the LAN test is tolerated in environments with a loopback preload (`NODE_OPTIONS`). |
| Regenerate icons | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/make-icons.ps1` (writes `public/icons/*.png`); then `npm run build`. |

## 11. Publishing and sharing

- The zip contains the finished build (`dist/`) and the license texts (`LICENSE`, `THIRD_PARTY_NOTICES.md`, `licenses/`, `dist/licenses/`). Anyone who shares the app must pass these files on (MIT: copyright and permission text; MPL-2.0: license text and source-code note for mediabunny).
- The build contains no credentials, no telemetry and no environment variables.
- The source code is in a Git repository with the remote `origin` → https://github.com/cblinde/WebSnapAnimator. `.gitignore` excludes `node_modules/`, `dist/`, `logs/`, `release/`, `tests/e2e/artifacts/`, `*.log`, `.freebuff/` and the generated test images in `tests/fixtures/`.
- The release zips in `release/` are not committed (ignored by `.gitignore`); they are saved locally with each version.

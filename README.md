# Web Snap Animator – v0.25.0

Web Snap Animator is a client-side 3D web app that turns photos into framed photo cards and animates them in space. It started as a photo tunnel with a slow camera flight, and it now has twelve modes: the *Endless tunnel* and eleven motion modes – *Rain*, *Pile*, *Orbit*, *Carousel*, *Bloom*, *Wave*, *Warp*, *Flipbook*, *Vortex*, *Ferris wheel* and *Drift*. All parameters can be edited live, and the result can be exported as a video in **HD, Full HD or 4K** – optionally with a **real alpha channel** (transparency).

## ▶ Open Web Snap Animator

### **[https://github.com/cblinde/WebSnapAnimator](https://github.com/cblinde/WebSnapAnimator)**

**Platform:** Web Snap Animator was originally built for Windows – the one-click start scripts (`Web-Snap-Animator.cmd`, `Phone.cmd`, `Install.cmd`, `Start.cmd`) are Windows batch files. The client can be any web-capable device with a modern browser: Windows PC, Mac or Linux computer, Android phone, iPhone, iPad or tablet. The bundled mini web server is plain Node.js, so on other systems `npm install`, `npm run build` and `npm run serve` do the same.

**Fully client-side and private:** the app is a complete client-side application. It runs in the browser tab, has no backend and loads no external files at runtime. Photos are decoded, drawn and encoded only on your device. **No images are uploaded to the web**, and **no metadata of the images** (for example EXIF data or GPS position) is sent anywhere. The only network connection is to the local mini web server that delivers the app files – on `127.0.0.1` or, in phone mode, in your own Wi-Fi. Installation happens only inside the project folder.

**On the phone:** `Phone.cmd` starts the server in Wi-Fi mode. Open the shown address `http://<IP>:5173/` in the phone browser (same Wi-Fi). The interface is adapted for touch (panel as a drawer, large buttons, portrait). Details: [Option C](#option-c--on-the-phone-same-wi-fi) and [User guide, chapter 8](docs/USER_GUIDE.md#8-on-the-phone).

**License:** MIT (see [LICENSE](LICENSE)) · Runtime libraries: three.js (MIT), mediabunny (MPL-2.0) · Third-party notices: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

## Documentation

| Document | Content |
| --- | --- |
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | Interface, every slider, export in practice, recipes, troubleshooting |
| [docs/EXPORT.md](docs/EXPORT.md) | Export engines, profiles, alpha rules, bitrate, browser compatibility, measurements |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Modules, data flow, algorithms, memory management, extension points |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Building, testing, debugging, release zip, conventions |
| [docs/LICENSES.md](docs/LICENSES.md) | Licenses, obligations and where they are met |
| [docs/REVIEW.md](docs/REVIEW.md) | Independent review, findings fixed, open design debt |
| [docs/TEST_REPORT.md](docs/TEST_REPORT.md) | All test runs, measurements, artifacts, limits |
| [docs/README.md](docs/README.md) | Overview of the documentation |

---

## 1. Quick start

Requirements: **Node.js ≥ 20** (tested with 26.12.1) and a modern browser (tested with **Chrome 159**; Edge works the same way). The export uses WebCodecs; the export dialog checks the codecs of the current browser and shows the result.

### Option A – Release zip (one click)

The release zip is not part of the Git repository. Build it locally with `npm run release` (see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md), section 8) or use Option B in the project folder.

1. Unpack `release/Web-Snap-Animator-0.25.zip`.
2. **Double-click `Web-Snap-Animator.cmd`.**
   - The finished build is already in `dist/` → only the bundled mini web server starts and the browser opens.
   - `npm install` is **not** needed for this.
3. The browser opens `http://127.0.0.1:5173/` (if the port is in use, the server automatically takes the next free one).

### Option B – In the project folder

| File / command | Effect |
| --- | --- |
| `Web-Snap-Animator.cmd` | One click: installs/builds only if `dist/` is missing, then starts the server and opens the browser |
| `Phone.cmd` | One click for the phone: like above, but with `--lan` (server reachable on the Wi-Fi) |
| `Install.cmd` | Installs dependencies (in `./node_modules`) and rebuilds `dist/`; options: `--force`, `--rebuild`; log in `logs/install.log` |
| `Start.cmd` | Starts only the server (builds first if `dist/` is missing) |
| `npm install` → `npm run build` → `npm run serve` | Manual route |
| `npm run serve -- --port=5180 --no-open` | Server options: `--port`, `--no-open`, `--dir`, `--lan`, `--host=<addr>` |
| `npm run serve:lan` | Server in LAN mode (like `Phone.cmd`, without opening the browser) |
| `npm run dev` | Vite development server with hot reload (development only) |

The mini web server (`server/serve.mjs`, no dependencies) binds to `127.0.0.1` only by default, serves `dist/` with correct MIME types, blocks path traversal and falls back to `index.html` for unknown routes without a file extension. With `--lan` (or `--host=0.0.0.0`) it listens on all interfaces and prints the Wi-Fi addresses; files still come only from `dist/` (GET/HEAD only).

### Option C – On the phone (same Wi-Fi)

1. **Double-click `Phone.cmd`** (builds if needed, starts the server with `--lan`).
2. The window shows e.g. `Phone:  http://192.168.1.23:5173/   (open on a phone in the same Wi-Fi)`.
3. Open this address in the phone browser – phone and computer must be on the **same Wi-Fi**.
4. On first start Windows may ask for a **firewall permission for Node.js** → “Allow” (private networks). Without it the page is not reachable from the phone.
5. On the phone: ☰ opens the settings as a drawer (tap outside to close it). “Add to Home screen” (Chrome: ⋮, Safari: Share) creates an icon; the app then starts full screen, but still needs the running server.

**Important – export on the phone:** Over `http://<LAN-IP>` the page is not a “secure context”; browsers do not offer WebCodecs there. The export then automatically uses the **MediaRecorder fallback** (real time, **opaque** with the replacement colour). Real alpha export (WebM VP9) remains available on the computer itself (`http://127.0.0.1:5173/`) and over HTTPS. The export dialog shows this in the codec check.

---

## 2. Using the app

- **Photos:** drag & drop onto the window or use “Add photos” (JPEG, PNG, WebP, AVIF; up to 400 photos).
- **Order:** drag a photo row, ↑/↓ buttons, “Shuffle”, “Reverse”; ✕ removes a photo.
- **Background:** “Choose image” sets a cover backdrop (full frame, no distortion, parallax slider). Without a background image the scene is **really transparent** – visible as a checkerboard in the preview. The image is shown upright; “Parallax” moves it against the camera's sideways drift.
- **Photo frame:** its own “Frames on” switch. Off = borderless card with the original aspect ratio; disabled sliders are greyed out.
- **Reset:** the “Reset” section at the bottom of the panel has the button “Reset settings to defaults”. It puts every slider and option back to its default (camera, layout including seed, background parallax, frame, appearance, export). Photos and the background image stay. The button is disabled while an export runs. The toast confirms: “Settings reset to defaults.”
- **Transport:** play/pause, timeline slider (scrubbing), loop switch.
- **Keyboard:** `Space` = play/pause (only when no button or field has focus) · `←`/`→` = 0.25 s back/forward · `L` = loop · `F` = frames on/off.
- **Panel:** show/hide with ☰ at the top right; the stage gets bigger and the renderer adapts. On narrow screens (≤ 920 px, phone) the panel is a drawer that slides in from the right and starts collapsed.
- **On the phone (touch):** buttons and sliders are larger, input fields use 16 px text (no iOS zoom), dialogs fill the screen. Photos come from “Select photos” via gallery or camera. Drag-to-sort works with a mouse only – on the phone use the ↑/↓ buttons in the photo list. Keyboard shortcuts do not apply.
- **License & Credits:** the link in the panel footer and on the start screen opens a dialog with the app license, the libraries and links to the license texts (`./licenses/`).
- **Language:** the interface, console messages, tests and documentation are in English.

All sliders with range, default value and effect: [docs/USER_GUIDE.md](docs/USER_GUIDE.md).

### Parameters in the panel

| Group | Parameters |
| --- | --- |
| Photo frame | Frames on/off, border width (0.3–2.5), paper color, caption (Off / Number `#01` / File name), gloss (0–1, also lowers the material roughness), back side (hidden / white paper / same photo / another photo) |
| Spatial layout | Seed + “Reroll”, mode (Endless tunnel / Rain / Pile / Orbit / Carousel / Bloom / Wave / Warp / Flipbook / Vortex / Ferris wheel / Drift), spread X/Y, depth spacing, tilt, scale min/max |
| Camera | Duration (4–60 s), speed (0.25–8×), field of view (FOV), gentle sway, roll, look-ahead, fade on/off + fade strength |
| Appearance | ACES tone mapping on/off, exposure |
| Export | Resolution, format (landscape 16:9 / portrait 9:16 / square 1:1), FPS, codec/container, alpha mode, replacement background |
| Reset | “Reset settings to defaults” (all settings back to default; photos and background image stay) |

---

## 3. Video export

The export dialog always shows the **export plan** (resolution, FPS, frames, duration, profile, alpha/opaque, bitrate and **estimated file size**), a **hint** (“Transparency on”, info, warning or error), **warnings** and the **codec check** of the current browser. During the export there is a progress bar, frame counter, ETA and a cancel button; when it finishes the download starts automatically.

**For long exports:** the estimated file size (bitrate × duration) is in the plan and in the panel line before the start. While the export runs, the panel line shows the same progress as the dialog (percent, frame, ETA); the export settings are locked then. If the browser tab is hidden, the dialog shows a hint: the WebCodecs export keeps running, real-time capture via MediaRecorder may stutter (warning). After the end the panel line shows “Last export: file name · size · time” until the plan changes.

| Resolution | Landscape 16:9 | Portrait 9:16 | Square 1:1 | FPS |
| --- | --- | --- | --- | --- |
| HD | 1280×720 | 720×1280 | 720×720 | 24 / 30 / 60 |
| Full HD | 1920×1080 | 1080×1920 | 1080×1080 | 24 / 30 / 60 |
| 4K | 3840×2160 | 2160×3840 | 2160×2160 | 24 / 30 / 60 |

The **format** sets the shape of the video and of the preview: the preview box is fitted into the free stage area with the chosen aspect ratio and centred. The export uses exactly the pixel size from the table above.

| Profile | Container | Codec | Alpha | Engine |
| --- | --- | --- | --- | --- |
| WebM · VP9 | `.webm` | VP9 | **yes** | WebCodecs + muxer (mediabunny) |
| WebM · VP8 | `.webm` | VP8 | **yes** | WebCodecs + muxer |
| WebM · AV1 | `.webm` | AV1 | no | WebCodecs + muxer |
| MP4 · H.264 / AVC | `.mp4` | H.264 | no | WebCodecs + muxer |
| MP4 · AV1 | `.mp4` | AV1 | no | WebCodecs + muxer |
| MediaRecorder | `.webm`/`.mp4` | what the browser supports | no (always matte) | MediaRecorder (real-time fallback) |

**Default:** **MP4 · H.264 / AVC** (`.mp4`). It plays in every common player and in social apps. MP4 has no alpha channel. For transparency switch the profile to **WebM · VP9** – with the default alpha mode “Automatic” the export then gets a real alpha channel.

**Automatic profile choice (`Automatic`):**
- No background image + alpha mode “Automatic” → first supported profile with alpha (usually WebM VP9).
- Otherwise → first supported profile without alpha (usually MP4 H.264).

**Alpha behaviour (never silent black):**
- No background image + alpha mode “Automatic” + profile can do alpha → video with a real alpha channel (file name ends in `_alpha.webm`).
- No background image + profile cannot do alpha (e.g. MP4 H.264, AV1, MediaRecorder) or alpha mode “Opaque” → clear hint and video on the selectable **replacement background** (default `#101014`).
- With a background image → opaque (the backdrop is part of the scene).

**WebCodecs path (primary):** deterministic frame stepping `t = frameIndex / fps`, no dropped-frame risk. For the export the renderer is temporarily resized to the target resolution with `devicePixelRatio = 1`; every frame is rendered, captured as a `VideoFrame` and passed to the encoder (`keyFrame` every 2 s). Between frames the exporter yields the main thread (MessageChannel yield, regularly an extra paint tick), so the interface stays usable at 4K. Afterwards the preview size, pixel ratio and transparency state are restored.

**Why a muxer is needed:** Chrome always rejects `alpha: 'keep'` in the WebCodecs `VideoEncoder`. For VP8/VP9 in WebM the library **mediabunny** therefore encodes the alpha channel as a second VP9/VP8 stream and writes it into the container as WebM `BlockAdditional` data with `AlphaMode = 1`. (Verified with ffmpeg: `TAG:alpha_mode=1`, alpha plane with transparent and opaque pixels.)

**MediaRecorder fallback:** `canvas.captureStream(fps)` + `MediaRecorder` in real time (duration ≈ video length). At 4K frames may be dropped; the tab must stay visible. The app always plans MediaRecorder as **opaque** (replacement colour), because alpha there depends on the browser (Chromium keeps canvas alpha, others do not) and cannot be guaranteed. The export dialog says this clearly.

**Bitrate (guide value):** `clamp(width × height × FPS × 0.16, 4 Mbit/s, 80 Mbit/s)`, H.264 ×1.25, AV1 ×0.70. Examples: 720p30 ≈ 4.4 Mbit/s, 1080p30 ≈ 10 Mbit/s, 4K30 ≈ 40 Mbit/s.

Video length is the **flight duration** = camera duration ÷ speed. Example: duration 14 s, speed 2× → 7 s video with 210 frames at 30 fps.

More details, decision table and measurements: [docs/EXPORT.md](docs/EXPORT.md).

---

## 4. Project structure

```
websnapanimator/
├─ index.html                  Markup, export templates, license dialog, meta data
├─ package.json / package-lock.json
├─ tsconfig.json / vite.config.ts
├─ LICENSE                     MIT license of the app
├─ THIRD_PARTY_NOTICES.md      Third-party notices
├─ licenses/                   License texts three.js (MIT), mediabunny (MPL-2.0)
├─ public/licenses/            Copies + app license + notices → copied to dist/licenses/
├─ public/manifest.webmanifest PWA manifest (name, icons, standalone, theme colors)
├─ public/icons/               icon-192.png, icon-512.png, apple-touch-icon.png
├─ Web-Snap-Animator.cmd     One-click start (install only if needed)
├─ Phone.cmd                   One click for the phone: server in LAN mode (--lan)
├─ Install.cmd / Start.cmd
├─ server/serve.mjs            Mini web server (Node, no dependencies; default 127.0.0.1, with --lan on the Wi-Fi)
├─ scripts/
│  ├─ setup.mjs                Installer: Node check, npm ci, build, log in logs/install.log
│  ├─ make-icons.ps1           creates the app icons in public/icons/ (PowerShell, one-off)
│  └─ build-release.mjs        creates release/Web-Snap-Animator-0.25.zip
├─ src/
│  ├─ main.ts                  Bootstrap, single rAF loop
│  ├─ app.ts                   AppController: state, upload, frame pipeline, playback, export, settings reset
│  ├─ types.ts                 Settings, limits, defaults, flightDuration(), travelSpeed()
│  ├─ version.ts / styles.css
│  ├─ licensing.ts             License data for the in-app dialog
│  ├─ photo/
│  │  ├─ frameGenerator.ts     Canvas 2D photo frames (aspect ratio, caption, paper, gloss)
│  │  └─ atlas.ts              Shelf packer for texture atlas pages + UV rectangles
│  ├─ scene/
│  │  ├─ layoutEngine.ts       seedable 3D distribution (tunnel) + overlap damping
│  │  ├─ motion.ts             motion modes: rain, pile, orbit, carousel, bloom, wave, warp, flipbook, vortex, ferris, drift (card poses, phases, camera extents, aspect-aware framing)
│  │  ├─ cameraRig.ts          analytic flight path (ellipse sway, constant speed), look-ahead, roll, fade range, speed factor, motion-mode cameras
│  │  └─ sceneManager.ts       Three.js scene, lights, cards, loop copies, backdrop (upright, parallax), renderAt(t)
│  ├─ export/
│  │  ├─ capabilities.ts       Profiles, codec check, export plan incl. all texts
│  │  └─ videoExporter.ts      WebCodecs+mediabunny, MediaRecorder fallback, progress/cancel
│  ├─ ui/
│  │  ├─ ui.ts                 Bindings, photo list, dialog, progress, keyboard, drawer panel (mobile)
│  │  └─ licenseDialog.ts      “License & Credits” dialog
│  └─ util/math.ts · util/async.ts
├─ tests/
│  ├─ unit/                    75 Vitest tests (9 files, incl. nonOverlap.test.ts)
│  ├─ fixtures/                make-fixtures.mjs (generates the test images with ffmpeg; images are not in Git)
│  └─ e2e/run-e2e.mjs          40 browser tests incl. ffprobe/ffmpeg check of the exports, LAN and phone tests (390×844, touch), long export/tab hint, speed, background/parallax, reset, motion modes (11), card backs and video formats
├─ docs/                       User guide, architecture, export, development, licenses, review, test report
├─ dist/                       built app (created by `npm run build`; not in Git; included in the release zip)
└─ release/Web-Snap-Animator-0.25.zip   release zip (not in Git; created by `npm run release`)
```

### Key implementation points

- **Renderer:** `WebGLRenderer({ alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: true })`, `scene.background = null`, ACES tone mapping optional (panel “Appearance”). Without a background image the scene is really transparent.
- **Photo frames:** Canvas 2D with equal side/top borders and a bottom border three times as wide (captions); the photo is fitted with an **unchanged aspect ratio**. Paper color, deterministic paper grain, edge shading, soft inner shadow, gloss gradient, rounded corners (cut out via `alphaTest`), optionally `#01` or file name.
- **Texture atlas & memory:** cards are packed into atlas pages (≤ 4096 px, 2 px padding); 217 photos need 4 textures. The photo edge length shrinks with the number of photos (1024 px for ≤ ~48 photos, 476 px for 217, min 384 px). On rebuild, textures, materials and geometries are released; a cache avoids unnecessary regeneration.
- **Distribution:** one seed stream per photo (`hashSeed(seed, index)`) → same seed = same layout. Cards sit on an ellipse around the camera axis, with jitter, tilt and scale; an iterative damping prevents overlaps and keeps a clear space around the camera. The ellipse and the motion layouts follow the video format: in a portrait or square format the cards are spread up and down instead of sideways. The layouts are framed for the video aspect at 50° FOV, so the FOV slider zooms the view in every mode.
- **Modes:** *Endless tunnel* (period = depth spacing × count; the layout repeats seamlessly, every card also exists at `z − period`) and eleven **motion modes** add realistic movement over one loop (one flight duration, seamless wrap): *Rain* (photos fall from top to bottom in front of a still camera with a soft flutter; they fade in at the top and out at the bottom), *Pile* (top view of a heap: photos fly in one after another from alternating sides, tumble and land flat; then the heap fades out), *Orbit* (photos float in a loose cloud and turn their front to the camera; the camera circles the cloud once per loop), *Carousel* (photos stand on a round, tiered rack that turns once per loop in front of the camera; every card turns its front to the lens), *Bloom* (the photos form a tight cluster in the middle, burst out into a ball of cards turned slightly outward and gather back in, like a heartbeat), *Wave* (photos float on a sheet in front of the camera; a travelling wave runs across the sheet, so the cards bob up and down and in depth and lean with the wave) and *Warp* (photos rush from far behind towards and past the camera like a flight through a star field; they fade in far away and out just before the lens) and *Flipbook* (a thumb cinema: all photos share one spot in front of the camera; one card at a time flips up from below like a page, holds briefly and flips away upwards while the next card already flips up, in order, all photos once per loop; the loop starts with a page upright and never shows an empty handover frame), *Vortex* (a photo tornado: the photos spiral upwards around a vertical axis in a funnel, fading in at the narrow bottom and out at the wide top), *Ferris wheel* (the photos are gondolas on one or more big wheels in front of the camera; the wheels turn once per loop and the cards stay upright while their fronts face the camera; with more than 12 photos there are several wheels side by side, neighbours turning in opposite directions) and *Drift* (the photos float weightless in a loose cloud in front of the camera; each drifts on a small slow orbit and tumbles gently). All eleven are analytic and deterministic (`src/scene/motion.ts`), so preview, export and tests see the same motion. Speed goes up to 8× (one loop = flight duration). In Orbit, Carousel and Bloom the far side of the cards faces the camera: the **Back side** option decides what it shows – nothing (hidden, default), white paper, the same photo or another photo from the pool, both readable from behind.
- **Camera:** analytic path in closed form (no spline, no arc-length table), therefore exactly constant forward speed. Gentle sway = one calm ellipse per pass (seamless in the tunnel); the view direction follows only 25 % of the sideways motion, so the camera glides instead of panning (default: ±2.8° yaw, max 1.2°/s). Look-ahead, roll, FOV. Speed = distance / duration (video length = duration ÷ speed; a full loop stays seamless at every speed).
- **Fade:** in the tunnel cards fade out via material opacity to **real transparency** (no fog color veil, so alpha exports stay clean). The motion modes switch the distance fade off and use only their own opacity (rain, warp and vortex edge fades, pile fade, flipbook hides the waiting cards), so overlapping cards never turn transparent there.
- **Backdrop:** child of the camera at 80 units distance, so it always fills the frame; cover fit without distortion; the image is shown upright (flipped V coordinates, because WebGL ignores the flip flag for `ImageBitmap`). Parallax shifts the plane against the camera's sideways drift, as a share of the visible view (up to about 12 % sideways / 9 % vertically at parallax 1), scaled to the current layout and sway setting. With sway 0 the camera does not move and the backdrop stays still.
- **Extended properties:** photos via `createImageBitmap` (with EXIF orientation); unreadable files are skipped with a toast. Frame regeneration runs asynchronously in blocks with yields and is aborted on newer changes (last state wins).

In detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## 5. Tests

```bash
npm test              # 75 unit tests (Vitest, 9 files)
npm run test:e2e      # 40 browser tests (Playwright-core + local Chrome + ffprobe/ffmpeg)
npm run build         # typecheck (tsc --noEmit) + Vite build
npm run release       # builds release/Web-Snap-Animator-0.25.zip
```

- The browser tests start the bundled mini web server themselves on port 5199, use an already installed Chrome/Edge (path overridable via `CHROME_PATH`, no browser download) and write screenshots, exported videos and `report.json` to `tests/e2e/artifacts/`. The test images are generated with ffmpeg on the first run (`tests/fixtures/make-fixtures.mjs`); they are not in Git.
- Checked among other things: alpha renderer, upload of all four formats incl. an invalid file, frame geometry and aspect ratios, frames on/off, live parameters, order/remove, seed determinism, modes, transport/scrubbing/loop/keyboard, Space on a focused button, drag & drop, background image, codec check and alpha hints, seven real exports (WebM VP9 with alpha, MP4 H.264 1080p with background, MP4 H.264 with matte, 4K VP9, MediaRecorder, alpha export in the phone context, 4-second alpha export with a hidden tab) with ffprobe/ffmpeg verification, estimated file size in the plan, live panel line and lock of the export settings during an export, tab hint for a hidden tab (WebCodecs keeps running, MediaRecorder with warning), speed factor (video length = duration ÷ speed, timeline, export plan, seamless loop), upright background image (pixel check top/bottom) and effective parallax (shift against the camera motion), reset settings to defaults (button restores every default, photos and background image stay, toast, UI controls and export plan follow), the eleven motion modes Rain, Pile, Orbit, Carousel, Bloom, Wave, Warp, Flipbook, Vortex, Ferris wheel and Drift (cards or camera move between two times, the cycle wraps seamlessly, the frame is not empty, info line shows the mode), card backs white / same photo / another photo (read back from the rendered canvas), video formats portrait, square and landscape (plan, pixel labels, preview shape as a real portrait export), cancel, panel collapse, UI responsiveness during 4K, 217 photos, 1 photo, license dialog incl. all license texts, meta data and footer, LAN mode of the server (addresses, manifest, icons, no access outside `dist/`), use in a phone context (390×844, touch, 2× pixel density: drawer with backdrop, no overflow, touch sizes, manifest/icons, empty state covering the stage area with the “Select photos” button visible without scrolling, photos, sorting via ↑/↓, frame switch, alpha export in portrait) and “no external requests”.
- All results, measurements and artifacts: **[docs/TEST_REPORT.md](docs/TEST_REPORT.md)**.

---

## 6. Version & release

- Version: **0.25.0** (shown as “v0.25.0”, release file `release/Web-Snap-Animator-0.25.zip`).
- **After every change:** bump the version (e.g. 0.25.0 → 0.26.0), build, test and save a new zip with the new version in `release/` (`npm run release` creates `release/Web-Snap-Animator-<major>.<minor>.zip`). Older zips stay where they are. The source code lives on GitHub: https://github.com/cblinde/WebSnapAnimator (see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md), section 8). `dist/`, the test images, logs and release zips are not in Git.
- The zip contains source code, the prebuilt `dist/` (incl. `dist/licenses/`), the mini web server, installer/start scripts, documentation, licenses (`LICENSE`, `THIRD_PARTY_NOTICES.md`, `licenses/`, `public/licenses/`) and tests – **without** `node_modules`, `release/`, `logs/` and test artifacts (76 files, 0.51 MB, 1.89 MB unpacked).
- Rebuild: `npm run release`. Procedure and check: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md), section 8.

---

## 7. Known limits & notes

- **Alpha only with VP8/VP9 in WebM** (dual encoder of mediabunny). MP4/H.264, AV1 and MediaRecorder are opaque; the app says so in the dialog and uses the replacement background then.
- **4K with alpha** is possible (two parallel VP9 encoders), but clearly slower than the tested opaque 4K export. The 4K test in the report therefore uses opaque VP9.
- **MediaRecorder fallback** records in real time: the WebM file from Chrome has no duration header (the duration appears in players after the first pass), and the frame rate may differ slightly.
- **AVIF** depends on the image decoder of the browser (Chrome/Edge: yes).
- **No sound** – the app exports silent videos.
- **Color accuracy:** ACES tone mapping is on by default (cinematic look). For color-accurate export switch it off in the panel under “Appearance”; the backdrop is always unchanged (no tone mapping).
- **Limit of 400 photos** (memory protection); the upload reports skipped files.
- **Tested only with Chrome 159** (headless, software WebGL). Firefox, Safari and real GPU acceleration are not tested.
- **Phone:** tested is an emulated phone context in Chrome (390×844, touch, 2× pixel density), not a real device. iOS Safari and Android Chrome on real hardware are not tested.
- **Phone over LAN (http):** no secure context → no WebCodecs; export only via MediaRecorder (real time, opaque). Real alpha export only on `127.0.0.1`/`localhost` or over HTTPS. Large resolutions (4K) are slow on the phone; HD/Full HD are the safe choice. The screen must stay on during real-time capture.
- **Phone access:** same Wi-Fi only; guest Wi-Fi/AP isolation or a missing firewall permission for Node.js prevent access. The computer must run while the app is used (no offline operation; no service worker).

## 8. Licenses

- The app is under the **MIT License**: [LICENSE](LICENSE).
- Bundled and included in the build: **three.js 0.188.0** (MIT) and **mediabunny 1.66.8** (MPL-2.0, unchanged; source: https://github.com/Vanilagy/mediabunny).
- Full texts: `licenses/three-LICENSE.txt`, `licenses/mediabunny-LICENSE.txt`; in the build: `dist/licenses/`; overview: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- In the app: line “© 2026 cblinde · MIT License · third party: three.js (MIT), mediabunny (MPL-2.0)” in the panel footer and on the start screen, the “License & Credits” dialog, `<meta name="license" content="MIT">` and SPDX headers in the source files.
- Details and obligations: [docs/LICENSES.md](docs/LICENSES.md).

## 9. Privacy

- No network requests at runtime (checked in the browser test); photos and videos do not leave the computer.
- The mini web server listens on `127.0.0.1` only by default. In LAN mode (`Phone.cmd`, `--lan`) the app can be read by devices on the same Wi-Fi (GET/HEAD only, files from `dist/` only) while the window is open.
- Dependencies: `three` (MIT), `mediabunny` (MPL-2.0); development: `vite` (MIT), `vitest` (MIT), `playwright-core` (Apache-2.0), `typescript` (Apache-2.0), `@types/three` (MIT).

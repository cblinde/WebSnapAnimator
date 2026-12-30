# Architecture & technical reference

This page describes how Web Snap Animator v0.24.0 is built: modules, data flow, responsibilities, algorithms, memory management and the places where you would extend it.

## 1. Overview

The app is a pure browser application without a backend. The whole flow – reading files, drawing photo frames, building the 3D scene, computing the camera flight of the tunnel and the motion modes, rendering the preview, producing the video and downloading it – happens in the browser tab.

```
 Photos (File[]) ─► decodeImage (ImageBitmap)
 Background image ─► ImageBitmap
                       │
         AppController (src/app.ts)  ◄──────── UI (src/ui/ui.ts)  ◄─► index.html
          │  settings, photos, time, playing, loop, exporting      ▲
          │                                                       │ sync(scopes) / toast / progress
          ├─► computeLayout()  ──► LayoutResult (card positions)
          ├─► generateFrame()  ──► GeneratedFrame[] (canvas per photo) ─► packFrames() ─► atlas pages
          │        (cache + token)                                         │
          └─► SceneManager (src/scene/sceneManager.ts)  ◄──────────────────┘
                   │  Three.js scene: card meshes, loop copies, backdrop, lights, CameraRig
                   ▼
              WebGL canvas  ──► preview (every rAF tick)
                   │
                   └─► exportVideo() (src/export/videoExporter.ts)
                          ├─ WebCodecs + mediabunny  (frames deterministic, t = i / fps)
                          └─ MediaRecorder           (real-time fallback, opaque)
                                   │
                                   ▼
                              Blob ─► downloadBlob()
```

Basic rules:

- **No network at runtime.** No CDN references, no web fonts, no analytics. The favicon is an inline SVG data URL.
- **One controller, one scene, one view.** `AppController` holds the state and decides; `SceneManager` owns GPU objects and renders; `AppUi` reads the state and shows it. The view changes the state only through methods of the controller.
- **Deterministic rendering.** Both preview and export call `scene.renderAt(time, matteColor)` with a time in seconds. There is no time-dependent state in the scene setup, so an export is exactly reproducible.
- **One render path.** Preview and export share renderer, materials, light and camera. The export only enlarges the render buffer and sets `devicePixelRatio = 1` to the plan size (resolution × format). The preview box has the same aspect ratio as the plan format: `main.ts` fits `#stage` into `#stage-area` with `ASPECT_RATIOS[export.aspect]` and resizes the renderer to it; a format change triggers a new fit through a `resize` event from the UI.
- **English only.** The user interface (`index.html`, `src/ui/`, `src/app.ts`, `src/export/capabilities.ts`), the console messages of server and scripts, and the documentation are in English.

## 2. Module overview

| Module | Lines (approx.) | Task |
| --- | --- | --- |
| `src/main.ts` | 54 | Entry: creates controller and UI, fits the preview box (`#stage`) into the stage area (`#stage-area`) with the chosen video aspect and keeps `ResizeObserver` and the renderer in sync, a single `requestAnimationFrame` loop calls `controller.tick(dt)`. Exposes `window.__photoApp = { controller, ui }` for tests/diagnostics. |
| `src/app.ts` | 642 | `AppController`: settings, photo list (add, remove, move, shuffle, reverse, clear), background image, layout and frame pipeline (cache, token, yields), playback, capability check, export lifecycle, `resetSettings()` (reset all settings to defaults, photos and background stay). Defines `AppView` and `ChangeScope`. |
| `src/types.ts` | 214 | Data types and default values of all setting groups (`frame`, `layout`, `camera` incl. `speed`, `backdrop`, `render`, `export`), `DEFAULT_SETTINGS`, `RESOLUTIONS`, `MAX_PHOTOS = 400`, `flightDuration()` (duration ÷ speed), `travelSpeed()`. |
| `src/ui/ui.ts` | 834 | `AppUi implements AppView`: bindings of the form elements via `data-setting`, photo list with drag sorting, transport, export dialog, codec list, progress, toasts, keyboard; responsive panel (`setPanelCollapsed`, `setupResponsivePanel`: drawer with backdrop below 920 px); reset button `#btn-reset-settings` (disabled during an export); `syncModeSliders()` hides layout and camera sliders that have no effect in the selected mode. |
| `src/ui/licenseDialog.ts` | 152 | Builds and opens the “License & Credits” dialog from `src/licensing.ts`. |
| `src/licensing.ts` | 132 | License data: app license and list of all software entries (runtime and development). |
| `src/photo/frameGenerator.ts` | 272 | Draws photo frames or borderless cards onto a canvas, creates thumbnails, computes texture edge length and cache keys. |
| `src/photo/atlas.ts` | 137 | Shelf packer: distributes generated cards onto as few texture pages as possible (≤ 4096 px) and returns UV rectangles. |
| `src/scene/layoutEngine.ts` | 228 | Seedable 3D distribution (endless tunnel) with deterministic PRNG, overlap damping and camera clearance; hands motion modes to `motion.ts`. |
| `src/scene/motion.ts` | 1359 | Motion modes (rain, pile, orbit, carousel, bloom, wave, warp, flipbook, vortex, ferris, drift): base placements, camera extents, closed-form card pose `motionCardPose(layout, i, u)`, slider table `isSliderActive(mode, path)` (which sliders act in a mode). |
| `src/scene/cameraRig.ts` | 248 | Flight path in closed form (analytic ellipse sway instead of a spline), speed factor (`flightDuration`), roll, look-ahead, fade range, progress parameter `u(time)`; motion-mode camera poses; fixed sway basis (`MOTION_SWAY_BASIS_X/Y`) in the motion modes and the current amplitudes `swayRangeX/Y` for the backdrop parallax. |
| `src/scene/sceneManager.ts` | 564 | Three.js scene: renderer, lights, card meshes incl. loop copies, backdrop (upright, parallax), distance fade, motion-mode card poses per loop position, `renderAt()`, disposal, diagnostic counters. |
| `src/export/capabilities.ts` | 408 | Profiles, codec check (`canEncodeVideo`), export plan with alpha/matte decision, all wording (summary, hint, warnings), bitrate and file names. |
| `src/export/videoExporter.ts` | 305 | Runs the export: WebCodecs + mediabunny with frame stepping, MediaRecorder fallback, progress, cancel, download. |
| `src/util/math.ts` | 41 | `mulberry32`, `hashSeed`, `clamp`, `smoothstep`, `mod`. |
| `src/util/async.ts` | 52 | `yieldToMain` (MessageChannel), `yieldForPaint` (rAF with timeout), `formatBytes`, `formatSeconds`. |
| `src/version.ts` | 3 | `APP_VERSION = '0.24.0'`, `APP_NAME`. |
| `src/styles.css` | 1526 | Entire layout (dark panel, stage, dialogs, license dialog, responsive behaviour; block “Mobile & Touch”: drawer, backdrop, touch sizes, full-screen dialogs below 620 px, safe-area insets, and the empty state as a full-area start screen under the top bar on phones). |
| `index.html` | 447 | Static markup, two `<template>` copies of the export controls (panel and dialog), license dialog, file inputs, backdrop button, viewport/PWA meta, manifest and icon links, phone hint in the empty state, “Reset” section with the reset button. |
| `public/manifest.webmanifest`, `public/icons/` | 4 | PWA manifest (name, icons, `standalone`, theme/background colour) and three PNG icons (192, 512, Apple touch); copied to `dist/`. Created with `scripts/make-icons.ps1`. |
| `server/serve.mjs` | 196 | Mini web server without dependencies: default `127.0.0.1`, with `--lan`/`--host=` on the network, MIME table (incl. `.webmanifest`), SPA fallback, protection against path traversal, auto port, optional browser open, LAN address list. |
| `scripts/setup.mjs` | 130 | Installer: Node check, `npm ci`/`npm install`, build when needed, log in `logs/install.log`. |
| `scripts/build-release.mjs` | 114 | Builds the release zip via a staging folder in the temp directory. |

## 3. State and reactivity

### Settings

`AppController.settings` is a tree of six groups (defaults in `src/types.ts`). The UI binds controls declaratively via `data-setting="group.key"` (e.g. `layout.seed`, `export.fps`). `AppUi.bindSettings()` reads the value (checkbox → boolean, `data-kind="number"` or `type="range"`/`number` → number, otherwise string) and calls `controller.setSetting(path, value)`.

`setSetting` checks that group and key exist, normalises the seed (integer, 0…999 999) and distributes the work by group:

| Group | Effect in `setSetting` |
| --- | --- |
| `frame` | Schedule frame rebuild (`frames`), update the view |
| `layout` | Schedule layout recomputation (`layout`) |
| `camera` | Wrap time (modulo the duration), rebuild camera rig |
| `backdrop` | Set the parallax value only |
| `render` | Apply tone mapping / exposure |
| `export` | Refresh the codec check (result is cached) |

### Resetting settings

`AppController.resetSettings()` puts every setting back to its default value:

1. While an export is running, the call returns early (the button is also disabled during an export).
2. `this.settings = structuredClone(DEFAULT_SETTINGS)` – all six groups, including layout seed, camera duration/speed/sway/roll, parallax, tone mapping and the export options.
3. `lastExport` is cleared, and the current time is clamped to the new `flightDuration` (tunnel: modulo, shot: to the duration).
4. The scene is updated directly (`setRender`, `setBackdropParallax`, `setCamera`), `layout` and `frames` are queued for the next flush, and the capability check is refreshed.
5. The view is synchronised with `['settings', 'layout', 'playback', 'export', 'backdrop']`, and a toast reads “Settings reset to defaults.”.

Photos and the background image are content, not settings, so they stay untouched.

### Updating the view (`ChangeScope`)

`AppUi.sync(scopes)` receives a list of scopes and updates only the affected parts:

| Scope | Updates |
| --- | --- |
| `photos` | Photo list, counter, empty state, scene info, transport visibility |
| `settings` | All form values and `output` displays, frame fields active/inactive, layout and camera sliders hidden when they do not act in the selected mode (`syncModeSliders`, runs only when the mode changed), export plan |
| `layout` | Layout line, scene info, timeline maximum |
| `backdrop` | Background status and “Remove” button |
| `playback` | Play icon, time label, timeline position, loop toggle |
| `busy` | Status pill “Generating frames …”, export start button |
| `caps` / `export` | Export plan, alpha hint, warnings, codec list, buttons |

### Planning and coalescing (`pending` / `flush`)

Layout and frame recomputation are not executed immediately; they are collected in `pending` and run once per task via `queueMicrotask`. So several changes (e.g. `addPhotoFiles` with 210 files) trigger only one layout run and one frame run. Every frame run increments `frameToken`; an older run stops at its next yield when a newer one has started (“last state wins”).

## 4. Spatial layout (`layoutEngine.ts`)

Constants: `CARD_HEIGHT = 1.7` world units (card height at scale 1), `CARD_RADIUS = 0.95` (rough card radius), `MAX_SWAY_X = 0.38`, `MAX_SWAY_Y = 0.34` (maximum lateral camera offset relative to the corridor width), `DAMPING_ITERATIONS = 16`.

### Randomness

`mulberry32` produces a fast deterministic number sequence. `hashSeed(...parts)` mixes several 32-bit numbers (xmur3 style). Every card gets its own stream `hashSeed(seed, index, 0x51ed270b)`. Result: the same seed gives the same layout, and a new photo at the end does not change the places of the existing photos.

### Initial position per card i

```
z      = -spacing * (i + 0.5)
scale  = scaleMin + (scaleMax - scaleMin) * rng()
angle  = rng() * 2π
rx     = spreadX,  ry = spreadY * (0.55 + 0.45 * rng())
x      = cos(angle) * rx,  y = sin(angle) * ry
Rotation: rxRot = ±tilt * 0.45, ryRot = ±tilt, rzRot = ±tilt (each rng(), radians)
```

So cards sit on an ellipse around the Z axis; its half axes are `spreadX·wide` and `spreadY·tall` (the video format shape, see below), so a portrait format gets a narrow, tall corridor. `spacing` (default 3.4) is the distance in Z; the default scale ranges from 0.72 to 1.08.

### Modes

| Mode | `period` | Meaning |
| --- | --- | --- |
| `tunnel` | `spacing * n` | Layout repeats seamlessly after one period in −Z. The camera flies exactly one period per duration. |
| `rain`, `pile`, `orbit`, `carousel`, `bloom`, `wave`, `warp`, `flipbook`, `vortex`, `ferris`, `drift` | `null` | Motion modes; see below. |

### Motion modes (`motion.ts`)

**No intersections.** Every card gets a bounding circle radius `R_i = cardHalfDiagonal(scale_i, aspect_i) + CARD_GAP` (0.06), where `cardHalfDiagonal = 0.5 · CARD_HEIGHT · scale · √(1 + aspect²)` covers half width and half height; the aspect defaults to `DEFAULT_CARD_ASPECT = 1.5` when none is given. `computeLayout(count, settings, view, aspects?)` accepts one aspect per card; `AppController` passes the aspect of each generated frame (`frameAspects()`) and rebuilds the layout when the frame shapes change by more than 2 %. Two cards whose centre distance is at least the sum of their radii can never intersect, whatever their rotation. Every mode keeps at least that distance:

- **Grids and rings** (wave, carousel, ferris, pile): pitch, chord or footprint are computed from the projected half extents of the largest card (`projectedHalfExtents`, `WAVE_RX_MAX/RY_MAX/RZ_MAX`), so the spacing follows real card sizes and aspects.
- **Clouds and funnels** (orbit, drift, warp, vortex, bloom): deterministic rejection sampling (`CLEAR_SAMPLES = 64` candidate spots per card, checked at several motion samples through `sampleMotion` / `isClear`). When no free spot is found the cloud grows by 20 % (up to 10 rounds); a Fibonacci-sphere fallback (`fibonacciDirections`, `requiredRadius`) guarantees success. The camera extent grows with the cloud.
- **Pile:** footprint test with rotated rectangles (`rectsOverlap`, exact SAT), layer height `PILE_LAYER = 0.15` and footprint margin 0.06. Only one card is in the air at a time (`flight = min(0.16, 0.66 / n)`): it moves sideways at `extent.height` during the first 45 % (`PILE_MOVE_SHARE`) of its flight and then descends vertically.
- **Bloom:** all cards share one gather radius `gather = requiredRadius(...) · 1.02`; opacity is `smoothstep(gather, gather·1.04, r)`, so cards are invisible while they are inside the gather radius. The pull towards the centre near `u = 0/1` lasts `BLOOM_PULL = 0.12`. A single card bursts to 1.8 and stays opaque.
- **Flipbook:** pages are hinged at their edges: flip-up around the bottom edge, flip-away around the top edge (`FLIPBOOK_HINGE_GAP = 0.05`). The outgoing page stays behind the incoming one, so pages never cross.
- **Tunnel:** damping pushes pairs whose depth gap is smaller than `R_i + R_j` until their XY bounding circles are disjoint; the camera clearance uses the largest card radius.

`tests/unit/nonOverlap.test.ts` checks every mode with oriented bounding boxes (separating axis test) for mixed aspects, extreme sliders and up to 120 cards.

`buildMotionCards()` creates the base placements and an `extent { radius, height, camHeight, camDistance, pitch?, gather? }` for the camera; `computeLayout(count, settings, view, aspects?)` passes the view (`{ aspect, fov }`, default landscape 16:9 / 50°) and stores `seed`, `extent` and `aspects` in the layout and skips the damping for the tunnel. **Format-aware framing:** layouts are framed for the video aspect at the reference FOV of 50° (`viewTangents(view)` ignores `view.fov`), so the FOV slider is never compensated by the camera distance and stays a visible zoom in every mode (wide angle shows more cards, tele pushes them together). `fitDistance(halfW, halfH, view, margin)` computes the camera distances; `frameShape(view)` gives the shape factors `wide = clamp(aspect / (16/9), 0.3, 1.5)` and `tall = clamp(1 / √wide, 1, 1.6)`, so narrow formats spread the cards up and down instead of sideways. It scales the tunnel corridor (`spreadX·wide`, `spreadY·tall` in `layoutEngine.ts`), the orbit and drift clouds, the vortex funnel, bloom's burst ball (horizontal `hx = clamp(wide, 0.55, 1.15)`, vertical `vy = clamp(0.78 / hx, 0.78, 1.4)`), the wave grid (`cols = ceil(√(n·1.6·wide/tall))`), the ferris wheel grid columns, the warp lanes and the pile camera height. The orbit camera circle radius is `max(4.5, reach + reach/(hTan·FIT_WIDTH) + 0.8, reach + ry/(vTan·FIT_HEIGHT) + 0.6)` with `reach = max(rx, rz)`. `AppController` rebuilds the layout when the video format or the frame shapes change (in every mode; a new FOV needs no rebuild). `motionCardPose(layout, i, u)` (pure, deterministic) gives every card its pose at loop position `u = rig.getU(time)`; `SceneManager.renderAt()` applies these poses before the fade and multiplies the fade opacity with `pose.opacity` (0 hides the card). All motion is periodic in `u` (pose at 0 equals pose at 1). Edges where cards appear, land or fade use `smoothstep`, so wraps are invisible. `isLoopingMode(mode)` (in `types.ts`) is true for every mode except `shot`, so the timeline wraps in all motion modes. Per-card layout and motion phases come from separate deterministic streams (`hashSeed(seed, i, tag)`), so a card keeps its place and its phase independent of the other cards. `isSliderActive(mode, path)` (table `UNUSED_SLIDERS` in `motion.ts`) says which layout and camera sliders act in a mode: Tilt, Fade and Fade strength never act in a motion mode, Spread X/Y, Depth spacing and Look-ahead only in some modes, and the tunnel uses every slider. `AppUi.syncModeSliders()` hides the `.field`/`.check` wrapper of every inactive slider while its mode is selected; the value stays in the settings and appears again when a mode that uses the slider is selected.

- **rain:** `z` in `[−5, −(7 + spacing·2.2)]`; lanes widen with depth (`±|z|·tan(25°)·aspect·0.85`, framing aspect at the reference FOV); `base.y` stores the fall phase. Spots are placed by seeded rejection: two cards need `|Δz| ≥ r_i + r_j` or `|Δx| ≥ r_i + r_j + 2·RAIN_WOBBLE` (`RAIN_WOBBLE = 0.34`); the depth span grows by 1.25 when a band is full. `p = mod(u + phase, 1)`, `y = fallHalf − p·2·fallHalf` with `fallHalf = 0.5·|z| + 2.1` (covers the visible height at that depth, so the wrap happens off-screen). Wobble `x += amp·sin(2π·cycles·u + φ)` and a rotation rock; opacity `smoothstep(0, 0.06, p)·(1 − smoothstep(0.94, 1, p))`. Camera at `z = 0` with a small drift.
- **pile:** heap radius `max(1.3, 0.95·avgScale·0.78·√n)`; cards lie almost flat (`rx = −π/2 ± 0.03`, face up). Stacking follows the landing order: card `i` rests on the highest earlier card whose rotated footprint it overlaps (`rectsOverlap` with angle `−spin` plus a 0.06 margin), one layer (`PILE_LAYER = 0.15`) above it, plus a small jitter below 0.01; later cards are therefore always on top and the small tilt keeps stacked planes from clipping. Card `i` starts its flight at `(i/n)·0.66`; the flight lasts `min(0.16, 0.66/n)` loops, so only one card is in the air. During the first 45 % of the flight the card swings in sideways at `y = extent.height` (heap top + two maximal card diagonals + 1.0), then descends vertically to its heap spot; a tumbling rotation settles into the heap pose. After `u = 0.93` the heap fades out. Camera above the heap: `camHeight` scaled by `clamp(tall, 1, 1.6)` so the heap fits narrow formats, target `(0, 0.35, 0)`.
- **orbit:** cloud radii start at `1.2·spreadX·wide`, `1.2·spreadY·tall`, `max(1.8, spacing)·clamp(wide, 0.45, 1.2)` and are filled by seeded rejection sampling inside the ellipsoid (clearance 0.3 at several motion samples); when a card finds no spot, the radii grow by 20 % per round. Each card keeps its spot and turns its front to the circling camera: `ry = atan2(camX − x, camZ − z)` with the camera at angle `2π·u + orbitPhase(seed)` and radius `extent.radius` (`orbitPhase(seed)` is shared between `motion.ts` and `CameraRig`, so no card hides its back with the default hidden back side). Camera on a circle: radius `max(4.5, reach + reach/(hTan·FIT_WIDTH) + 0.8, reach + ry/(vTan·FIT_HEIGHT) + 0.6)` with `reach = max(rx, rz)` (fits the cloud for every camera position and video format), height `0.6 + 0.35·ry`, target `(0, 0.15, 0)`.
- **carousel:** up to 10 cards per tier, tiers stacked by `1.18·CARD_HEIGHT` (tier height from the projected card height for the view). Chord between neighbours `2·maxR·1.06 + 0.1`, ring radius `max(3.4, perRow·chord / 2π)`, with angle jitter ±0.02, radius jitter ±0.05 and height jitter ±0.08. Card angle `a + 2π·u`, position `(r·sin, y, r·cos)`; the card turns its front to the camera: `ry = atan2(−x, camZ − z)` with `camZ = ringRadius + camDistance`. Camera at `z = ringRadius + max(5.2, fitDistance(ringRadius + max(maxR, CARD_HEIGHT·scaleHi·0.9), halfHeight, view, 1.2))`, target `(0, 0, 0)`.
- **bloom:** every card gets a direction from a Fibonacci sphere scaled to the video format (`hx` in x/z, `vy` in y; landscape `hx = 1`, `vy = 0.78`; stored in `base.x/y/z`) and the same gather radius `gather = requiredRadius(..., vy/hx, 0) · 1.02 / hx`; `burst = max(burstWanted, gather·1.12)` with `burstWanted = max(2.6, spreadX + CARD_RADIUS·avgScale·∛n·0.9)` (1.8 for a single card). Each card mostly faces the camera, turned a little outward (`ry = 0.35·atan2(dx, dz) + jitter`, `rx = −0.3·asin(dy) + jitter`). Pose: `pulse = 0.5 − 0.5·cos(2π·u)` (0 gathered, 1 fully burst); near `u = 0/1` the cards slide in to `BLOOM_START_R = 0.35` (`pull = 1 − smoothstep(0, BLOOM_PULL, d)`, `r = burst − (burst − 0.35)·pull`), otherwise `r = 0.35 + (burst − 0.35)·pulse`; the card twists out and back (`rz = base.rz + spinDir·spinAmp·sin(2π·u + φ)`). Opacity is `smoothstep(gather, gather·1.04, r)` (1 without a gather), so cards are hidden while they gather in the centre and visible only outside the gather radius; a single card never pulls in. Camera: `camDistance = fitDistance(burst·hx + 0.7, burst·vy + 0.7, view, 3.2)`, target `(0, 0, 0)`.
- **wave:** sheet of `cols = ceil(√(n·1.6·wide/tall))` columns (at 16:9: `ceil(√(1.6·n))`) and `ceil(n / cols)` rows in the XY plane; narrow formats fill rows instead of columns. The projected half extents of the largest card for the wave amplitudes (`projectedHalfExtents(halfW, halfH, WAVE_RX_MAX = 0.24, WAVE_RY_MAX = 0.18, WAVE_RZ_MAX = 0.2)`) set the pitch: `pitchX = 2·wrMax / 0.84`, `pitchY = 2·hrMax / 0.84`, plus a jitter of ±0.08·pitch; base rotations ±0.08. Pose: `θ = 2π·u − x·k + φ`; `y += wave·sin(θ + 1.1)`, `z = wave·sin(θ)`; `rx += 0.16·cos(θ)`, `ry += 0.10·cos(θ + 0.4)`, `rz += 0.12·sin(θ + 0.7)`; x stays, opacity 1. Extent from the sheet size, `camDistance = fitDistance(radius, height, view, 1.4)`.
- **warp:** lanes `x = ±(1.25·spreadX + 1.2)·clamp(aspect/(16/9), 0.3, 1.2)` (narrower formats get narrower lanes), `y = ±(1.25·spreadY + 0.8)·tall` (and taller ones); `base.z` stores the travel phase. Spots are filled by seeded rejection at several motion samples; the lane box grows by 20 % per round when a card finds no spot. Pose: `p = mod(u + phase, 1)`, `z = −24 + p·24·0.985` (from far behind towards the camera at `z = 0`), a small swirl in x/y, `rz = base.rz + spinDir·spinAmp·p`; opacity `smoothstep(0, 0.09, p)·(1 − smoothstep(0.86, 0.985, p))`. Camera at `z = 0` like in rain.
- **flipbook:** all cards share one spot, facing the camera, with the same scale `(scaleMin + scaleMax)/2` and a tiny random `ry`/`rz` jitter (±0.02). Extent `radius = 1.2`, `camDistance = max(4.6, fitDistance(1.8, 0.95, view, 1.2))`. Pose: `delta = mod(u·n − index + 0.6, n)`; `delta ≥ 1.15` = waiting card (opacity 0); otherwise the page is hinged at its edge: `rx = (π/2)·(1 − easeOutCubic(delta/0.5))` for `delta < 0.5` (flip up around the bottom edge: `y = −halfH·(1 − cos rx)`, `z = halfH·sin rx + FLIPBOOK_HINGE_GAP·clamp(rx/0.3, 0, 1)`), `rx = 0`, `y = z = 0` for `0.5 ≤ delta < 1.0` (hold), `rx = (π/2)·easeInOutCubic((delta − 1.0)/0.15)` for `delta ≥ 1.0` (flip away around the top edge: `y = halfH·(1 − cos rx)`, `z = −halfH·sin rx`); opacity 1. The outgoing page stays behind the incoming one. A page stays 1.15 slots on screen, so there is no empty handover frame, and the phase offset 0.6 starts the loop with card 0 upright. A single photo is always on screen. Camera fixed at `z = ext.camDistance`, target `(0, 0, 0)`.
- **vortex:** funnel around the vertical axis: `topR0 = max(2.2, 0.9·spreadX·wide)`, `halfH0 = max(2.4, 1.35·spreadY·tall)`; a size estimate from the funnel volume and the card volume boosts the funnel by 20 % per round while seeded rejection (clearance 0.3 at several motion samples) finds no spot; a Fibonacci fallback guarantees success. `base.x` = start angle, `base.y` = radius share, `base.z` = rise phase. Extent `radius = topR`, `height = halfH`, `camDistance = topR + fitDistance(topR, halfH, view, 2.2)` (the extra `topR` covers the cards that come towards the camera). Pose: `p = mod(u + phase, 1)`, `y = −halfH + p·2·halfH`, `r = topR·(0.15 + 0.85·√p)·lane`, `angle = startAngle + 2π·turns·p`, `x = r·cos`, `z = r·sin`; yaw keeps the card mostly towards the camera with a slight outward turn; small pitch/roll twist; opacity `smoothstep(0, 0.1, p)·(1 − smoothstep(0.88, 1, p))`. Camera fixed in front, target `(0, 0, 0)`.
- **ferris:** wheels in the XY plane, at most `12` cards per wheel (`perWheel = min(12, n)`), at most `16` wheels; wheel radius `max(2.6, perWheel·chord / 2π)` with `chord = 2·maxR·1.08`; several wheels sit in a grid (`cols = clamp(round(√(wheels·1.4·wide/tall)), 1, wheels)`, `rows = ceil(wheels/cols)`), pitch `2·radius + 2·maxR + 0.4` stored in `extent.pitch`, wheel centre derived from the card index. `base.x/base.y` hold the offset from the wheel centre, `base.z = 0`. Pose: the offset is rotated around the wheel centre by `±2π·u` (even wheels counter-clockwise, odd wheels clockwise); the card itself only gets a tiny roll wobble (`0.05·sin(2π·u + φ)`), so it stays upright with its front towards the camera; opacity 1. Camera fixed in front, target `(0, 0, 0)`.
- **drift:** loose cloud around the origin with `halfX0 = 1.2·spreadX·wide`, `halfY0 = 1.2·spreadY·tall`, `halfZ0 = max(1.4, 0.6·spacing)·clamp(wide, 0.5, 1.2)`, filled by seeded rejection at several motion samples (the cloud grows by 20 % per round when a card finds no spot); `base` placement is the home position. `camDistance = fitDistance(radius, height, view, 1.4)`. Pose: one slow harmonic per axis (`x += ax·sin(2π·u + φx)`, `y += ay·cos(2π·u + φy)`, `z += az·sin(2π·u + φz)` with amplitudes `ax, ay ∈ [0.25, 0.6]`, `az ∈ [0.2, 0.5]`), plus a gentle tumble on all three axes (amplitudes `0.15–0.45`); opacity 1. Camera fixed in front, target `(0, 0, 0)`.

### Clearance and damping

- `radii[i] = cardHalfDiagonal(scale_i, aspect_i) + CARD_GAP` (bounding circle of the card)
- `clearanceX = max(radii) + 0.35 + spreadX * 0.38`
- `clearanceY = max(radii) + 0.30 + spreadY * 0.34`

The camera can sway sideways up to `spreadX * 0.38` or `spreadY * 0.34`. The clearance also accounts for the largest card radius, so the camera never passes through a card.

16 damping rounds:

1. **Overlap in X/Y:** For each pair (i, j) with Z distance `dz < r_i + r_j` (cyclic in the tunnel: `dz = min(|zi − zj|, period − |zi − zj|)`; `requiredOverlapDistance(a, b, period, aspectA, aspectB)` computes this limit) the two cards are pushed apart in X/Y until their centre distance is at least `r_i + r_j`. Both move by half the difference. At an exactly equal position, a deterministic direction from `hashSeed(seed, i, j, round, 0xd1ce)` is used.
2. **Camera clearance:** When a card centre lies inside the ellipse (`x²/clearanceX² + y²/clearanceY² < 1`), it is projected away from the origin.

The loop stops early when nothing moves any more. The result is fully deterministic and is checked in unit tests (determinism, clearance, overlap, 0/1/250 cards, no intersections).

## 5. Camera (`cameraRig.ts`)

The path is evaluated in **closed form** (no spline, no arc-length table): `getPose(t)` computes position, view direction and roll directly from `u(t)`. Therefore the forward speed is exactly constant and every derivative is continuous. (Previously the path used a `CatmullRomCurve3` with arc-length parameterisation and two superimposed harmonics; that produced a restless yaw of up to ±13.6° at about 20°/s and a forward speed varying by ±2 % – the “jerky” sway.)

In the tunnel (`θ = 2π · u`, one wave per pass):

- `x(u) = swayX · sin(θ + phaseX)`, `y(u) = swayY · sin(θ + phaseY)` – an ellipse, `swayX = spreadX · 0.38 · sway`, `swayY = spreadY · 0.34 · sway`. The phases come from `mulberry32(hashSeed(seed, 0xca3e1a))`.
- `z(u) = zStart − zSlope · u` → forward speed `zSlope / duration` = `speed`.
- View direction: `dir = normalize( (swayX · cos(θ + phaseX) · 0.25, swayY · cos(θ + phaseY) · 0.25, −zSlope / 2π) )`. The factor `SWAY_LEAN = 0.25` couples only a quarter of the lateral motion into the view direction: the camera glides sideways instead of panning (at default settings ±2.8° yaw, max. 1.2°/s, two direction changes per loop).

### Tunnel

- `zStart = 0`, `zSlope = P` (period), `speed = P / duration`, `u(time) = mod(time / duration, 1)`.
- One wave per loop: position, velocity and acceleration are equal at `u = 0` and `u = 1` – the loop closes without a jump.
- Without cards (period 0): straight tube toward `−Z`, `swayX = swayY = 0`, `zSlope = 1`.

### Motion modes

`getPose()` returns `motionPose(u)` when `isMotionMode(mode)` is true; `u = mod(time / duration, 1)` because all motion modes loop. `ext` is the layout `extent`.

- **rain:** position `(swayX·0.45·sin θ, swayY·0.45·sin θ, 0)`, target ahead by `lookAhead` along −Z with a small lean, roll `rollAmp·0.6·sin(θ + rollPhase)`.
- **pile:** position `(swayX·0.3·sin θ, ext.camHeight + swayY·0.1·sin θ, ext.camDistance + swayX·0.18·cos θ)`, target `(0, 0.35, 0)`.
- **orbit:** circle with radius `ext.radius + swayX·0.45·sin 2θ`, angle `θ + orbitPhase`, height `ext.camHeight + swayY·0.6·sin θ`, target `(0, 0.15, 0)`.
- **carousel:** fixed in front of the rack at `z = ext.radius + ext.camDistance` with a small drift, target `(0, 0, 0)`.
- **warp:** position `(swayX·0.3·sin θ, swayY·0.3·sin θ, 0)`, target ahead by `lookAhead` along −Z with a small lean, roll `rollAmp·0.5·sin(θ + rollPhase)`.
- **bloom:** fixed in front of the cluster, position `(swayX·0.25·sin θ, ext.camHeight + swayY·0.15·sin θ, ext.camDistance + swayX·0.1·cos θ)`, target `(0, 0, 0)`.
- **wave:** fixed in front of the sheet, position `(swayX·0.2·sin θ, swayY·0.15·sin θ, ext.camDistance + min(1.2, 0.04·ext.radius)·cos θ)`, target `(0, 0, 0)`.
- **flipbook:** fixed straight in front of the spot, position `(swayX·0.2·sin θ, swayY·0.12·sin θ, ext.camDistance + swayX·0.08·cos θ)`, target `(0, 0, 0)`, roll `rollAmp·0.35·sin(θ + rollPhase)`.
- **vortex:** fixed in front of the funnel, position `(swayX·0.2·sin θ, swayY·0.12·sin θ, ext.camDistance + swayX·0.08·cos θ)`, target `(0, 0, 0)`.
- **ferris:** fixed in front of the wheels, position `(swayX·0.2·sin θ, swayY·0.12·sin θ, ext.camDistance + swayX·0.08·cos θ)`, target `(0, 0, 0)`.
- **drift:** fixed in front of the cloud, position `(swayX·0.25·sin θ, swayY·0.15·sin θ, ext.camDistance + swayX·0.1·cos θ)`, target `(0, 0, 0)`.

`swayX`/`swayY` are the rig amplitudes `swayRangeX/Y`. In the tunnel they are `spreadX · 0.38 · sway` and `spreadY · 0.34 · sway`; in the motion modes they use the fixed basis `3.2`/`2.1` (the default Spread X/Y), so Spread X and Spread Y never move the camera in a motion mode (the panel hides them where the mode does not use them). The backdrop parallax uses the same `swayRangeX/Y`, so its shift never depends on hidden Spread sliders either.

`orbitPhase` is drawn after `rollPhase` from the same seed stream, so the tunnel values are unchanged.

### View, roll, fade

- Look-at target: `position + dir · lookAhead` (default 4.5 units).
- Roll: `roll = rollDeg · sin(2π · 2 · u + rollPhase)` (two waves per loop, seamless).
- Fade (tunnel only): `fadeEnd = max(6, spacing · (2 + 12 · fadeStrength))`, `fadeStart = 0.55 · fadeEnd`. Without fade, and in every motion mode, both are infinite. Reason: the range grows with the depth spacing, so in the motion modes (e.g. Rain, Pile, Orbit, Carousel) a small spacing or a low fade strength would fade cards that are simply far from the camera and make overlapping cards semi-transparent. The motion modes use only their own opacity (`motionCardPose().opacity`: rain, warp and vortex edge fades, pile landing fade and heap fade-out, flipbook hides the waiting cards).

The camera speed follows as distance / flight duration with `flight duration = flightDuration(camera) = camera.duration / camera.speed` (shown in the panel under “Spatial layout”, including “speed ×”). The speed factor (`camera.speed`, 0.25–8) flies the same path faster or slower: `CameraRig`, timeline, playback, `planForSettings()` (video length and frames) and `travelSpeed()` all use `flightDuration()`; the loop stays seamless for every factor because one full round (period, sway, roll) is complete after `duration / speed` seconds.

## 6. Photo frames (`frameGenerator.ts`)

### Texture size

`longSideForCount(n) = clamp(round(√(44 000 000 / (0.9 · n)) / 4) · 4, 384, 1024)` – the longer photo edge in pixels. Result: 1024 px for up to ~48 photos, 476 px at 217 photos, 384 px from ~350 photos. That keeps 400 photos within the GPU memory budget.

### Card

- **Frames off:** borderless card, photo scaled to `longSide`, aspect ratio unchanged.
- **Frames on:** `side = max(10, round(longSide · 0.055 · border))`, `bottom = side · 3.0` with caption or `· 2.55` without. Card `W = pw + 2·side`, `H = ph + side + bottom`. The photo is drawn with `pw = round(bw · s)`, `ph = round(bh · s)`, `s = longSide / max(bw, bh)` – the aspect ratio of the photo is preserved exactly.
- Drawing order: rounded paper background (radius `clamp(side · 0.42, 3, 26)`, transparent outside → cut away in the 3D material via `alphaTest: 0.45`), deterministic paper structure (flecks and fibres from `mulberry32(hashSeed(index+1, 0x9a9e))`), edge darkening, soft inner shadow under the photo, photo, thin dark edge, gloss gradient (depends on `gloss`), caption (`#01` with leading zeros, file name, or empty; text that is too long is shortened with “…”).
- **Cache key:** `photoId | index | frames on/off | border | paper color | caption | gloss | longSide | caption text`. Only changed cards are drawn again.

### Atlas (`atlas.ts`)

`computeAtlasLayout(sizes, maxSize = 4096, padding = 2)` is pure (no canvas) and is checked in unit tests. Cards are sorted by height (then width) in descending order and placed shelf by shelf: `cursorX + rw > maxSize` starts a new shelf, `cursorY + rh > maxSize` a new page. Pages are at most 4096 px, multiples of 256 px. `packFrames()` copies the cards onto page canvases and returns UV rectangles (texture `flipY = true`, therefore `v = 1 − y/H`). In practice 217 photos give 4 texture pages.

## 7. Scene (`sceneManager.ts`)

### Renderer and light

- `WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: true, powerPreference: 'high-performance' })`, clear color `(0,0,0,0)`, `outputColorSpace = SRGBColorSpace`, tone mapping ACES Filmic (can be turned off), exposure 0.6…1.4.
- `scene.background = null` – without a background image the scene is truly transparent.
- Lights: hemisphere (`0xffffff` / `0xa8a29a`, intensity 2.8), key light from the camera side (1.9), weak warm rim light from behind (0.5).

### Cards

- One mesh per logical card: `PlaneGeometry(CARD_HEIGHT · aspect, CARD_HEIGHT)`, UVs rewritten to the atlas rectangle.
- Material: `MeshStandardMaterial` with atlas texture, `transparent: true`, `alphaTest: 0.45`, `roughness = 0.92 − 0.42 · gloss`, `metalness: 0`.
- **Loop copies:** In the tunnel every card also exists at `z − period` (same geometry, own material for the fading). So at the loop end the next round is already visible. Mesh count = 2 · cards in the tunnel; motion modes use one mesh per card.
- `setCards()` frees old textures, materials and geometries before it builds new ones; `getStats()` counts `cardsBuilt`, `texturesDisposed`, `materialsDisposed`, `geometriesDisposed`.
- `setLayout()` only sets position/rotation/scale; meshes are only rebuilt when the loop copies change (tunnel ↔ motion modes).

### Backdrop

- A `MeshBasicMaterial` (no tone mapping, `depthTest: false`, `renderOrder = −100`) on a 1×1 plane, **as a child of the camera**. That way the plane follows tilt and roll exactly and always covers the whole frame.
- **Upright:** The texture is made from an `ImageBitmap`; WebGL ignores the flag `UNPACK_FLIP_Y` for `ImageBitmap`, so Three.js uploads it without flipping (row 0 on top). `texture.flipY = false` plus mirrored V coordinates of the plane (`v → 1 − v`) turn the image back – top is top (checked by the browser test “Background image is upright (top = top)”).
- Distance 80 units. Size in `updateBackdrop()`: `halfH = tan(fov/2) · 80 · margin` with `margin = 1.12 + 0.06 · parallax`, `halfW = halfH · aspect`. Cover fit: the overflowing axis is enlarged (`imgAspect > baseW/baseH → height = baseH, width = baseH · imgAspect`, otherwise the other way round), so the image fills the frame and is never distorted or framed.
- **Parallax:** Shift opposite to the lateral camera motion, as a share of the visible view: `nx = clamp(camPos.x / rangeX, −1, 1)` with `rangeX = max(0.25, rig.swayRangeX)`, where `swayRangeX = spreadX · 0.38 · sway` in the tunnel and `3.2 · 0.38 · sway` (fixed reference) in the motion modes (likewise `ny`, `rangeY = spreadY · 0.34 · sway` or `2.1 · 0.34 · sway`), `offX = −nx · parallax · halfW · 0.10`, `offY = −ny · parallax · halfH · 0.08`. At parallax 1 that is up to ≈ 12 % (X) or ≈ 9 % (Y) of half the view – clearly visible, and the edge reserve (`margin`) grows with it. Without lateral motion (`sway = 0` or no cards) there is no shift. (Before: shift in world units on the plane at distance 80 – effectively < 1 % of the view, so invisible.)

### Back sides

`frame.back` decides what a card shows when it turns away: `hidden` (default, front mesh is single-sided, back faces are culled), `white` (paper colour), `same` (the same photo) or `other` (a different photo with the closest card shape, so the aspect does not distort). For every option except `hidden`, `setCards()` adds a child mesh to each card, turned 180° around Y, with its own `MeshStandardMaterial` and geometry: the front atlas rect (`same`), the partner photo's atlas rect (`other`) or a cached rounded paper texture per shape and colour (`white`). Because the child is turned, the photo reads correctly from behind. `renderAt()` copies the fade/motion opacity to the back material as well; the front mesh stays unchanged. Orbit, Carousel and Bloom turn every card's front to the camera, so their backs are not visible there; tilted cards in Rain, Pile, Warp and Drift, the spin phases of other modes and the Flipbook flip show the chosen back side.

### Rendering and fade

`renderAt(time, matteColor = null)`:

1. Get pose from the `CameraRig`, set the camera (`lookAt`, optional roll around the Z axis), apply FOV.
2. Motion modes: for every card compute `motionCardPose(layout, i, u)` and set position, rotation and the extra opacity `pose.opacity`; the tunnel skips this step.
3. For every card determine the distance to the camera: `opacity = (1 − smoothstep(fadeStart, fadeEnd, d)) · pose.opacity`; the opacity goes to the card material and its back material; cards with `opacity ≤ 0.004` are hidden. The fade uses real transparency (no fog colour veil) so alpha exports stay clean.
4. Update the backdrop.
5. Clear color: `matteColor` (opaque) or `(0,0,0,0)` (transparent).
6. `renderer.render(scene, camera)`.

## 8. Frame pipeline in `AppController`

`regenerateFrames()`:

1. `token = ++frameToken`, freeze photos and options, determine `longSideForCount(total)`.
2. Build the cache key of every photo; delete entries that no longer match; reuse existing entries.
3. Draw missing cards one by one. Every 4 cards the main thread gets control back (`yieldToMain`), every 24th additionally waits for a paint (`yieldForPaint`, max. 34 ms). After each yield, abort if `token` is outdated.
4. Write the result into the cache, set `frames`, `busyFrames = false`, `scene.setCards(frames, layout, frameSettings)`, render one frame, update the view.

## 9. Export

Details on profiles, alpha, bitrate and verification: [EXPORT.md](EXPORT.md). The short version:

- `detectCapabilities(resolution, fps, force, aspect)` checks `canEncodeVideo(codec, { width, height, frameRate, quality, alpha })` for every profile (result cached per resolution/FPS) and whether MediaRecorder is available.
- `resolveExportPlan(exportSettings, caps, hasBackground, duration)` picks the profile (“Auto” with a fixed order), decides alpha/opaque, sets the matte colour and produces all wording (`summary`, `quickSummary`, `hint`, `hintLevel`, `warnings`, `blockingReason`). The view only displays this wording.
- `exportVideo()` switches the renderer to the target size with `dpr = 1`, renders every frame with `t = i / fps` and hands it to `mediabunny` (`CanvasSource`, `Output`, `WebMOutputFormat`/`Mp4OutputFormat`). After completion or cancel the preview size is restored.
- Progress goes to the view via `onProgress` (phases: `prepare`, `encode`, `finalize`, `done`); cancel via `AbortSignal` throws `ExportCancelledError` and cleans up the muxer.

## 10. User interface (`ui.ts`)

- **Bindings:** `[data-setting]` elements are registered once at start (sliders and colour pickers on `input`, otherwise `change`). `output[data-output]` shows formatted numbers (table `OUTPUT_FORMATTERS`).
- **Export controls:** live once in `<template id="tpl-export-controls">` and are cloned into the panel and the dialog; both stay in sync through the same setting path.
- **Reset:** the button `#btn-reset-settings` in the panel's “Reset” section calls `controller.resetSettings()`; `syncExport()` disables it while an export runs, so settings cannot change mid-export.
- **Photo list:** rebuilt on every change (thumbnail, number, name, ↑/↓/✕). Sorting via HTML5 drag & drop; file drops from outside reach `addPhotoFiles` through the `window` listener.
- **Dialog:** `<dialog>` with `showModal()`; closing via ✕, “Close”, click on the backdrop or Escape (locked during an export).
- **License dialog:** separate file `licenseDialog.ts`, content from `licensing.ts`; opened via all elements with `[data-open-license]`.
- **Keyboard:** `ownsKeyboard()` keeps form fields, links and buttons out of the global shortcuts. Open dialogs (`dialog[open]`) lock all shortcuts.
- **Export status:** `renderPanelQuick()` keeps the panel line under “Export” in sync: plan (incl. estimated file size), during export `Export running: …% · frame … · ETA …` (from `onExportProgress`), afterwards `Last export: …` (from `controller.lastExport`; reset on plan changes and when the dialog opens). The controller keeps the running plan in `activePlan`; export settings in panel and dialog are disabled during the export. `updateTabHint()` reacts to `visibilitychange` and `onExportProgress`: when `document.hidden`, `#export-tab-hint` (fixed between dialog body and footer) shows a note – WebCodecs “still running”, MediaRecorder as a warning. The first progress event scrolls the progress block into view.
- **Responsive panel:** `setupResponsivePanel()` observes `matchMedia('(max-width: 920px)')` and collapses the panel on narrow screens (state class `panel-collapsed` on `#app`). The ☰ button opens/closes the drawer; `#panel-backdrop` (visible on mobile only) closes it on tap/click. The class `ready` is only set after the first state, so the width transition is not visible on load. Drag sorting stays for mouse users; ↑/↓ are the touch way.

## 11. Memory management

| Resource | Lifetime | Release |
| --- | --- | --- |
| `ImageBitmap` per photo | until removal/clear | `bitmap.close()` in `removePhoto`, `clearPhotos`, `dispose` |
| `ImageBitmap` background | until removal/replacement | `old.close()` or `clearBackground` |
| Frame canvas | in `frameCache` as long as the key matches | on new frame generation, `clearPhotos`, `dispose` |
| Atlas textures, materials, geometries | until the next `setCards` | `disposeCards()` incl. counter |
| Backdrop texture and material | until removal | `disposeBackdrop()` before `bitmap.close()` |
| Export blob | until download | object URL is released after 60 s |
| Title/photo list DOM | rebuild on `photos` | old nodes are replaced |

When switching from 217 to 5 photos, no textures or meshes remain according to the test (`getStats()`, `getAtlasTextureCount()`).

## 12. Testability

- `window.__photoApp = { controller, ui }` (intended read-only for tests): tests read `settings`, `layout`, `scene.getCardCount()`, `scene.getMeshCount()`, `scene.getAtlasTextureCount()`, `scene.getStats()`, `getPlan()`, `frames`.
- Visible states are reachable through fixed IDs (`#export-dialog`, `#license-dialog`, `#export-plan-summary`, `#export-alpha-hint`, `#export-result`, `#btn-panel`, `#btn-reset-settings`, …).
- Determinism: same seed, same photos and same settings give the same layout, the same motion (closed-form per loop position `u`) and the same frames (canvas drawing without randomness except the seed-based paper grain).
- Motion modes: checked in `tests/unit/motionModes.test.ts` and in the browser test "Motion modes: rain, pile, orbit, carousel, bloom, wave, warp, flipbook, vortex, ferris and drift move cards or camera, loop seamlessly and render non-empty frames".
- Card backs and video formats: checked in unit tests (`capabilities.test.ts`, `motionModes.test.ts` pile stacking) and in the browser test "Card backs (white, same photo, another photo) show when a card turns away; portrait/square format changes preview, plan and export", which also runs a real 720×1280 portrait export.

## 13. Known design debt

See [REVIEW.md](REVIEW.md), section 2: `AppController` and `AppUi` are large, `SceneManager` keeps a small copy of the last frames, the setting paths are strings. These points are noted deliberately for a later refactor.

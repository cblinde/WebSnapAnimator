# Test report – Polaroid Flythrough v0.8.0

Status: 25.12.2026 · Tested version: 0.8.0 · Result: **all automated tests passed** (67/67 unit, 40/40 browser E2E) plus manual checks of the installer, mini web server, LAN mode, release zip and screenshots.

Last full browser test run: 2026-12-25T22:31:47Z (report: `tests/e2e/artifacts/report.json`, log: `tests/e2e/artifacts/e2e.log`).

> Changes since the first test report: independent review ([REVIEW.md](REVIEW.md)) with fixes (Space key on buttons, MediaRecorder no longer advertised as alpha-capable, export wording in the plan, dead code removed), license information in the app and repository, detailed documentation, **phone support** (responsive drawer panel, touch sizes, PWA manifest and icons, `--lan` mode in the server, `Phone.cmd`), **export dialog for long exports** (estimated file size before the start, live panel line, tab-in-background hint) and **gentle sway reimplemented** (analytic ellipse path, calm heading). That made 51 unit tests and 34 instead of 29 browser tests. After that: **speed slider** (0.25–3×, video length = duration ÷ speed), **upright background image** and **effective parallax** (user feedback, see section 7, items 10 and 11) – 53 unit tests and 37 browser tests. Now: **reset settings to defaults** (new "Reset" panel section, button "Reset settings to defaults"; a new browser test sets many options away from default plus a background image, clicks the button and checks that every setting is back at its default while photos and the background image stay) and **complete English translation** of the UI, all messages, the server/script output and the documentation (version 0.6.0), **four motion modes** for the spatial layout (Rain, Pile, Orbit, Carousel), **card backs** (white paper / same photo / another photo), **video formats** (landscape 16:9, portrait 9:16, square 1:1 with a matching preview), speed up to 8× and a fixed pile stacking. Result: 63 unit tests and 40 browser tests. Latest (version 0.7.0): **three new motion modes** – Bloom (photos burst out of a cluster and gather back), Wave (photos float on a rippling sheet) and Warp (photos rush past the camera) – so there are seven motion modes; result: 66 unit tests and 40 browser tests. Latest (version 0.8.0): a **Flipbook** motion mode (thumb cinema: all photos share one spot, one card flips up, holds briefly and flips away while the next card flips up, in order, all photos once per loop) – eight motion modes in total; result: 67 unit tests and 40 browser tests. See also section 7.

## 1. Test environment

| Component | Value |
| --- | --- |
| Operating system | Windows (Git Bash), project at `Z:\Tools-DEV\WebPhotoFlythrough` |
| Node.js / npm | v26.12.1 / 12.2.0 |
| Browser | Google Chrome 159.0.8154.113 (headless, WebGL via SwiftShader – software rendering) |
| Browser automation | `playwright-core` 1.66.1 with the already installed Chrome (no browser download) |
| Video check | ffmpeg/ffprobe (build 2023-08-30, libvpx-vp9 decoder) |
| Build | TypeScript 5.9.3 (`tsc --noEmit`), Vite 8.4.6 |
| Libraries | three 0.188.0 (MIT), mediabunny 1.66.8 (MPL-2.0) |

Note: the browser tests ran headless with software WebGL. Export times are therefore **conservative upper limits**; on a computer with a GPU they are usually shorter. Real GPU acceleration, Firefox and Safari were not tested (see section 11).

## 2. Overview

| Check group | Tool | Result |
| --- | --- | --- |
| Typecheck + production build | `npm run build` | passed (`tsc --noEmit` without errors, Vite build in ~0.3 s, bundle 852 kB / 220 kB gzip, `dist/licenses/` with 4 files) |
| Unit tests | `npm test` (Vitest) | **67/67 passed** in 8 files |
| Browser end-to-end tests | `npm run test:e2e` | **40/40 passed**, no console/page errors, no external requests |
| Installer / setup | `node scripts/setup.mjs` | passed (detects installed dependencies and an up-to-date build; log in `logs/install.log`) |
| One-click script + server | `Polaroid-Flythrough.cmd --port=5182 --no-open` | passed (start, delivery, MIME types, SPA fallback, 404, traversal protection) |
| Release zip | `npm run release` | created and checked as standalone runnable (section 8) |
| Visual check | 18 screenshots in `tests/e2e/artifacts/` | done (empty state, loaded, frames off, background, export dialog, 4K, 217 photos, panel collapsed, 1 photo, license dialog, 4 phone views at 390×844: empty, drawer, export dialog, stage, plus export plan with estimated size and tab hint with hidden tab) |
| Long exports | Export 7/8 (4 s alpha export, `document.hidden` emulated) | passed: estimated file size in the plan (2.11 MB), live panel line ("Export running …", "Last export …"), export settings locked, hint in the dialog while the tab is hidden (WebCodecs keeps running, 120 frames, `alpha_mode=1`), warning for MediaRecorder |
| Phone / LAN | Phone context in Chrome (390×844, touch, 2× DPR) + `serve.mjs --lan` | passed (tests 29–31): drawer, backdrop, no overflow, touch sizes, manifest/icons, touch upload, sorting via ↑/↓, frame switch, alpha export in portrait |
| Reset settings | Test 37 (button "Reset settings to defaults") | passed: all settings back at their default values, photos and background image stay, plan and UI follow |
| Motion modes | Test 38 (Rain, Pile, Orbit, Carousel, Bloom, Wave, Warp, Flipbook) | passed: cards or camera move between two times, the cycle wraps seamlessly, the frame is not empty, info line shows the mode; distance fade off and own fade edges respected |
| Card backs & video format | Test 39 (white / same photo / another photo; portrait / square / landscape) | passed: back faces show when a card turns away (pixel probe front and back), preview shape, labels and plan follow the format, real 720×1280 portrait export with alpha verified by ffprobe |

Unit tests in detail:

| File | Tests | Content |
| --- | --- | --- |
| `tests/unit/math.test.ts` | 3 | Deterministic PRNG, seed hashing, clamp/lerp/smoothstep/mod |
| `tests/unit/layoutEngine.test.ts` | 11 | Determinism, seed change, count 0/1/250, tunnel period, shot distance, clearance ellipse, overlap damping, tilt/scale limits, wrap distance |
| `tests/unit/cameraRig.test.ts` | 11 | Seamless loop (position/tangent), flight direction −Z, clearance, shot start/end, sway/roll, look-ahead, fade range, 0 photos without NaN, ellipse sway with constant forward speed and calm heading (tunnel and shot), amplitude limits, speed factor (twice the speed = twice the flight speed, half the time = half the path, loop seamless after duration ÷ speed, shot at its end afterwards) |
| `tests/unit/motionModes.test.ts` | 13 | Mode flags and loop flag; determinism and no NaN with 0 and 200 cards; rain: cards in front of the camera, fall downwards, fade at the edges, wrap seamlessly, periodic, still camera; pile: top view, cards fly in from alternating sides, land in order and stay on the heap, fade-out at the end; orbit: camera circles once per loop, cards face outward; carousel: ring, outward facing, quarter turn after a quarter and full turn per loop, tiers; speed factor scales the playback rate; pile stacking (each later overlapping card rests one layer above every earlier card, small tilt); bloom: gather in the centre, burst at half a loop, come back, face outward, fixed camera, seamless; wave: grid spot kept, bob in y and depth, opaque, camera in front, seamless, wider sheet with more cards; warp: far behind, rush towards the camera, fade at both ends, never at the camera, camera at z = 0, seamless; flipbook: all cards on one spot with the same scale, exactly one card on screen in slot order, flip up (edge-on -> upright), hold, flip away (-> edge-on), invisible handover, last card ends edge-on, single photo always on screen, fixed camera, seamless loop; distance fade off in the motion modes (rain, orbit, pile, carousel, bloom, wave stay opaque with a short corridor fade range; tunnel and shot still fade) |
| `tests/unit/atlas.test.ts` | 4 | Single card, 250 mixed cards without overlap, 1/200 case, error when a card is too large |
| `tests/unit/frameGenerator.test.ts` | 3 | Caption formats, adaptive texture edge length, cache key |
| `tests/unit/capabilities.test.ts` | 17 | Profile choice (alpha/opaque/background), replacement background hints and warnings, hint levels/summary, block when a profile is unsupported, MediaRecorder never transparent, bitrate heuristic, estimated file size (`bitrate × duration / 8`, in both summaries), file name, speed factor in the export plan (duration ÷ speed, frames, size); video formats landscape/portrait/square (sizes, labels, plan, file name) |
| `tests/unit/licensing.test.ts` | 5 | App license matches `package.json`/`author`, software list = dependencies from `package.json`, versions = `package-lock.json`, runtime licenses (MIT/MPL-2.0) and text files named, entries complete |

## 3. Browser end-to-end tests (40/40)

Procedure: `node tests/e2e/run-e2e.mjs` starts the bundled server on port 5199, opens the built app in Chrome (1440×900), loads test images (JPEG, PNG, WebP, AVIF; portrait/landscape/square/wide) and checks the exported files with ffprobe/ffmpeg. Then it starts the server additionally with `--lan` (port 5205) and opens the app in a phone context (390×844, touch, 2× pixel density). Result file: `tests/e2e/artifacts/report.json`.

| # | Test | Result | Duration |
| --- | --- | --- | --- |
| 1 | App starts: version v0.8.0, empty state, `scene.background = null` | PASS | 26 ms |
| 2 | Renderer: `alpha: true`, `premultipliedAlpha: false`, `preserveDrawingBuffer: true`, WebGL2 | PASS | <1 ms |
| 3 | File picker: 7 images (JPEG/PNG/WebP/AVIF) + 1 invalid file → 7 photos, toast with "skipped" | PASS | 788 ms |
| 4 | Frames: aspect ratio preserved, portrait/landscape mixed, sizes exactly 1136×907 (landscape) and 795×1248 (portrait) | PASS | 3 ms |
| 5 | Frames off: borderless card (1024×683, aspect ratio 1.499), hint visible, fields disabled, dispose counters increase; on again | PASS | 501 ms |
| 6 | Frame parameters live: border width 2, caption "File name", paper color, gloss 1 → material roughness 0.5 | PASS | 1485 ms |
| 7 | Order: shuffle, reverse, move, remove via list button, rebuild | PASS | 861 ms |
| 8 | Seed: deterministic, "Reroll" changes the layout, returning to the seed restores the layout exactly, mesh follows layout | PASS | 321 ms |
| 9 | Spread/spacing/tilt/mode: tunnel period 30 for 6 photos × 5, shot travel distance 40, clearance kept | PASS | 210 ms |
| 10 | Transport: play/pause, timeline scrubbing (2.0 s), loop off → stop at the end, loop on → wrap in the tunnel, keyboard (Space on the stage, F, L) | PASS | 3352 ms |
| 11 | Drag & drop: overlay appears, file is added as a photo | PASS | 92 ms |
| 12 | Background image: backdrop is a camera child, status, export plan opaque (MP4 H.264), remove → transparent again (WebM VP9) | PASS | 1033 ms |
| 13 | Export dialog: 6 profiles, plan, alpha hint "Transparency on"; MP4 H.264 without background → warning "No alpha … replacement background #101014"; panel/dialog in sync | PASS | 421 ms |
| 14 | Export 1: HD 1280×720, 30 fps, 2 s, WebM VP9 **with alpha** (section 4) | PASS | 2061 ms |
| 15 | Export 2: Full HD 1920×1080, 30 fps, 1.5 s, MP4 H.264 with background image | PASS | 1736 ms |
| 16 | Export 3: HD 1280×720, 24 fps, 1 s, MP4 H.264 with matte #101014 | PASS | 1101 ms |
| 17 | Export 4: 4K 3840×2160, 24 fps, 1 s, WebM VP9 opaque, UI responsiveness (section 4) | PASS | 3746 ms |
| 18 | Export 5: MediaRecorder fallback, HD 1280×720, 24 fps, 1.5 s real time; hint "No alpha … #101014" (warn level), plan opaque, file name without `_alpha`, warnings "real time" + "alpha" | PASS | 2107 ms |
| 19 | Export 6: cancel via cancel button, result "Export cancelled.", start active again, preview canvas = stage | PASS | 2066 ms |
| 20 | Collapse/expand panel: stage gets wider, renderer and canvas follow | PASS | 743 ms |
| 21 | Appearance: ACES on/off (tone mapping 0 ↔ 4), exposure, fade off → opacity 1 | PASS | 409 ms |
| 22 | Camera parameters: FOV 70 in the renderer, look-ahead 7, fade range = spacing × (2 + 12 × strength), roll within amplitude | PASS | 205 ms |
| 23 | Fast frame changes: last value wins, 7 cards, atlas ≤ 2 textures, dispose counters increase | PASS | 861 ms |
| 24 | 217 photos (7 + 210 synthetic, portrait/landscape mixed): 217 frames, 217 cards, 4 atlas textures, all positions finite, playback running | PASS | 6990 ms |
| 25 | Reduce to 5 photos: 1 atlas texture, 10 meshes (5 cards + 5 loop copies) | PASS | 266 ms |
| 26 | 1 photo: 1 frame, 1 card, 2 meshes, playback running | PASS | 697 ms |
| 27 | License & Credits: meta (`license=MIT`, author), SPDX comment, footer and empty-state line; dialog with app license, 2 runtime entries (three.js 0.188.0 MIT, mediabunny 1.66.8 MPL-2.0 + source link) and 5 tools; all linked `./licenses/*.txt` via HTTP 200 as `text/plain`; notices content; shortcuts inactive in the dialog; Escape closes | PASS | 192 ms |
| 28 | Keyboard: Space activates a focused button (panel button) and does **not** start playback; on the stage Space toggles play/pause | PASS | 69 ms |
| 29 | LAN mode: `--lan` reports the local URL, phone addresses ("open on a phone in the same Wi-Fi") and firewall note; app, JS, manifest (`application/manifest+json`), icon via HTTP 200; `/package.json` 404; POST 405 | PASS | 2292 ms |
| 30 | Mobile (390×844, touch): panel starts collapsed, no backdrop, no overflow, stage full width, viewport meta (`viewport-fit=cover`), theme meta, phone hint visible; manifest (short_name "Polaroid", `standalone`, 3 icons) and 3 icons via HTTP 200; tapping ☰ opens the drawer (fits the screen, backdrop across full width); touch sizes (buttons ≥ 34 px, selects/seed ≥ 38 px, sliders ≥ 24 px, form font ≥ 16 px); tapping the backdrop closes it | PASS | 1117 ms |
| 31 | Mobile: 3 photos via file input, transport fits portrait, play/pause via tap; open drawer, move photo with ↑ (portrait becomes first), "Frames on" off/on via tap; duration 1 s, HD, 24 fps → plan WebM VP9 transparent 24 frames; export dialog fits portrait, start button ≥ 38 px, hint "Transparency on"; export via tap → download `polaroid-flythrough_1280x720_24fps_webm-vp9_alpha.webm` (VP9 1280×720, 24 frames, `alpha_mode=1`); close dialog | PASS | 2688 ms |
| 32 | Export 7 (long export): HD 1280×720, 30 fps, 4 s, WebM VP9 alpha (120 frames) – export plan shows `file size ≈ 2.11 MB (estimated)` (= `round(bitrate × 4 / 8)`), panel line shows the same plan with `≈ 2.11 MB`; during export panel line `Export running: …% · frame … · tab hidden – still running`, export settings locked in panel and dialog; tab hidden (`document.hidden = true` + `visibilitychange`): hint visible in the dialog and fully inside the dialog, text "keeps running (WebCodecs)", no warn level; export finishes and downloads `polaroid-flythrough_1280x720_30fps_webm-vp9_alpha.webm` (ffprobe: VP9, 1280×720, 120 frames, 4.0 s, `alpha_mode=1`); after switching back the hint is gone, panel line `Last export: …`, controls free; change duration to 2 s → panel line shows the plan again (60 frames) | PASS | 2198 ms |
| 33 | Export 8: MediaRecorder (HD, 24 fps, 2 s) – tab hidden: yellow warning ("real-time capture … may now stutter or drop frames"), panel line with "tab hidden – real-time capture may stutter"; tab visible again → hint gone; cancel → "Export cancelled.", no error | PASS | 438 ms |
| 34 | Speed: 3 photos, duration 14 s, speed 2×, HD/30 fps → plan 7 s / 210 frames; slider and read-out `2.00×`; camera speed = period / 7 s; loop seamless after 7 s (distance < 1e-6); timeline max 7, label `0:00.0 / 0:07`; info line "over 7.0 s (speed 2.00×)"; slider at 0.5× → plan 28 s / 840 frames, timeline 28, label `/ 0:28`, info "over 28.0 s (speed 0.50×)"; back to speed 1×, duration 6 s → 180 frames | PASS | 130 ms |
| 35 | Upright background image: test image (ffmpeg, top red / bottom blue) loaded, preview rendered again, top/bottom pixels read → top red `[255,0,0]`, bottom blue `[0,0,255]` | PASS | 151 ms |
| 36 | Parallax: sky background, sway 0.6, point of maximum lateral offset (camX 0.73) – parallax 0 → shift 0; 0.5 → 5.7 %; 1 → 11.8 % of half the view width, sign opposite to the camera; vertical at sway offset 0.42 → 9.4 % opposite; edge reserve (`scaleX`) grows with the parallax value | PASS | 82 ms |
| 37 | Reset settings: 3 photos and a background image loaded; 28 settings changed away from default (camera, layout, backdrop, render, frame, export incl. 4K/60 fps/MP4) → click "Reset settings to defaults" → `controller.settings` equals the defaults object exactly; toast "Settings reset to defaults."; sliders/outputs back at defaults (speed `1.00×`, seed `4711`, tilt `14°`, gloss `0.35`, parallax `0.5`, frames on); timeline max 14, info line "over 14.0 s (speed 1.00×)"; photos still 3, background image still loaded (status "Background image: …"), alpha badge "Opaque", export plan `1920×1080 · 30 fps · 420 frames` with "opaque (background image)"; button enabled again | PASS | 2046 ms |
| 38 | Motion modes: rain, pile, orbit, carousel, bloom, wave, warp, flipbook with 3 photos, duration 8 s → mode active with 3 cards, info line "· 8.0 s " and "speed 1.00×", scene info names the mode, frame at 45 % of the cycle not empty (opaque pixels read back); rain: a card falls down between t = 0 and 2.4 s, cards in front of the camera, camera at z = 0; pile: camera above the heap, a card flies in from the side; orbit: camera circles above the centre, cards stay still; carousel: cards turn with the rack, camera in front of the rack; bloom: every card bursts outward, all cards gathered in the centre at t = 0, camera in front of the cluster; wave: cards bob with the wave, keep their column, camera in front of the sheet; warp: cards rush towards the camera, stay in front of it, camera at z = 0; flipbook: exactly one card on screen at both times, the page turns between t = 0 and 2.4 s, all cards share one spot, camera in front of the spot; every mode: camera and card poses at t = 8 s equal t = 0 (tolerance 1e-6); then spacing 1.8 / fadeStrength 0.15 in all eight modes: distance fade off, cards away from the mode's own fade edges fully opaque (in flipbook the active card of the current slot); then back to tunnel / 14 s | PASS | 508 ms |
| 39 | Card backs & video format: 3 photos, Orbit; each back option (hidden, white, same, other) → card 0 alone at the origin, front and back view rendered and the centre pixel read back: hidden = transparent and no child mesh, white = paper colour `[246,243,234]`, same = same colour as the front and same atlas rect, other = different atlas rect; then export format portrait (plan 1080×1920, preview 9:16), square (1080×1080, preview 1:1), landscape (1920×1080, preview 16:9) with matching labels; real portrait export HD 720×1280 24 fps 1 s → `polaroid-flythrough_720x1280_24fps_webm-vp9_alpha.webm` (VP9, 24 frames, `alpha_mode=1`), preview back in portrait afterwards | PASS | 2693 ms |
| 40 | No page errors, no console errors, no external requests (also not in the phone context) | PASS | <1 ms |

## 4. Export verification (ffprobe/ffmpeg)

All files are in `tests/e2e/artifacts/`.

| File | Resolution | Codec / container | FPS | Frames | Duration | Size | Alpha |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `alpha_hd_720p_vp9.webm` | 1280×720 | VP9 / WebM | 30/1 | 60 | 2.000 s | 0.99 MB | **yes** – `alpha_mode=1`, alpha plane YMIN 0 / YMAX 255 |
| `opaque_fhd_1080p_h264_bg.mp4` | 1920×1080 | H.264 / MP4 | 30/1 | 45 | 1.500 s | 0.46 MB | no (background image) |
| `matte_hd_720p_h264.mp4` | 1280×720 | H.264 / MP4 | 24/1 | 24 | 1.000 s | 0.18 MB | no (matte #101014 measured in the corners) |
| `opaque_4k_2160p_vp9.webm` | 3840×2160 | VP9 / WebM | 24/1 | 24 | 1.000 s | 1.01 MB | no |
| `recorder_hd_720p.webm` | 1280×720 | VP9 / WebM (MediaRecorder) | timebase 60 | 31 | no duration header (typical for Chrome) | 0.22 MB | tag `alpha_mode=1` (Chromium quirk); alpha plane **fully opaque** (YMIN = YMAX = 255) – the plan was opaque with matte |
| `mobile_hd_720p_vp9_alpha.webm` (test 31, phone context) | 1280×720 | VP9 / WebM | 24/1 | 24 | 1.000 s | 0.26 MB | **yes** – `alpha_mode=1` |
| `long_hd_720p_vp9_alpha.webm` (test 32, tab hidden) | 1280×720 | VP9 / WebM | 30/1 | 120 | 4.000 s | 1.45 MB | **yes** – `alpha_mode=1`; estimate before the start: 2.11 MB |

**Alpha proof (Export 1):** With `ffmpeg -c:v libvpx-vp9 … -vf alphaextract,signalstats,metadata=print` the alpha plane was decoded separately:

| Frame | Time | YMIN | YMAX | YAVG | Meaning |
| --- | --- | --- | --- | --- | --- |
| 0 | 0.0 s | 0 | 255 | 47.2 | transparent background + opaque cards |
| 15 | 0.5 s | 0 | 255 | 35.4 | same |
| 30 | 1.0 s | 0 | 255 | 17.4 | same |
| 45 | 1.5 s | 0 | 255 | 26.7 | same |
| 59 | 1.967 s | 0 | 255 | 43.1 | same (loop end without a gap) |

Also checked: full decoding without errors, progress events (phases `prepare` → `encode` → `finalize` → `done`, frame counter up to 60, ETA present), file name `polaroid-flythrough_1280x720_30fps_webm-vp9_alpha.webm`, automatic download, preview viewport restored (1088×848 at dpr 1, canvas = stage).

**Matte proof (Export 3):** The corners of the decoded frame have the replacement background color (#101014, tolerance 28), no alpha tag in the container → the video is opaque, not black/transparent.

**Background proof (Export 2):** Corners show the background image (not the matte, not black); frame `opaque_fhd_frame.png` shows the backdrop in cover fit without borders, the cards are in front of it.

**4K (Export 4):** 24 frames in **1132 ms** (SwiftShader, opaque, VP9; runs vary between about 880 and 1250 ms depending on machine load). During the export **84 rAF ticks** and progress values from **40 % → 85 % → 98 %** were measured – the UI stayed responsive and the progress bar kept moving. The file was fully decoded as 3840×2160/24 fps/24 frames/1.0 s; `opaque_4k_frame_small.png` shows the frame.

**MediaRecorder (Export 5):** Real-time capture ~1.5 s; 31 frames instead of the planned 36 (real-time fallback under software rendering). The plan was opaque with matte #101014, the dialog showed the warn level "No alpha …" and the warnings about real time and alpha, the file name was `polaroid-flythrough_1280x720_24fps_mediarecorder.webm`. The alpha plane of the capture is fully opaque (255).

**Cancel (Export 6):** 1080p export (240 frames planned) cancelled after ~0.9 s → `ExportCancelledError`, muxer closed cleanly, dialog stays open, start button active again, preview canvas exactly 1088×848, no download.

## 5. Stress case 217 photos

- Upload of 210 additional JPEGs (480×720, 720×480, 720×400) on top of 7 existing photos; `addPhotoFiles` incl. decoding: ~5.1 s. Whole test incl. waiting for frames, checks and playback: 6.4 s.
- Result: 217 photos, 217 frames, 217 logical cards (+ 217 loop copies in the tunnel = 434 meshes), **4 atlas textures**, photo edge length automatically reduced to 476 px, all card positions finite, clearance kept, playback running, no errors.
- Screenshot `09_217_photos.png`.

## 6. License, keyboard and interface (newly checked)

| Check | Result |
| --- | --- |
| License dialog (screenshot `12_license_dialog.png`) | visually checked: title "License & Credits", intro sentence with v0.6.0 and MIT, section "App license", two library cards (three.js 0.188.0 MIT, mediabunny 1.66.8 MPL-2.0 with source link), five tools, links to license texts, footnote, "Close" |
| License texts in the build | `dist/licenses/LICENSE.txt`, `three.js-LICENSE.txt`, `mediabunny-LICENSE.txt`, `THIRD_PARTY_NOTICES.txt`; served via HTTP 200 as `text/plain; charset=utf-8` (test 27) |
| Meta and header | `<meta name="license" content="MIT">`, `<meta name="author" content="Polaroid Flythrough contributors">`, HTML comment with SPDX id (test 27) |
| Footer and empty state | "© 2026 Polaroid Flythrough · MIT License · Third party: three.js (MIT), mediabunny (MPL-2.0)" + "License & Credits" (test 27) |
| Keyboard on a focused button | Space triggers the panel button, playback stays paused; on the stage Space toggles play/pause (test 28) |
| Shortcuts in the dialog | `L` in the license dialog does not change loop; Escape closes (test 27) |

## 7. Manual checks

| Check | Result |
| --- | --- |
| `node scripts/setup.mjs` | "Dependencies are already installed", "Build is up to date", exit 0, log in `logs/install.log` |
| `Polaroid-Flythrough.cmd --port=5182 --no-open` | starts the mini web server, prints URL/folder (call from Git Bash with `cmd //c ".\Polaroid-Flythrough.cmd …"`) |
| `GET /` | 200, `text/html; charset=utf-8`, `Cache-Control: no-cache`, `X-Content-Type-Options: nosniff` |
| `GET /assets/index-*.js` | 200, `text/javascript; charset=utf-8`, full size |
| `GET /assets/nope.js` | 404 |
| `GET /some/deep/route` | 200, `index.html` (SPA fallback) |
| `GET /../package.json` | 404 (no path breakout) |
| `HEAD /` | 200 with correct headers |
| Screenshots | `01_empty`, `02_loaded`, `03_frames_off`, `04_background`, `05_export_dialog`, `06_after_alpha_export`, `07_background_export_done`, `08_4k_done`, `09_217_photos`, `10_panel_collapsed`, `11_single_photo`, `12_license_dialog`, `13_mobile_empty`, `14_mobile_panel`, `15_mobile_export_dialog`, `16_mobile_stage`, `17_export_estimate`, `18_export_tab_hidden` – visually checked (the four phone views at 390×844: no overflow, drawer fully visible, dialogs readable across the screen; 17: plan with "file size ≈ 2.11 MB (estimated)"; 18: hint with hidden tab) |
| Tab hint (visual) | In the first run the hint sat in the scrollable dialog body and was cut off at the bottom. Fixed: the hint sits fixed between the dialog body and the footer (always visible) and the progress block scrolls into view at the first progress. The test checks that the hint is fully inside the dialog; screenshot 18 was checked again afterwards. |
| Phone layout (visual) | In the first run the drawer was photographed during the fade-in animation (0.22 s) and looked cut off on the right; also the select fields in the export dialog were too narrow. Fixed: panel transition active only after the first state (`#app.ready`), form fields in the dialog single-column below 620 px (label above the field), the test waits for the end of the animation. Screenshots checked again afterwards. |
| LAN mode | `node server/serve.mjs --lan`: output contained the local URL, 4 `Phone:` addresses (Tailscale, Ethernet, VMware) and the firewall note. **Limitation of the test environment:** in the sandboxed shell of this computer a `NODE_OPTIONS` loopback preload forces Node to bind to `127.0.0.1` only; the LAN addresses were therefore not reachable from here (the test treats this as an environment limit). Access from a real phone was **not** tested. |
| Release zip | `npm run release` → `release/Polaroid-Flythrough-0.6.zip`; content and start from the unpacked folder checked (section 8) |

### Errors found and fixed during development and review

1. **Tunnel camera ran backwards:** a closed `CatmullRomCurve3` with a linear Z profile produced a loop that went back up after half of it. Fixed with an open spline from u = 0 to 1 with integer harmonics – position and tangent are identical at u = 0 and u = 1. Covered by the unit test "Seamless loop".
2. **Gap at the loop end:** each card existed only once; shortly before the loop switch the view was empty. Fixed with a second loop copy of each card at `z − period`.
3. **Backdrop with borders:** the sky plane was a world object and did not cover the whole image when rolling/tilting; also the cover formula was inverted. Fixed: backdrop is a camera child, cover formula corrected. Screenshot and FHD frame borderless afterwards.
4. **Paper too dark:** light values set to 2.8 / 1.9 / 0.5.
5. **Space on a focused button** toggled play/pause instead of triggering the button (found by the reviewer, see [REVIEW.md](REVIEW.md)). Fixed with `ownsKeyboard()`; test 28.
6. **MediaRecorder advertised as alpha-capable** (found by the reviewer). Fixed: MediaRecorder always counts as opaque (matte), hint and file name adapted; unit test and test 18.
6a. **Phone:** panel transition ran visibly on load and selects in the export dialog were cut off in portrait – fixed (see section 7, "Phone layout").
7. **Export wording in the view instead of the plan**, duplicate ETA/phase labels, dead code, duplicate spline code – cleaned up (REVIEW.md, section 2).
8. **Test robustness:** expectations adapted to documented behavior (not the app), e.g. play progress under SwiftShader.
9. **Gentle sway looked jerky (user feedback):** three causes in `cameraRig.ts`: (a) two superposed harmonics (62 % / 38 %) with offset phases made the lateral motion swing back and forth irregularly, (b) the view direction followed the full path tangent, so the camera yawed up to ±13.6° (about 20°/s, several direction changes per loop), (c) arc-length parametrization of the spline made the forward speed fluctuate by ±2 %. New: analytic path in closed form, one ellipse sway per loop, view with only 25 % of the lateral motion. Measurement in the running browser (7 photos, default values, 14 s): yaw ±2.8° instead of ±13.6°, max 1.24°/s instead of about 19°/s, forward speed exactly 1.7000 u/s, lateral acceleration max 0.147 u/s² with exactly two sign changes per loop. Unit tests in `cameraRig.test.ts`; E2E tests stayed green.
10. **Background image was upside down (user feedback, top and bottom swapped):** the backdrop texture is created from an `ImageBitmap`; WebGL ignores `UNPACK_FLIP_Y_WEBGL` for it, so Three.js uploads the image without a flip and it appeared upside down. Measurement in the preview before: top edge blue `[0,0,255]`, bottom edge red `[255,0,0]`. Fixed: `texture.flipY = false` and mirrored V coordinates of the plane. Afterwards: top red, bottom blue; E2E test 35 checks the pixels.
11. **Parallax invisible (user feedback):** the shift was computed in world units of the backdrop plane (distance 80) and limited to ±10 % of the half size. With default values the camera only sways about ±0.7 units sideways, so the image moved by less than 1 % of the view – not noticeable. Fixed: shift as a share of the visible view, normalized to the largest offset of the current layout and sway value (`rangeX = max(0.25, spreadX · 0.38 · sway)`, same for Y), up to 10 % of `halfW` and 8 % of `halfH` at parallax 1. Measurement (7 photos, sway 0.6, t = 5.75 s, camX = 0.73): parallax 0 → 0 %; 0.5 → 5.7 %; 1 → 11.8 % of half the view width, each opposite to the camera. E2E test 36. With "Gentle sway" 0 the camera sits still in the middle – then the background does not move either; that is intended.
12. **Speed (user request, new control):** new slider `Speed` (0.25–3.00×) in the "Camera" section, default 1.00×. The flight path stays the same, only the tempo changes: video length (and timeline, frames, estimated size) = duration ÷ speed (`flightDuration()` in `types.ts`; used by `CameraRig`, `planForSettings()`, playback and read-outs). The tunnel loop stays seamless for every factor because one full lap is complete after duration ÷ speed. Unit tests (rig and export plan) and E2E test 34.
13. **Reset settings (user request, new control) and English translation (user request):** new panel section "Reset" with the button "Reset settings to defaults" (`AppController.resetSettings()` in `src/app.ts`, bound in `src/ui/ui.ts`). It replaces the whole settings object with a copy of `DEFAULT_SETTINGS`, updates renderer, parallax and camera, rebuilds layout and frames, recalculates the export plan and shows the toast "Settings reset to defaults.". Photos and the background image are content, not settings, so they stay. During an export the button is disabled and `resetSettings()` does nothing. E2E test 37. In the same step the complete UI (`index.html`, `src/app.ts`, `src/ui/ui.ts`, `src/ui/licenseDialog.ts`, `src/export/capabilities.ts`, `src/export/videoExporter.ts`, `src/licensing.ts`), the console output of `server/serve.mjs`, `scripts/setup.mjs`, `scripts/build-release.mjs` and the `.cmd` start scripts, the unit test assertions and all documentation were translated to English; numbers in plan summaries now use a decimal point (`file size ≈ 2.11 MB (estimated)`). Version 0.3.0.
14. **Motion modes (user request, new layout modes):** the mode menu now offers six modes. New: *Rain* (photos fall from top to bottom in front of a still camera, with wobble, rotation flutter and a fade at the top and bottom edges), *Pile* (top view of a heap; photos fly in one after another from alternating sides, tumble and land flat, later cards rest on earlier ones, then the heap fades out), *Orbit* (photos float in a cloud facing outward; the camera circles the cloud once per loop) and *Carousel* (upright photos on a round, tiered rack that turns once per loop). New module `src/scene/motion.ts` (pure, deterministic, closed-form poses; separate seed streams for layout and motion), integrated in `layoutEngine.ts` (layout `seed` and `extent`), `cameraRig.ts` (motion camera poses), `sceneManager.ts` (per-card pose and opacity in `renderAt`), `app.ts` (timeline wraps in every looping mode) and the panel texts. All four modes loop seamlessly over one flight duration. Unit tests in `tests/unit/motionModes.test.ts` (7), E2E test 38. In addition checked by hand in the preview (portrait 434×893) with 9 synthetic photos: rain as upright framed cards scattered over the screen, pile as a flat heap with a card tumbling in from the side, orbit and carousel with cards facing the camera. Version 0.6.0.
15. **Fixes and new options (user feedback, version 0.6.0):** (a) *Pile:* cards lying on top of the heap could sink into cards below – the old lift added only 0.06 per overlapping earlier card while cards were tilted by up to ±0.2 rad, so the planes crossed. Fixed in `motion.ts`: landing-order stacking (every card rests one layer of 0.07 above the highest earlier card whose footprint it overlaps) and a small tilt of ±0.03 rad. (b) *Speed:* the slider range went from 0.25–3× to 0.25–8× for all modes, because Pile, Orbit and Carousel were still too slow at 3×. (c) *Back side (new option under "Polaroid frame"):* Hidden (front only, default), White paper, Same photo, Another photo (the photo of the pool whose card shape is closest, so the image is not squeezed). Every card gets a second, turned child mesh with its own material and geometry (the front mesh stays unchanged); in Orbit and Carousel the far side of the cards now shows the chosen back. (d) *Format (video & preview) (new export setting):* Landscape 16:9 (default), Portrait 9:16, Square 1:1. The resolution labels and the plan show the matching pixel sizes (e.g. HD 1280×720 / 720×1280 / 720×720; 4K 3840×2160 / 2160×3840 / 2160×2160), `main.ts` fits the preview box (`#stage`) into the stage area with the chosen aspect ratio, and the export uses the same size (`resolutionSize()` in `types.ts`, `detectCapabilities(resolution, fps, force, aspect)`). Unit tests: pile stacking (`motionModes.test.ts`) and video formats (`capabilities.test.ts`) → 62 total. Browser test 39 (back pixel probe, preview/plan/labels for all formats, real portrait export). Checked by hand in the preview (434 px wide): pile with stacked cards, carousel with white backs behind the front cards, portrait preview box.
16. **Transparent-looking cards in Rain and Orbit (user feedback, version 0.6.0):** in Rain, and also in Orbit, overlapping cards could look partly transparent. Cause: the distance fade (`fadeEnd = max(6, spacing · (2 + 12 · fadeStrength))`, on by default) is sized from the depth spacing and was applied in the motion modes too. With a small depth spacing (e.g. 1.8) or a low fade strength the fade range became shorter than the rain volume or the orbit cloud: measured in the preview with spacing 1.8 and fadeStrength 0.15 (16 photos, t = 3 s), 11 of 16 rain cards had opacity 0.02–0.96 and all 16 orbit cards 0.32–0.98, so the cards behind showed through. Even at default values a few far rain cards were at 0.97. Fix: `CameraRig.update()` enables the distance fade only for tunnel and shot; the motion modes set `fadeStart = fadeEnd = Infinity` and use only their own opacity (rain edge fade, pile landing fade and heap fade-out). After the fix the preview shows no opacity below 1 in Rain (except the intentional 0.13 at the wrap edges), Orbit, Pile (except the landing fade) and Carousel. Unit test in `motionModes.test.ts` (9th test), and browser test 38 now renders all four motion modes with spacing 1.8 / fadeStrength 0.15 and checks that the corridor fade is off and that cards away from the mode's own fade stay fully opaque. In the same step the LAN browser test was made stable: it waits for the complete server output (the firewall note comes after the phone addresses) instead of checking right after the first "Phone:" line. Version 0.6.0.

17. **More motion modes: Bloom, Wave, Warp (user request, version 0.7.0):** the mode menu now offers nine modes. Three new motion modes in `src/scene/motion.ts` (analytic, deterministic, seamless over one loop, same pattern as the existing four): *Bloom* (the photos start as a tight cluster in the middle, burst out into a wide ball of cards facing outward and gather back in, like a heartbeat; the cards twist out and back; the camera stays in front of the cluster and looks at its centre), *Wave* (the photos float on a sheet in front of the camera facing it; a travelling wave runs across the sheet, so the cards bob up and down and back and forth in depth and lean with the wave; more photos make the sheet wider and move the camera back) and *Warp* (the camera looks straight ahead while the photos rush from far behind towards and past it on different lanes like a flight through a star field; they fade in far away and fade out just before the lens). Added to `LayoutMode` and the mode list (`types.ts`), `MOTION_MODES` / `isMotionMode` and the pose function (`motion.ts`), the camera poses in `CameraRig.motionPose()` (`cameraRig.ts`), the mode names and the panel menu (`ui.ts`, `index.html`; the `wave` card faces the camera, in `bloom` the backs face the camera like in Orbit and Carousel). Unit tests: 3 new tests in `motionModes.test.ts` → 66 unit tests in total. Browser test 38 now covers all seven motion modes and their own fade edges. Checked in the unit tests with numeric checks (bloom distances from the centre at u = 0 / 0.25 / 0.5 / 0.75, outward facing; wave x stays, y/z within amplitude, opaque; warp travel speed, z < 0, fade at both ends, camera at z = 0). In the browser only the automated checks ran (frame not empty, motion between two times, seamless wrap); the look of the three new modes was not judged by eye. Version 0.7.0.

18. **Flipbook motion mode (user request, version 0.8.0):** the mode menu now offers ten modes. New motion mode *Flipbook* (thumb cinema) in `src/scene/motion.ts`: all photos share one spot `(0, 0, 0)` in front of a still camera, with the same scale; each card owns one slot of the loop (`delta = mod(u·n − index, n)`): the active card flips up from below from edge-on (`rx = −π/2`) to upright with ease-out over the first half of its slot, holds upright, then flips away upwards to `rx = +π/2` with ease-in-out over the last 15 %; the waiting cards lie edge-on with opacity 0. At a handover both cards are edge-on, so the swap is invisible; a single photo is always on screen. Added to `LayoutMode` and `MOTION_MODES` / `isMotionMode` (`types.ts`, `motion.ts`), the fixed camera pose in `CameraRig.motionPose()` (`cameraRig.ts`), the mode name and the panel menu (`ui.ts`, `index.html`). Unit test in `motionModes.test.ts` → 67 unit tests in total. Browser test 38 covers all eight motion modes and checks for flipbook: exactly one card on screen, the page turns between the two sample times, all cards share one spot, camera in front of the spot, own opacity rule. In the browser only the automated checks ran (frame not empty, motion, seamless wrap); the look of Flipbook was not judged by eye. Version 0.8.0.

## 8. Release zip

- File: `release/Polaroid-Flythrough-0.8.zip` (version 0.8, app version 0.8.0, 0.67 MB, 2.0 MB unpacked, 84 files).
- Content (folder `Polaroid-Flythrough-0.8/`): `src/`, prebuilt `dist/` incl. `dist/licenses/`, `dist/manifest.webmanifest` and `dist/icons/` (3 PNG), `public/` incl. manifest and icons, `server/serve.mjs`, `scripts/setup.mjs`, `scripts/make-icons.ps1`, `scripts/build-release.mjs`, `Polaroid-Flythrough.cmd`, `Phone.cmd`, `Install.cmd`, `Start.cmd`, `index.html`, `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `README.md`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, `licenses/`, `docs/` (all pages), `VERSION`, `tests/unit`, `tests/fixtures`, `tests/e2e/run-e2e.mjs`.
- Not included: `node_modules/`, `release/`, `logs/`, test artifacts (screenshots/videos).
- Check (version 0.8.0): the zip was unpacked into a temporary folder (84 files, 2.0 MB; top folder `Polaroid-Flythrough-0.8/`). The `VERSION` file inside the zip was "polaroid-flythrough 0.7.0" at version 0.7.0; the 0.8.0 zip was built with the same script. The mini web server check with HTTP 200 for `/`, `/manifest.webmanifest` and `/icons/icon-512.png` was done for version 0.6.0 and not repeated here. Earlier check additionally with a browser smoke test against the unpacked app: dialog "License & Credits" opened (2 runtime entries, footer line, 4 links to `./licenses/*.txt`), all four license texts fetched via HTTP 200 as `text/plain; charset=utf-8` (incl. MPL-2.0 with 16.7 kB); then two photos from the bundled fixtures loaded and export "HD 1280×720, 24 fps, 1 s" → `polaroid-flythrough_1280x720_24fps_webm-vp9_alpha.webm`; ffprobe: VP9, 1280×720, 24 frames, duration 1.0 s, `alpha_mode=1`; no page or console errors. Node.js ≥ 20 is enough for starting; `npm install` is only needed for your own changes/rebuild. `/`, the JS bundle and all license texts were served with 200.

## 9. Reproduction

```bash
npm install
npm run build
npm test            # 67 unit tests
npm run test:e2e    # 40 browser tests, writes tests/e2e/artifacts/report.json
npm run release     # builds release/Polaroid-Flythrough-0.6.zip
```

Requirements for `test:e2e`: installed Chrome or Edge (or set `CHROME_PATH`) and `ffmpeg`/`ffprobe` in `PATH` (without ffmpeg the browser tests still run, the video checks are skipped).

## 10. Artifacts in `tests/e2e/artifacts/`

| File | Content |
| --- | --- |
| `report.json`, `e2e.log` | Result, duration and error messages of all 40 tests, `stressInfo` |
| `01_empty.png` … `18_export_tab_hidden.png` | Screenshots of the checked states (13–16 in phone format 390×844, 2× pixel density; 17–18 export plan with estimate and tab hint) |
| `bg_topred_botblue.png` | Test image for test 35 (top red, bottom blue, generated by ffmpeg) |
| `alpha_hd_720p_vp9.webm`, `alpha_hd_720p_vp9_frame30.png` | Alpha export and extracted frame |
| `opaque_fhd_1080p_h264_bg.mp4`, `opaque_fhd_frame.png` | Full HD export with background image |
| `matte_hd_720p_h264.mp4` | HD export with matte |
| `opaque_4k_2160p_vp9.webm`, `opaque_4k_frame_small.png` | 4K export and downscaled frame |
| `recorder_hd_720p.webm` | MediaRecorder fallback (opaque) |
| `mobile_hd_720p_vp9_alpha.webm` | Alpha export from the phone context (test 31) |
| `long_hd_720p_vp9_alpha.webm` | 4-second alpha export with hidden tab (test 32) |
| `portrait_hd_720x1280_vp9_alpha.webm` | Portrait alpha export 720×1280, 24 fps, 1 s (test 39) |

## 11. Limits of this review

- Only **Chrome 159** was tested (headless, SwiftShader). Firefox/Safari and real GPU acceleration were not tested; the app checks codecs at runtime and shows unsupported profiles in the dialog.
- **4K with alpha** (two parallel VP9 encoders) is implemented, but automated tests only covered HD (alpha) and 4K (opaque).
- MediaRecorder export is real time; Chrome's WebM file lacks the duration header and the frame rate may differ. The alpha plane was fully opaque in the test – the app therefore always plans MediaRecorder as opaque.
- Playback speed with 200+ photos under software rendering says nothing about GPU systems.
- Colors: export with ACES tone mapping is a cinematic look; for color-accurate output turn tone mapping off in the app.
- The license check is a technical check (files present, contents correct, links reachable), not legal advice.
- **Tab in the background:** tests 32/33 emulate the hidden tab via `document.hidden` and `visibilitychange`, not a real tab switch with browser throttling. This is uncritical for WebCodecs (no waiting for `requestAnimationFrame`); the MediaRecorder warning is backed by the known timer throttling of background tabs, but not measured separately.
- **Estimated file size:** the value is bitrate × duration and therefore only a guide (in the test 2.11 MB estimated vs 1.45 MB actual). The real size is shown in the result after the export.
- **Phone:** tested with an emulated phone context in Chrome (390×844, touch, 2× pixel density) against `http://127.0.0.1`, **no real phone** and no iOS Safari/Android Chrome on hardware.
- **LAN access from the phone:** on the test computer access via the LAN address was not possible because of the loopback preload of the test shell (section 7). Server output, delivery via HTTP, manifest, icons and path protection were checked; real access from a second device in the Wi-Fi is open and additionally depends on the Windows firewall permission for Node.js.
- **Export via LAN (http):** not measured separately. The MediaRecorder fallback is expected (real time, opaque) because WebCodecs requires a secure context; the MediaRecorder fallback itself is checked in test 18 (desktop), the alpha export in the phone context in test 31 (via `127.0.0.1`).

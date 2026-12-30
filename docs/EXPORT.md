# Video export – how it works, profiles and verification

This page explains how the video export of Web Snap Animator v0.25.0 works, which profile is chosen when, how alpha is produced, what the replacement colour (“matte”) means and which results the tests delivered.

## 1. Two engines

| Engine | When | Properties |
| --- | --- | --- |
| **WebCodecs + mediabunny** (primary) | when `VideoEncoder` and `VideoFrame` exist and the encoder supports the profile | deterministic (frame i at time `i / fps`), no frame loss, progress and ETA, cancel, real alpha output for VP8/VP9 in WebM |
| **MediaRecorder** (fallback) | when WebCodecs is missing or not supported, or when the profile is chosen explicitly | real-time capture via `canvas.captureStream(fps)`, duration ≈ video length, frames may be dropped, **always opaque** (matte colour) |

The “Export video” dialog always shows which profiles the current browser supports (codec check), what is planned (export plan incl. **estimated file size**) and which warnings apply.

**Which engine runs when:** WebCodecs exists only in **secure contexts** (`https://…`, `http://localhost:…`, `http://127.0.0.1:…`). When the app is opened on a phone via `http://<LAN-IP>:5173/`, `VideoEncoder`/`VideoFrame` are missing; the app then falls back automatically to **MediaRecorder** (real time, always opaque with the matte colour). This is not a setting but a browser rule. For alpha exports over the network the app must be served via HTTPS (e.g. reverse proxy); on the computer itself `http://127.0.0.1:5173/` is enough.

## 2. Flow of an export (WebCodecs)

1. **Plan** (`getPlan()`): `resolveExportPlan()` has fixed profile, size, FPS, frame count, bitrate, alpha/matte and all wording. A blocking plan (profile not supported) prevents the start.
2. **Preparation (staging):** `exportVideo()` remembers the preview size, switches the renderer to `width × height` with `devicePixelRatio = 1` and reports phase `prepare`.
3. **Rendering and encoding, frame by frame:**
   - `t = i / fps` (i = 0 … frames − 1); `scene.renderAt(t, matteColor)` renders exactly this moment. Without a matte the buffer stays transparent.
   - `await source.add(t, 1/fps, { keyFrame: i % round(fps·2) === 0 })` hands the canvas to mediabunny. This produces a keyframe every 2 seconds.
   - After every frame the main thread gets control back (`yieldToMain` via `MessageChannel`), every 4th frame additionally with `yieldForPaint` (waits for `requestAnimationFrame`, at most 34 ms). That keeps the UI responsive even at 4K.
   - Progress: `fraction = min(0.97, (i+1)/frames · 0.97)`, `etaSeconds = elapsed / fraction − elapsed`.
4. **Finalisation:** phase `finalize` at 98 %, `await output.finalize()`, phase `done` at 100 % with message “Done in m:ss · X MB”.
5. **Download:** `downloadBlob()` creates an object URL, clicks a hidden `<a download>` and releases the URL after 60 s. File name: `web-snap-animator_<width>x<height>_<fps>fps_<profile>[_alpha].<webm|mp4>`.
6. **Clean-up (always, also on error/cancel):** restore preview size and pixel ratio, render the preview again. On cancel (`AbortSignal`) the exporter throws `ExportCancelledError`, `output.cancel()` cleans up the muxer; the UI shows “Export cancelled.” and the start button is active again.

### Container

- **WebM:** `WebMOutputFormat` (VP9, VP8, AV1).
- **MP4:** `Mp4OutputFormat({ fastStart: 'in-memory' })` – the index (moov) sits at the start of the file, so players and video editors start immediately. H.264 (AVC) or AV1.

### How does alpha get into the file?

Chrome does not accept `alpha: 'keep'` in the WebCodecs `VideoEncoder` – a single encoder cannot deliver alpha there. mediabunny solves this for VP8/VP9 in WebM as follows: it encodes the alpha plane as a **second VP9/VP8 stream** and writes it into the container as WebM `BlockAdditional` with `AlphaMode = 1`. The plan sets `alpha: 'keep'` on the `CanvasSource` for this (which `canEncodeVideo` confirms) and renders the scene without a matte.

Result (checked with ffmpeg): `alpha_mode=1`, and the separately decoded alpha plane contains transparent pixels (0) and opaque cards (255).

## 3. Profiles

| ID | Label in the dialog | Container | Codec | Alpha | Engine |
| --- | --- | --- | --- | --- | --- |
| `webm-vp9` | WebM · VP9 (alpha possible) | `.webm` | VP9 | **yes** | WebCodecs + mediabunny |
| `webm-vp8` | WebM · VP8 (alpha possible) | `.webm` | VP8 | **yes** | WebCodecs + mediabunny |
| `webm-av1` | WebM · AV1 (no alpha) | `.webm` | AV1 | no | WebCodecs + mediabunny |
| `mp4-avc` | MP4 · H.264 / AVC (no alpha) | `.mp4` | H.264 | no | WebCodecs + mediabunny |
| `mp4-av1` | MP4 · AV1 (no alpha) | `.mp4` | AV1 | no | WebCodecs + mediabunny |
| `mediarecorder` | MediaRecorder · real-time fallback (WebM, no alpha guarantee) | `.webm`/`.mp4` | whatever the browser supports | no (always matte) | MediaRecorder |

The **default profile** of the app is `mp4-avc` (MP4 · H.264). With the default alpha mode `auto` and no background image this gives an opaque MP4 on the matte colour `#101014` plus a warning hint that points to WebM · VP9 for alpha. `auto` stays available as an explicit choice and then prefers WebM VP9 (alpha) when no background image is set, otherwise MP4 H.264.

Resolutions and format: **landscape 16:9** (default) HD 1280×720, Full HD 1920×1080, 4K 3840×2160; **portrait 9:16** swaps the sides (720×1280, 1080×1920, 2160×3840); **square 1:1** uses the short side (720×720, 1080×1080, 2160×2160). `resolutionSize(id, aspect)` in `types.ts` gives size and label; the preview stage takes the same aspect ratio. FPS: 24, 30, 60.

The video length is the **flight duration** = camera duration ÷ speed (`flightDuration()`). Example: duration 14 s, speed 2× → 7 s video with 210 frames at 30 fps. Frames, duration, estimated size and file name follow automatically.

### Codec check

`detectCapabilities(resolution, fps, force, aspect)` asks `canEncodeVideo(codec, { width, height, frameRate, quality: { bitrate }, alpha })` for every WebCodecs profile. The result is cached per resolution/format/FPS; `checkedAt` stores the pixel size of that format. For MediaRecorder the first supported MIME type from `video/webm;codecs=vp9`, `video/webm;codecs=vp8`, `video/webm`, `video/mp4;codecs=avc1`, `video/mp4` is chosen. The profile list in the dialog shows ✓/✗, the tag “Alpha”/“no alpha” and, on errors, the reason as a tooltip.

## 4. Plan and alpha decision

Inputs: export settings (resolution, format/aspect, FPS, profile, alpha mode, replacement colour), capabilities, whether a background image is set, and the duration.

**Alpha mode:**
- `auto` (default): transparency is wanted when **no** background image is set. With the default profile `mp4-avc` the result is then opaque on the matte colour, because MP4 cannot carry alpha.
- `opaque`: the video should be opaque; the replacement colour is used.

### Automatic profile choice

| Situation | Order |
| --- | --- |
| Alpha wanted (`auto`, no background image) | `webm-vp9` → `webm-vp8` → otherwise first supported profile (opaque with matte) |
| Opaque (background image or `opaque`) | `mp4-avc` → `webm-vp9` → `webm-vp8` → `mp4-av1` → `webm-av1` → `mediarecorder` |

### Decision table

| Background image | Alpha mode | Profile can do alpha? | Result | Hint in the dialog | File name |
| --- | --- | --- | --- | --- | --- |
| no | `auto` | yes (VP9/VP8 with WebCodecs) | **transparent** | “Transparency on: … writes real alpha …” (neutral) | `…_alpha.webm` |
| no | `auto` | no | **opaque with matte** | “No alpha with “… ” in this browser. Instead of silently rendering black, … replacement background #101014 …” (warning) + two warnings for MediaRecorder | without `_alpha` |
| no | `opaque` | no matter | **opaque with matte** | “Opaque export selected: the video gets the replacement background …” (info) | without `_alpha` |
| yes | no matter | no matter | **opaque (background image)** | “Background image active: the export is opaque. …” (info) | without `_alpha` |
| – | – | profile not supported | **blocked** | Error message as hint (error), start button disabled | – |

The matte colour defaults to `#101014` (almost black, but not black) and can be chosen in the dialog. **Never** is a black or transparent background produced silently where opacity is expected.

**MediaRecorder is never “transparent”:** alpha with MediaRecorder depends on the browser (Chromium keeps canvas alpha for WebM/VP8/VP9, other engines do not) and cannot be guaranteed. Therefore the app always plans MediaRecorder with matte. In the test the recording did carry the tag `alpha_mode=1` (a Chromium peculiarity), but the alpha plane was fully opaque (YMIN = YMAX = 255).

### Wording comes from the plan

`ExportPlan` contains `summary`, `quickSummary`, `hint`, `hintLevel` (`neutral` | `info` | `warn` | `error`), `warnings`, `blockingReason`, `bitrate` and `estimatedBytes`. The UI only applies classes and text. So hint and warnings cannot drift apart.

**Estimated file size:** `estimatedBytes = round(bitrate × duration / 8)`. It appears in the dialog plan (`… · bitrate ≈ 4.4 Mbit/s · file size ≈ 2.11 MB (estimated)`) and in the panel summary (`… · ≈ 2.11 MB`). The value is a **rough guide**: the bitrate is a quality target for the encoder; the real size depends on the image content (in the test: 2.11 MB estimated, 1.57 MB actual for 4 s HD/30 fps VP9 with alpha). The dialog therefore calls it “estimated”.

## 5. Bitrate

```
base    = clamp(width · height · FPS · 0.16, 4 000 000, 80 000 000)   [bit/s]
factor  = 1.25 for H.264 · 0.70 for AV1 · 1.0 otherwise
bitrate = round(base · factor / 1000) · 1000
```

| Resolution | 24 fps VP9/VP8 | 30 fps VP9/VP8 | 60 fps VP9/VP8 | 30 fps H.264 | 30 fps AV1 |
| --- | --- | --- | --- | --- | --- |
| HD 1280×720 | 4.0 Mbit/s | 4.4 Mbit/s | 8.8 Mbit/s | 5.5 Mbit/s | 4.0 Mbit/s |
| Full HD 1920×1080 | 8.0 Mbit/s | 10.0 Mbit/s | 19.9 Mbit/s | 12.4 Mbit/s | 7.0 Mbit/s |
| 4K 3840×2160 | 31.8 Mbit/s | 39.8 Mbit/s | 79.6 Mbit/s | 49.8 Mbit/s | 27.9 Mbit/s |

The bitrate is a target for the encoder (`Quality`), not a guarantee for the file size. The **estimated file size** before export is `round(bitrate × duration / 8)`; see section 4.

## 6. Progress, cancel, user interface

Progress event (`ExportProgress`): `phase`, `frame`, `totalFrames`, `fraction` (0…1), `etaSeconds`, `elapsedSeconds`, `message`.

| Phase | Display | fraction |
| --- | --- | --- |
| `prepare` | “Preparing” | 0 |
| `encode` | “Encoding · frame x / y” + “frame x / y · ETA m:ss” | up to 97 % |
| `finalize` | “Finalizing · frame y / y” | 98 % |
| `done` | “Done” (bar disappears, result line appears) | 1 |

During the export all export controls, “Close” and ✕ are locked; “Cancel export” appears. Escape and a click on the backdrop do not close the dialog. After completion or cancel the preview is restored; the result shows file name, size, export time in seconds (rounded to whole seconds) and frame count.

**MediaRecorder progress:** real time, message “Real-time capture m:ss / m:ss”, ETA = remaining time.

### Long exports: panel, background tab

- **Panel stays in sync:** The line under “Export” in the panel shows the plan before the start (`quickSummary` incl. estimated size), during the export `Export running: 42% · frame 178 / 420 · ETA 0:05` and afterwards `Last export: file name · size · time`. When the plan changes (duration, export settings, background image), the result line disappears again. Export settings in panel **and** dialog are locked during the export so the shown plan cannot drift away from the running export; the controller keeps the running plan in `activePlan`.
- **Tab in the background:** `visibilitychange` shows a note in the dialog (outside the scroll area, always visible) and in the panel line as long as `document.hidden` applies and an export is running:
  - **WebCodecs:** “The tab is hidden. The export keeps running (WebCodecs) – you do not need to do anything. Just keep the window open until the download starts.” The export keeps rendering and encoding: when `document.hidden`, `yieldForPaint()` switches to `yieldToMain()` (MessageChannel instead of `requestAnimationFrame`), so it does not wait for a display tick. Test Export 7 runs a 4-second export with alpha completely with `document.hidden === true` (download arrives, 120 frames, `alpha_mode=1`).
  - **MediaRecorder:** warning level (yellow): “… Real-time capture (MediaRecorder) may now stutter or drop frames – bring the tab back to the foreground.” Background tabs throttle `setTimeout`, which makes the real-time capture patchy. Test Export 8 checks the warning note and the clean cancel.
- When the tab becomes visible again, the note disappears. After the export the result is shown in the dialog as before and additionally in the panel line.
- **Scrolling:** On the first progress event the dialog scrolls the progress block into view (`scrollIntoView({ block: 'nearest' })`), so percent, frame and ETA are immediately visible in long dialogs.

## 7. Browser compatibility

| Browser | WebCodecs profiles | Alpha (VP9/VP8) | MediaRecorder | Status |
| --- | --- | --- | --- | --- |
| Chrome 159 (Windows, headless, SwiftShader) | VP9, VP8, AV1, H.264 (depending on build), 4K checked | yes, checked | yes | **tested automatically** |
| Chrome 159, phone emulation (390×844, touch, 2× DPR, `http://127.0.0.1`) | as above | yes, checked (HD 1280×720, 24 fps, 1 s, VP9 alpha) | yes | **tested automatically** |
| Phone via `http://<LAN-IP>` (not a secure context) | not available | no | yes (real time, opaque) | expected; MediaRecorder fallback is tested |
| Edge (Chromium, current) | like Chrome | expected yes | yes | expected, not tested separately |
| Firefox (current) | partly (H.264/VP8/VP9 depending on the system) | not planned (WebCodecs alpha limited) | yes, opaque | not tested; dialog shows capabilities |
| Safari (current) | H.264/HEVC, some AV1 | no | yes (MP4) | not tested |

The app does not decide anything based on the browser name. It queries the codecs and shows the result in the dialog. If WebCodecs is missing, the MediaRecorder fallback remains.

## 8. Verified results (Chrome 159, headless)

| Export | File | Resolution | Codec | FPS | Frames | Duration | Size | Alpha |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `alpha_hd_720p_vp9.webm` | 1280×720 | VP9 / WebM | 30 | 60 | 2.000 s | 0.97 MB | yes (`alpha_mode=1`; alpha plane YMIN 0 / YMAX 255 in all samples) |
| 2 | `opaque_fhd_1080p_h264_bg.mp4` | 1920×1080 | H.264 / MP4 | 30 | 45 | 1.500 s | 0.45 MB | no, background image fills the frame |
| 3 | `matte_hd_720p_h264.mp4` | 1280×720 | H.264 / MP4 | 24 | 24 | 1.000 s | 0.19 MB | no, corners ≈ #101014 |
| 4 | `opaque_4k_2160p_vp9.webm` | 3840×2160 | VP9 / WebM | 24 | 24 | 1.000 s | 1.02 MB | no, opaque; 984 ms, 65 rAF ticks during the export |
| 5 | `recorder_hd_720p.webm` | 1280×720 | VP9 / WebM (MediaRecorder) | timebase 60 | 31 | no duration header | 0.23 MB | tag `alpha_mode=1`, alpha plane fully opaque (255) – plan was matte |
| 6 (phone context) | `mobile_hd_720p_vp9_alpha.webm` | 1280×720 | VP9 / WebM | 24 | 24 | 1.000 s | 0.32 MB | **yes** – `alpha_mode=1` |
| 7 (long export, tab hidden) | `long_hd_720p_vp9_alpha.webm` | 1280×720 | VP9 / WebM | 30 | 120 | 4.000 s | 1.57 MB | **yes** – `alpha_mode=1`; estimated was 2.11 MB |
| 8 (portrait format) | `portrait_hd_720x1280_vp9_alpha.webm` | 720×1280 | VP9 / WebM | 24 | 24 | 1.000 s | 0.20 MB | **yes** – `alpha_mode=1` |

Also checked: full decoding without errors, progress phases (`encode`, `finalize`, `done`), ETA present, file names, automatic download, preview restoration, cancel in the middle of the 1080p export, UI responsiveness at 4K, no alpha tags on opaque exports. Export 6 was started in an emulated phone context (390×844, touch, 2× pixel density): dialog fitted the portrait format, export plan and hint “Transparency on”, download and ffprobe ok.

## 9. Limits and notes

- **4K with alpha** (two parallel VP9 encoders) is implemented but was not measured automatically. As expected it is clearly slower than the opaque 4K export.
- **MediaRecorder** produces WebM without a duration header (players show the duration after the first pass) and may miss the frame rate slightly. It is the deliberate fallback for browsers without WebCodecs.
- **Colours:** ACES tone mapping (on by default) is a cinematic look; for colour-accurate output turn it off in the panel under “Appearance”. The background image is always unchanged (no tone mapping).
- **No sound.** Only video tracks are written.
- **Memory:** The whole video is built in memory (`BufferTarget`, MP4 index in memory). At 4K and long videos (e.g. 60 s) several hundred MB can accumulate.
- **Keep the tab visible:** With the MediaRecorder fallback, background tabs are throttled.
- **Estimated file size:** The value before export is bitrate × duration and therefore only a rough guide (deviation in the test about ±30 %, depending on content and alpha). The real size is shown in the result after the export.
- **Tab in the background:** The test emulates the hidden tab via `document.hidden` and `visibilitychange`; real background throttling (timers at ≥ 1 s) was not measured. For WebCodecs this is not critical (no `requestAnimationFrame` wait, MessageChannel yield); for MediaRecorder the warning applies.
- **Secure context (phone/LAN):** WebCodecs and therefore the alpha export work only via `localhost`/`127.0.0.1` or HTTPS. Via `http://<LAN-IP>` the app uses MediaRecorder (real time, opaque). See sections 1 and 7.
- **Phone:** Real-time captures need an active screen and the foreground tab; 4K is slow on phones. Only the emulation in Chrome is checked, not a real device.
- **Test environment:** All times come from headless Chrome with software WebGL (SwiftShader) on the test computer.

## 10. Export from the console (for tests)

In the browser console (or in Playwright) the controller and the plan are available:

```js
const c = window.__photoApp.controller;
c.getPlan();                       // current export plan incl. summary, hint, warnings
c.setSetting('export.profile', 'webm-vp9');
c.setSetting('export.alphaMode', 'auto');
c.getPlan().transparent;           // true = real alpha channel planned
await c.startExport();             // starts export and download
```

The export helper `tests/e2e/run-e2e.mjs` uses exactly this interface and checks the files afterwards with `ffprobe`/`ffmpeg`.

## 11. Adding a new profile

1. `src/types.ts`: add the new ID to `ExportProfileId`.
2. `src/export/capabilities.ts`: entry in `PROFILE_DEFINITIONS` (label, container, codec, extension, MIME, engine, `supportsAlpha`) and, if needed, in `autoProfileOrder()`.
3. `index.html`: add the option to `<select data-setting="export.profile">` inside `#tpl-export-controls`.
4. Extend `tests/unit/capabilities.test.ts` with expectations; run `npm test` and `npm run test:e2e`.
5. For the WebCodecs engine, also extend `ExportCodec` and check whether mediabunny supports the codec/container (`src/export/videoExporter.ts`, `buildOutput`).

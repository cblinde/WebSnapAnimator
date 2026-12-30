# User guide

Everything you need to use Web Snap Animator v0.25.0: starting the app, the interface, every setting, export, keyboard, recipes and troubleshooting.

## 1. What the app does

You load photos. The app turns them into photo cards (paper frames with a caption, switchable) and spreads them out in a 3D space using a seed: either as an endless tunnel that the camera flies through in a loop, or in one of eleven motion modes (Rain, Pile, Orbit, Carousel, Bloom, Wave, Warp, Flipbook, Vortex, Ferris wheel, Drift). Everything can be adjusted live. You export the result as a video in HD, Full HD or 4K – with a transparent background (alpha), with your background image or with a selectable replacement color.

The app runs fully in your browser. Photos are not uploaded. No external files are loaded.

## 2. Starting

**Requirements:** Node.js 20 or newer and a current browser (recommended: Chrome or Edge).

### From the release zip

1. Unpack `release/Web-Snap-Animator-0.25.zip`.
2. Double-click `Web-Snap-Animator.cmd`.
3. The browser opens `http://127.0.0.1:5173/`. If the port is taken, the server uses the next free port and shows it in the window.

The prebuilt build is inside the zip. `npm install` is not needed to start.

### In the project folder

| File | Effect |
| --- | --- |
| `Web-Snap-Animator.cmd` | checks and installs if needed, builds if needed, then starts the server and opens the browser |
| `Phone.cmd` | like above, but the server starts in LAN mode (for phones in the same Wi-Fi, see chapter 8) |
| `Install.cmd` | installs dependencies and rebuilds (`--force` forces a reinstall, `--rebuild` forces a rebuild) |
| `Start.cmd` | starts only the server |
| `npm run serve -- --port=5180 --no-open` | start the server by hand (`--port`, `--dir`, `--no-open`, `--lan`, `--host=<address>`) |
| `npm run serve:lan` | start the server in LAN mode without opening a browser |

By default the server listens only on `127.0.0.1` (not reachable from the network). With `Phone.cmd` or `--lan` it is reachable on the local network (chapter 8). Stop it with `Ctrl+C` in the window.

### Browser

**Chrome 159** is tested (also headless). Edge uses the same engine and should work the same way. Firefox and Safari are not tested; the export dialog shows which codecs are available in each browser and falls back to MediaRecorder if needed.

## 3. The interface

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Top bar:  Web Snap Animator v0.25.0   [Add photos] [Export video] [☰] │
├───────────────────────────────────────────────┬─────────────────────────┤
│                                               │  Panel (settings)       │
│  Stage: 3D preview (canvas)                   │  Photos / Background    │
│  · empty state with "Select photos"           │  Photo frame         │
│  · checkerboard = transparent (no background) │  Spatial layout         │
│  · status pill "Generating frames …"          │  Camera / Appearance    │
│  · scene info (bottom left)                   │  Export                 │
│  · transport bar at the bottom: ▶ ──timeline── Loop │ Reset / footer   │
└───────────────────────────────────────────────┴─────────────────────────┘
```

- **☰** collapses and expands the panel. The stage gets bigger; the preview adjusts automatically.
- **Checkerboard** on the stage means: no background image, the scene is transparent. That is the wanted state for alpha exports.
- **Status pill** appears while photo frames are being drawn (a few seconds with many photos).
- **Scene info** shows e.g. "7 photos · 7 cards · Endless tunnel · 1 atlas texture · background: transparent".
- **Toasts** appear at the bottom center and report added photos, skipped files or errors.

## 4. How to use it

### 4.1 Adding photos

- Drag image files onto the window with the mouse. An overlay "Drop photos here" appears.
- Or click "Add photos" (top bar), "Add" (panel) or "Select photos" (empty state).
- **On the phone:** tap "Select photos"; the browser opens the gallery or camera. Dragging onto the window does not exist on a phone. On the start screen the empty state fills the whole area under the top bar, so the button is visible right away without scrolling. In landscape the decorative photo is hidden so the button stays in view.

**Supported formats:** JPEG, PNG, WebP, AVIF. Other files and unreadable images are skipped; the toast gives the count. Each photo gets an object in memory; it is released when you remove the photo.

**Limit:** 400 photos. Further files are skipped with a note. For 200+ photos the app shrinks the frames automatically (see `ARCHITECTURE.md`, section 6) so memory is enough.

**Photo list:** Each row shows a thumbnail, the running number, the file name and three buttons: ↑ (move up), ↓ (move down), ✕ (remove). You can also grab a row at the handle `⋮⋮` or at the thumbnail and drag it to another position (mouse only; on the phone use the ↑/↓ buttons). "Shuffle" rolls the order at random, "Reverse" turns it around, "Clear" removes all photos.

The order defines the number `#01`, `#02`, … and (with caption "File name") the text on the photo.

### 4.2 Background image (optional)

- "Choose image" sets a background image. It is shown upright (top = top) as a full-bleed plane (cover fit, no distortion, no frame) behind the photos and follows the camera, including roll and tilt.
- "Parallax" (0 to 1) moves the image against the camera's sideways motion: 0 = fixed, 1 = clearly visible (up to about 12 % of half the view width back and forth). The effect needs sideways camera motion – with "Gentle sway" above 0 the image slides along in the opposite direction. With sway 0 the camera stays still in the center, so the background does not move either.
- "Remove" deletes the image; the scene is transparent again.

With a background image the export is always opaque. For transparency, remove the background image.

### 4.3 Photo frame

The checkbox **"Frames on"** (also key `F`) turns the frame on and off.

- **On:** Every photo sits in a paper frame: equally wide borders at the sides and top, a wider border at the bottom for the caption. The photo keeps its aspect ratio – portrait and landscape photos give differently shaped cards.
- **Off:** Every photo becomes a borderless card with its original aspect ratio. The frame sliders are grayed out and are not applied.

| Slider | Range | Default | Effect |
| --- | --- | --- | --- |
| Frames on | On/Off | On | Frame or borderless card |
| Border width | 0.3 – 2.5 | 1.00 | Width of the paper borders (and indirectly the caption font size) |
| Paper color | Color picker | `#f6f3ec` | Paper color (light cream) |
| Caption | Off / Number (#01) / File name | Number | Text in the bottom border; text that is too long is shortened |
| Gloss | 0 – 1 | 0.35 | Light gloss gradient on the paper; also lowers the roughness of the material (shinier light) |
| Back side | Hidden (front only) / White paper / Same photo / Another photo | Hidden | What a card shows when it turns away (Orbit, Carousel, Bloom, tilted cards). "Same photo" and "Another photo" (a different photo of the pool with a similar shape) read correctly from behind. |

Paper grain (fine speckles and fibers) and a slight edge darkening are always built in; they are fixed per card, so they do not flicker when the frame is redrawn.

### 4.4 Spatial layout

The first entry of the section is the mode; all other layout sliders follow below it.

| Slider | Range | Default | Effect |
| --- | --- | --- | --- |
| Mode | Endless tunnel / Rain / Pile / Orbit / Carousel / Bloom / Wave / Warp / Flipbook / Vortex / Ferris wheel / Drift | Endless tunnel | Endless tunnel: the layout repeats seamlessly, the camera can fly in a loop. The eleven motion modes are described below. |
| Seed | 0 – 999,999 | 4711 | Starting value for the layout. Same seed + same photos = same layout. "Reroll" picks a random value. |
| Spread X | 1.2 – 6 | 3.20 | Width of the corridor (X direction). In the motion modes it acts only where the matrix below shows a tick. In a portrait or square format the cards are spread more up and down instead of sideways (see the motion modes below) |
| Spread Y | 0.8 – 4.5 | 2.10 | Height of the corridor (Y direction). In the motion modes it acts only where the matrix below shows a tick |
| Depth spacing | 1.8 – 8 | 3.40 | Distance of the cards in the flight direction (Z) |
| Tilt | 0 – 45° | 14° | Maximum rotation of the cards around all axes (Endless tunnel only; not used and hidden in the motion modes) |
| Scale min / max | 0.4 – 1 / 0.6 – 1.6 | 0.72 / 1.08 | Size of the cards; each card gets a value in between |

Below the section there is an info line, e.g. "7 cards in the tunnel (period 23.8 u) · camera: 1.70 u/s over 14.0 s (speed 1.00×)." "u" means world units; the time is the real flight and video length (duration ÷ speed).

#### Motion modes

Rain, Pile, Orbit, Carousel, Bloom, Wave, Warp, Flipbook, Vortex, Ferris wheel and Drift add movement over one cycle (one flight duration; change it with Duration and Speed). The cycle loops seamlessly, so "Loop" keeps them running. They are analytic and deterministic: preview and export show the same movement. Orbit, Carousel, Bloom, Wave, Flipbook, Vortex, Ferris wheel and Drift turn the card fronts to the camera, so the default "Back side: Hidden" never hides a photo. Rain, Pile, Warp and Drift also tilt some cards, and the "Back side" option under "Photo frame" decides whether their back stays hidden, shows white paper, the same photo or another photo. In Pile the cards lie almost flat and later cards always rest one layer on top of earlier cards they overlap, so nothing sinks through the heap. The "Fade" option (distance fade) only acts in Endless tunnel: in a motion mode all cards stay fully opaque and fade only where the mode itself fades them (Rain, Warp and Vortex at their edges, Pile at the landing and at the end of the loop, Flipbook hides the waiting cards). All modes are framed for the chosen video format (landscape, portrait or square), so the scene fits the frame. Narrow formats (portrait, square) spread the cards up and down instead of sideways, where the mode allows it: the tunnel corridor, Rain and Warp lanes, Wave, Ferris wheel, Orbit, Drift, Vortex, Bloom and the Pile camera adapt to the format. Carousel and Flipbook keep their round rack and their single spot. Rain, Pile, Warp and Vortex can show no card for a moment (cards fall out of the frame, fly past the camera or fade at the edge); with a single photo this is most visible.

| Mode | What happens |
| --- | --- |
| Rain (photos fall from top to bottom) | The camera stays still in front of a volume of photos. The photos fall from the top edge to the bottom edge at different depths and lanes, with a soft sideways wobble and a slight rocking like leaves in a light breeze. They fade in at the top and out at the bottom, so the wrap around is invisible. |
| Pile (photos fly onto a heap, top view) | The camera looks down at a heap from above (slightly tilted). One after another, the photos swing in sideways at flight height, drop straight down and land flat on the heap; later cards rest one layer on earlier ones. Only one card is in the air at a time, so with many photos the flights get shorter. After the last card has landed, the heap rests briefly and fades out; then the cycle starts again. |
| Orbit (camera circles floating photos) | The photos float in a loose cloud in the middle. Each one keeps its spot and turns its front to the camera while the camera circles the cloud once per cycle and looks at its centre, with a soft up-and-down drift. You always see the photo fronts, also with only one or two photos. |
| Carousel (photos turn on a round rack) | The photos stand upright on a round rack (up to 10 per tier; more photos get more tiers). The rack turns once per cycle in front of the camera, like a lazy susan; every card turns its front to the camera, so the cards on the far side stay visible as well. |
| Bloom (photos burst out and gather back) | The photos burst out into a wide ball of cards turned slightly outward and gather back in, like a heartbeat, once per cycle. While they gather in the middle the photos fade to transparent, and they fade in again on the way out, so they never bunch up or cut through each other. The cards twist while they fly out and twist back on the way in; the camera stays in front of the cluster and looks at its centre. Every card keeps its front towards the camera. |
| Wave (photos float on a rippling sheet) | The photos float on a sheet in front of the camera, all facing the camera. A travelling wave runs across the sheet from left to right, so the cards bob up and down and back and forth in depth and lean with the wave. With more photos the sheet gets wider and the camera moves back. |
| Warp (photos rush past the camera) | The camera looks straight ahead while the photos rush towards it from far behind at different lanes, turning as they come, and fly past on all sides like a flight through a star field. They fade in far away and fade out just before they reach the lens, so the jump back to the start is invisible. |
| Flipbook (photos flip over one after another in one spot) | A thumb cinema: all photos share one spot in the middle of the frame, in front of a still camera. A card flips up around its bottom edge like a page, holds briefly and flips away around its top edge while the next photo already flips up from below, so there is no empty moment and the pages never cross. All photos run through in order, once per cycle, and the first frame shows the first photo upright. The size is the same for all cards. With few photos each card stays longer; with many the pages flip faster. |
| Vortex (photos spiral upwards like a tornado) | The photos rise around a vertical axis in a funnel: narrow and close to the axis at the bottom, wide at the top. While a photo rises, it turns around the axis like a spiral and twists a little. Photos fade in at the bottom and fade out at the top, so the wrap is invisible. The cards face mostly towards the camera and are turned slightly outward, like the wall of a tornado; the camera stays in front and looks at the middle. |
| Ferris wheel (photos ride a turning wheel and stay upright) | The photos are the gondolas of a big wheel in front of the camera. The wheel turns once per cycle and the cards stay upright all the time, fronts towards the camera, like the gondolas of a Ferris wheel. Up to 12 photos ride on one wheel; more photos get more wheels side by side, and neighbouring wheels turn in opposite directions. |
| Drift (photos float weightless in slow circles) | The photos float in a loose cloud in the middle of the frame, like in a space station. Each one drifts on its own small, slow circle and tumbles gently at the same time. All cards stay fully visible; the camera stays in front and looks at the middle. A calm mode for long videos. |

#### Which sliders act in which motion mode

Each motion mode uses only some of the layout and camera sliders. A tick means the slider changes the look of that mode; a dash means the slider has no effect in that mode. The panel hides a slider while a mode is selected that does not use it. The stored value stays and comes back when you switch to a mode that uses the slider. Endless tunnel and Finite shot use every slider.

| Slider | Rain | Pile | Orbit | Carousel | Bloom | Wave | Warp | Flipbook | Vortex | Ferris | Drift |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Spread X | – | ✓ | ✓ | – | ✓ | – | ✓ | – | ✓ | – | ✓ |
| Spread Y | – | ✓ | ✓ | – | – | – | ✓ | – | ✓ | – | ✓ |
| Depth spacing | ✓ | – | ✓ | – | – | ✓ | – | – | – | – | ✓ |
| Tilt | – | – | – | – | – | – | – | – | – | – | – |
| Scale min / max | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Seed | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Duration | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Speed | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Field of view (FOV) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Gentle sway | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Roll | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Look-ahead | ✓ | – | – | – | – | – | ✓ | – | – | – | – |
| Gently fade out far cards (fade) | – | – | – | – | – | – | – | – | – | – | – |
| Fade strength | – | – | – | – | – | – | – | – | – | – | – |

Notes:

- Tilt does not turn the cards in the motion modes; each mode sets its own card angles. The fade sliders belong to the corridor mode (Endless tunnel) and stay off in every motion mode.
- Gentle sway and Roll act in every mode. In the motion modes the camera drift uses the fixed reference size of the default Spread X and Spread Y, so Spread X and Spread Y never move the camera there; they only change the scene where the mode uses them.
- In Rain and Warp the camera only breathes around a fixed point, so Look-ahead is the only camera slider that changes the aim. In all other motion modes the camera looks at the scene centre.
- Carousel, Ferris wheel and Flipbook build their ring, wheel and spot from the photo count. Spread X and Spread Y do not change them; of the layout sliders only Seed and Scale min / max act on them.
- The layouts follow the video aspect (see above): narrow formats spread the cards up and down. The FOV slider does not change the layout or move the camera; it only zooms the view in every mode.
- Spread X on Pile sets how far away the cards start their flight; it does not change the heap itself.
- The frame settings (when frames are on), Appearance (tone mapping, exposure) and the backdrop parallax act in every mode. Parallax needs sideways camera motion: give Gentle sway a value above 0. Orbit moves the camera by itself, so its parallax works even with sway 0.

For a motion mode the info line is shorter, e.g. "9 cards · Pile · 14.0 s (speed 1.00×).", and the scene info names the mode (e.g. "Carousel").

No card cuts through another card in any mode. Every mode keeps at least the full card diagonal plus a small gap between cards, and takes the real shape (wide or tall) of each photo into account. Clouds, funnels and rings grow when the photos do not fit, so nothing has to overlap even with many photos.

- **Endless tunnel:** cards at the same depth are pushed apart to the sum of their card diagonals, and the clear space around the camera axis follows the largest card, so the camera never clips a photo.
- **Pile:** a card lands on the highest earlier card it overlaps, one layer above it. Only one card is in the air at a time: it swings in sideways at flight height and then drops straight down onto the heap.
- **Orbit, Drift, Warp, Vortex:** each card gets a free spot at a distance of at least its card diagonal plus the neighbour's diagonal from every other card, at all times of the loop. When the space is too small, the cloud or funnel grows.
- **Wave, Carousel, Ferris wheel:** the grid pitch, the tier spacing and the wheel radius follow the projected size of the largest card.
- **Bloom:** the cards fade to transparent while they gather in the middle and fade in again on the way out, so they never bunch up or cut through each other.
- **Flipbook:** each page is hinged at its edge. It flips up around the bottom edge and flips away around the top edge, so the outgoing page stays behind the next one.

Switching between tunnel and the motion modes rebuilds the scene briefly.

### 4.5 Camera

| Slider | Range | Default | Effect |
| --- | --- | --- | --- |
| Duration | 4 – 60 s | 14.0 s | Length of the flight at speed 1×. The real video length is duration ÷ speed. The route stays the same. |
| Speed | 0.25 – 8.00× | 1.00× | Tempo of the camera. The route (the tunnel lap) stays the same and is only flown faster or slower: 2× = half the video length, 0.5× = twice the video length. In a motion mode it sets how fast the loop runs (one loop per flight duration). The export defaults (frames, duration, estimated size) and the timeline follow automatically. The tunnel loop stays seamless at every speed. |
| Field of view (FOV) | 15 – 85° | 50° | Wide angle shows more cards, tele (small value, down to 15°) zooms in strongly, pushes the cards together and crops the edges. Works in every mode: the camera does not move when you change the FOV, the view zooms. |
| Gentle sway | 0 – 1 | 0.60 | Calm sideways glide of the camera: one smooth ellipse per pass (seamless in the tunnel), constant forward speed. The camera looks almost straight along the corridor and leans only slightly into the direction of motion – it does not pan. In the preview never so strong that the camera passes through a card. |
| Roll | 0 – 12° | 4.0° | Gentle tilting of the camera around the view axis |
| Look-ahead | 1 – 10 | 4.5 | How far the camera looks in the flight direction; affects the view of the cards (in the motion modes only Rain and Warp; hidden in the other motion modes) |
| Gently fade out far cards (fade) | On/Off | On | Cards far away fade out softly into transparency. Works in Endless tunnel; the motion modes (Rain, Pile, Orbit, Carousel, Bloom, Wave, Warp, Flipbook, Vortex, Ferris wheel, Drift) keep cards opaque and fade only at their own edges. Hidden in the motion modes |
| Fade strength | 0.15 – 1 | 0.50 | How far the view reaches: end ≈ depth spacing · (2 + 12 · strength). Endless tunnel only; hidden in the motion modes |

Tunnel: position and view direction match exactly at the start and end of the loop.

### 4.6 Appearance

| Slider | Range | Default | Effect |
| --- | --- | --- | --- |
| ACES tone mapping | On/Off | On | Cinematic contrast. Turn off for color-accurate output. |
| Exposure | 0.6 – 1.4 | 1.00 | Brightness of the photos |

The background image is not affected by tone mapping and exposure.

### 4.7 Transport and playback

The transport bar appears as soon as at least one photo is loaded:

- **▶ / ❚❚**: start or pause playback.
- **Timeline**: slider from 0 to the duration; dragging jumps to that point (works while paused too).
- **Loop**: start over at the end (seamless in the tunnel and in every motion mode). Without loop, playback stops at the end.
- **Time label**: `0:03.4 / 0:14.0`.

During an export, playback is paused.

### 4.8 Keyboard

Only applies with a keyboard (computer); not available on a phone.

| Key | Effect |
| --- | --- |
| `Space` | Play/pause – **only** when no control has the focus |
| `←` / `→` | 0.25 s back / forward (also while held down) |
| `L` | Loop on/off |
| `F` | Frames on/off |

Rules:

- When an input field, a select box, a slider or a button has the focus, the keys act only on that element. `Space` or `Enter` then triggers the button (accessibility).
- When a dialog is open (export or license), all shortcuts are off. `Escape` closes the dialog (the export dialog stays open while an export is running).
- `Ctrl`, `Alt` and `⌘` cancel all shortcuts.

### 4.9 License & Credits

In the panel footer and on the start screen there is the line "© 2026 cblinde · MIT License · Third party: three.js (MIT), mediabunny (MPL-2.0)" with the link **"License & Credits"**. The dialog shows:

- the MIT license of the app,
- the two bundled libraries (three.js, mediabunny) with version, license, description and links to the project page, license text and source code,
- the development and test tools (not in the build),
- links to the shipped license texts under `./licenses/`.

Close it with `Escape`, "Close" or a click next to the dialog. More: [LICENSES.md](LICENSES.md).

### 4.10 Reset to defaults

At the bottom of the panel, in the section **"Reset"**, there is the button **"Reset settings to defaults"**. It puts every slider and option back to its default value:

- Camera: duration 14 s, speed 1.00×, FOV 50°, gentle sway 0.60, roll 4.0°, look-ahead 4.5, fade on, fade strength 0.50.
- Spatial layout: seed 4711, mode Endless tunnel, spread X 3.20, spread Y 2.10, depth spacing 3.40, tilt 14°, scale min 0.72, scale max 1.08.
- Background: parallax 0.50.
- Photo frame: frames on, border width 1.00, paper color `#f6f3ec`, caption Number (#01), gloss 0.35, back side Hidden.
- Appearance: ACES tone mapping on, exposure 1.00.
- Export: Full HD, landscape 16:9, 30 fps, codec Automatic, alpha mode Automatic, replacement background `#101014`.

Photos and the background image stay – they are content, not settings. The toast "Settings reset to defaults." confirms the reset. While an export is running, the button is disabled. A short hint under the button explains this behavior.

## 5. Exporting video

### 5.1 Opening the dialog

"Export video" (top bar) or "Open export dialog …" (panel). At the top, the dialog shows the export controls (Resolution, Format, FPS, Codec / container, Alpha mode, Replacement background) – the same ones as in the panel; they stay in sync.

Below that:

1. **Export plan** – one line with everything: resolution, FPS, frames (and duration), profile name, alpha status, bitrate and **estimated file size** (e.g. "file size ≈ 2.11 MB (estimated)"). The value is a guide from bitrate × duration; depending on the image content and alpha, the finished file can be smaller or larger.
2. **Hint box** – colored: neutral ("Transparency on …"), blue (info), yellow (warning), red (error/blocked).
3. **Warnings** – extra points, e.g. real time with MediaRecorder.
4. **Codec check in this browser** – list of all six profiles with ✓/✗ and "Alpha"/"no alpha".
5. Progress bar, percent, phase, frame counter, ETA and message (during the export).
6. Result line with file name, size, export time in seconds and frame count.

### 5.2 Settings

| Setting | Choice | Default | Note |
| --- | --- | --- | --- |
| Resolution | HD · Full HD · 4K | Full HD | The label shows the pixel size for the chosen format (e.g. HD · 1280×720 or HD · 720×1280). 4K needs more time and memory |
| Format (video & preview) | Landscape 16:9 · Portrait 9:16 · Square 1:1 | Landscape | Shape of the video and of the preview: the preview box takes the same aspect ratio and is centred in the stage |
| FPS | 24 · 30 · 60 | 30 | Frames = duration · FPS (rounded, at least 1) |
| Codec / container | Automatic · WebM VP9 · WebM VP8 · WebM AV1 · MP4 H.264 · MP4 AV1 · MediaRecorder | MP4 H.264 | Default is MP4 (plays everywhere, no alpha). For transparency choose WebM VP9 or Automatic. Details below |
| Alpha mode | Automatic (transparent when there is no background image) · Opaque with replacement background | Automatic | "Opaque" forces the replacement color |
| Replacement background (opaque) | Color picker | `#101014` | only effective when opaque without a background image |

Duration and frames follow the camera duration (4 to 60 s) and the camera speed. Example: 14 s at 30 fps = 420 frames; with speed 2× the video is 7 s with 210 frames.

### 5.3 Which profile?

| Goal | Recommendation | Reason |
| --- | --- | --- |
| Overlay for video editors, presentations, web (transparency) | **Automatic** (picks WebM VP9 with alpha) or **WebM · VP9** | real alpha, deterministic frames, good compression |
| Video with background image | **MP4 · H.264** (default) or **Automatic** (picks MP4 H.264) | plays everywhere, small file |
| Video with a black/colored area without transparency | **MP4 · H.264** + "Opaque" | most compatible format |
| Browser without WebCodecs | **Automatic** or MediaRecorder | only option; real time, opaque |
| Small file at the same quality | WebM VP9 or AV1 | AV1 needs more computing time during playback |

**Alpha rules in short:**

- The default profile is **MP4 · H.264** (no alpha). Without a background image the export is therefore opaque on the replacement color, and a warning explains this.
- No background image + alpha mode "Automatic" + profile can do alpha (WebM VP9/VP8 with WebCodecs) → **transparent**, file name ends with `_alpha.webm`.
- No background image + profile cannot do alpha (e.g. MP4 H.264, AV1, MediaRecorder) → **opaque with replacement color**, clear warning. It never silently renders black.
- With background image → **opaque**, the image is part of the video.
- MediaRecorder is **always opaque** (replacement color), even if the file name or Chromium might suggest otherwise.

### 5.4 Starting, watching, cancelling an export

- "Start export" renders the frames and starts the download automatically at the end. The dialog stays open and shows the result.
- "Cancel export" cancels immediately; the message "Export cancelled." appears and the preview is restored. No file is created.
- During the export, the settings in the dialog are locked. The preview may switch briefly to the target size; afterwards it returns to the stage.
- At 4K the interface stays usable; progress and ETA keep updating.

### 5.5 Long exports, background tab and panel

- **Panel stays in sync:** Under "Export" in the panel you see the same state as in the dialog: before the start the plan with the estimated size, during the export `Export running: 42% · frame 178 / 420 · ETA 0:05`, afterwards `Last export: file name · size · time`. As soon as you change the duration, the export settings or the background image, the line shows the current plan again.
- **Settings locked:** While an export runs, the export settings in the panel and in the dialog are locked. That way the shown plan cannot drift away from the running export. Camera and layout sliders (e.g. duration, seed) can still be moved; they affect the preview after the export.
- **Tab in the background (WebCodecs):** If you switch to another tab or window during the export, the dialog shows the note "The tab is hidden. The export keeps running (WebCodecs) – you do not need to do anything. Just keep the window open until the download starts." The export keeps running and the download starts as soon as it is done. When you come back, the note disappears.
- **Tab in the background (MediaRecorder):** With real-time capture, a yellow warning appears instead: the capture may stutter or drop frames. Bring the tab back to the foreground, or cancel the export and start it again.
- **Do not close the window:** Do not close the tab, window or browser during the export – the export runs in the tab and is lost if you do.

### 5.6 File name

```
web-snap-animator_<width>x<height>_<FPS>fps_<profile>[_alpha].<webm|mp4>
```

Examples:

- `web-snap-animator_1280x720_30fps_webm-vp9_alpha.webm`
- `web-snap-animator_1920x1080_30fps_mp4-avc.mp4`
- `web-snap-animator_3840x2160_24fps_webm-vp9.webm`
- `web-snap-animator_1280x720_24fps_mediarecorder.webm`

## 6. Recipes

**Overlay for a video editor (Premiere, DaVinci, CapCut …)**
1. Add photos, set frame and camera (watch the preview).
2. Do not set a background image (the stage shows a checkerboard).
3. "Export video" → "Automatic" → the hint must say "Transparency on".
4. Start the export. Put the `.webm` file with alpha on the timeline above your video material.

**Slideshow with your own background**
1. Choose photos and a background image.
2. Appearance → ACES as you like.
3. Export "Full HD, 30 fps, Automatic" → MP4 H.264. Result: opaque, background full-bleed.

**Endless tunnel with loop**
1. Mode "Endless tunnel" (default).
2. Loop on in the transport bar.
3. Duration e.g. 14 s. Because the period fits the duration exactly, the video repeats seamlessly (especially important for alpha overlays and social media loops). The same holds for every speed value: one lap takes exactly duration ÷ speed.

**One-off video without loop**
1. Mode "Endless tunnel", Loop off.
2. Camera duration = wanted video length. Without loop, playback stops at the end.

**Single photo as a postcard**
1. Add one photo, mode "Endless tunnel".
2. Frames on, caption "File name" or "Number".
3. Short duration (4 s), 4K, alpha or matte – depending on use.

## 7. Problems and solutions

| Problem | Cause / solution |
| --- | --- |
| The browser does not open after double-clicking the `.cmd` | Look at the URL in the window and type it into the browser by hand. The server runs as soon as `URL: http://127.0.0.1:…` appears. |
| "The port is taken" | The server itself searches for the next free port from 5173. Just use the shown URL. |
| "Node.js … missing" | Install Node.js 20 or newer. The installer checks the Node version and writes messages to `logs/install.log`. |
| "Start export" is grayed out | No photo loaded, frames are still being generated, the codec check is still running, or the chosen profile is not supported (red hint). |
| The "Start export" button gives an error message | Read the message in the result box (e.g. encoder not available). Choose another profile or "Automatic". |
| "The tab is hidden" – what happens? | With WebCodecs the export keeps running (you do not need to do anything, just keep the window open). With MediaRecorder (real time) the capture may stutter or drop frames; bring the tab back to the foreground, or cancel and start again. |
| Estimated file size differs from the finished file | The value before the start is bitrate × duration, a guide only. The real size depends on the image content (in the test: 2.11 MB estimated, 1.57 MB actual). After the export, the result line shows the real size. |
| The export is opaque although I wanted alpha | The profile cannot do alpha (MP4, AV1, MediaRecorder) or a background image is set. Choose "WebM · VP9" and remove the background image; the hint box must show "Transparency on". |
| The file is called `…_mediarecorder.webm` and is opaque | The browser has no WebCodecs. MediaRecorder records in real time and gives no guaranteed alpha. For real transparency use Chrome/Edge. |
| The video has no duration in some players | That is common with MediaRecorder WebM (no duration header). After playback, or in a video editor, the duration is calculated. |
| 4K export takes long or stutters | Normal without GPU acceleration. Keep the tab visible and let the export run in Chrome/Edge. Alternatively use Full HD. |
| 4K export with alpha | Works, but is slower (two encoders). Progress stays visible in the interface. |
| A photo is not accepted | Unsupported format (allowed: JPEG, PNG, WebP, AVIF) or the file is damaged. The toast names the file. AVIF needs a browser with an AVIF decoder (Chrome/Edge). |
| Only parts of the photos are visible | 400-photo limit, or in the tunnel `Fade`/`Fade strength` fades out cards far away. Increase the fade strength or turn fade off. (In the motion modes the distance fade is always off.) |
| After removing a photo, the layout of the others changes | The seed stays, but the count changes (the period in the tunnel). With the same count and the same seed, the layout is identical. Existing photos keep their random streams; the overlap damping redistributes. |
| Space does not toggle playback | A control has the focus (e.g. the slider you clicked last). Click on the stage or press `Tab` until nothing is focused. |
| `F`, `L`, `←`, `→` do not work | A dialog is open or an input field has the focus. |
| "Generating frames …" stays for a long time | With 200+ photos all cards are drawn and packed into textures (a few seconds). For small changes afterwards, the cache is used. |
| Mouse wheel / dragging on the stage | The stage is a preview without free camera control; camera and scene are controlled through the panel. |
| Server does not start: "Build not found" | Run `Install.cmd` or `npm run build` in the project folder. |
| Source changes do not show up | Rebuild with `npm run build` and reload the page. The server serves `dist/` and caches files for 1 hour (`index.html` without cache). |
| License link leads nowhere | Only with a manually copied `dist/` without the `licenses/` folder. Always serve the whole `dist/` (or the zip). |
| Phone shows "page not reachable" | Same Wi-Fi? Guest Wi-Fi or AP isolation separates devices. Allow the Windows firewall permission for Node.js (dialog on first start of `Phone.cmd` → "Allow", private networks). Take the right address from the window (`Phone: http://…`), not `127.0.0.1`. |
| Wrong/multiple phone addresses in the window | VPN, VMware or Tailscale adapters show up too. Take the address that fits the Wi-Fi (usually `192.168.x.x`, `10.x.x.x` or `172.16–31.x.x`). The server tries all of them. |
| WebCodecs is missing on the phone / export is opaque | Over `http://<LAN-IP>` the page is not a secure context. The export falls back to MediaRecorder (real time, opaque with replacement color). Real alpha export only on the computer itself (`127.0.0.1`) or over HTTPS. |
| Export on the phone cancels or is very slow | Real-time capture needs the screen on and the tab in the foreground. 4K is too much on a phone – choose HD or Full HD. |
| Dragging in the photo list does not work on the phone | Drag & drop is made for the mouse. The ↑/↓ buttons of each row move the photo. |

## 8. On the phone

The app runs in the phone's browser as long as phone and computer are in the same Wi-Fi. The small server runs on the computer and serves the app; nothing is installed on the phone.

### 8.1 Starting

1. On the computer, double-click **`Phone.cmd`** (or `npm run serve:lan`).
2. The window shows e.g.:
   ```
   URL:    http://127.0.0.1:5173/
   Phone:  http://192.168.1.23:5173/   (open on a phone in the same Wi-Fi)
   ```
3. On first start, Windows may ask for a **firewall permission** → "Allow" (private networks).
4. Type the address `Phone: http://…` into the phone's browser and open it.
5. Done. The browser loads the app; photos stay on the phone and are processed only in the browser.

**Requirements:** phone and computer in the same Wi-Fi; Node.js ≥ 20 on the computer (for the server only); a current browser on the phone (Chrome/Edge/Safari). The computer must run and the server window must stay open.

**If the page does not load:**

- Are both devices really in the same Wi-Fi (not guest Wi-Fi)?
- Firewall: allow Node.js, or start `Phone.cmd` again and confirm the dialog.
- Check the address: several `Phone:` lines appear if VPN/VMware/Tailscale are active. The right one is the Wi-Fi address (e.g. `192.168.1.x`).
- Router setting "AP isolation" / "client isolation" prevents the connection between devices.
- The network profile of the computer in Windows should be "Private" (with "Public" the firewall blocks more strictly).

### 8.2 Using it with your finger

- **Panel:** At start the panel is collapsed so the stage has the whole screen. ☰ at the top right opens the settings as a **drawer**; tapping the dark area next to it closes it again.
- **Buttons and sliders** are enlarged for fingers; sliders can be dragged with the thumb.
- **Photos:** Tap "Select photos" → gallery or camera. Multiple selection is possible if the browser offers it.
- **Order:** In the photo list (panel), move with ↑ and ↓ – dragging with a finger is not intended. "Shuffle" and "Reverse" work by tap.
- **Frames on/off:** In the photo list, ✕ removes a photo; you switch frames in the "Photo frame" section with the checkbox **"Frames on"**.
- **Playback:** Play/pause, timeline and loop are in the bar at the bottom.
- **Dialogs** (export, license) fill the screen and can be left with "Close" or ✕.
- **Keyboard shortcuts** (chapter 4.8) only work on a computer.

### 8.3 Export on the phone

The export dialog is the same as on the computer. But there is one important difference:

| Connection | WebCodecs available? | Export |
| --- | --- | --- |
| `http://<LAN-IP>:5173/` (phone over Wi-Fi) | **no** (not a secure context) | MediaRecorder fallback: **real time**, **opaque** with replacement color, file name ends with `_mediarecorder.webm` |
| `http://127.0.0.1:5173/` or `http://localhost:5173/` (on the computer itself) | yes | WebCodecs export, including real alpha (WebM VP9/VP8) |
| HTTPS (e.g. behind your own web server) | yes, if the browser supports it | WebCodecs export, including alpha |

The codec check in the dialog shows on the phone that the WebCodecs profiles are not available and MediaRecorder is ready as fallback.

**Tips for exporting on the phone:**

- **Keep the screen on** and the app in the foreground – the capture runs in real time; a locked screen or a tab switch cancels it.
- Choose **HD or Full HD**; 4K is slow and memory-hungry on a phone.
- A download is offered; where the file lands depends on the browser (usually "Downloads", on the iPhone in "Files").
- For an **alpha overlay**, export on the computer (there the WebCodecs export runs with transparency).

### 8.4 To the home screen (optional)

The app ships a manifest and icons:

- **Chrome/Android:** ⋮ → "Add to Home screen" / "Install app".
- **Safari/iOS:** Share → "Add to Home Screen".

After that the app starts full screen without browser bars. It still needs the running server in the Wi-Fi – offline use is not built in (no service worker).

## 9. Privacy

- Photos and videos stay on the computer. There is no upload, no account, no analytics.
- On every run, the browser test checks that no request goes to a foreign address.
- External links in the license dialog open only on click.
- By default the server is reachable only via `127.0.0.1`. In LAN mode (`Phone.cmd`), any device in the same Wi-Fi can read it (GET/HEAD only, files from `dist/` only) as long as the window is open. No data is sent to third parties, and photos are not uploaded to the server.

## 10. Further reading

- [README.md](../README.md) – short overview and quick start
- [ARCHITECTURE.md](ARCHITECTURE.md) – structure and algorithms
- [EXPORT.md](EXPORT.md) – export in detail
- [DEVELOPMENT.md](DEVELOPMENT.md) – building, testing, extending
- [LICENSES.md](LICENSES.md) – licenses and third-party notices
- [TEST_REPORT.md](TEST_REPORT.md) – all test results
- [REVIEW.md](REVIEW.md) – review report and actions

---

## Reset button reference

| Element | Text / value |
| --- | --- |
| Panel section | Reset |
| Button | Reset settings to defaults (`#btn-reset-settings`) |
| Hint under the button | All sliders and options go back to the default. Photos and the background image stay. |
| Toast after the click | Settings reset to defaults. |
| Disabled while | an export is running |

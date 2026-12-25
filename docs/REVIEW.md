# Review report – Polaroid Flythrough v0.1.0

Date: 2026-12-25 · Occasion: independent review ("review") of version 0.1.0 before handover.

The review was done by a separate reviewer without write access. They read the whole source code (`src/`, `index.html`, `server/`, `scripts/`, `tests/`), started the built app on a local server and tried six scenarios with their own test scripts in Chrome 159 (headless). They did not run the 27 browser tests of the existing suite again, but relied on the report in `docs/TEST_REPORT.md`.

## 1. Reviewer's assessment (before the fixes)

| Area | Score | Reviewer's reasoning |
| --- | --- | --- |
| Functional coverage (spec) | 8/10 | All requested features exist and work. Two honesty gaps: alpha promises for the MediaRecorder fallback and untested combinations (4K with alpha, other browsers). |
| Design | 6/10 | Works, but two very large classes (`AppController`, `AppUi`) and duplicated responsibilities. |
| Correctness | 8/10 | One reproducible usability bug (Space on a focused button); everything else ran. |
| Quality | 6/10 | About 20–25 % of the lines could be shortened or removed without a change in behavior. |

## 2. Findings and what happened to them

### Fixed in this revision

| # | Finding | Severity | Solution | Evidence |
| --- | --- | --- | --- | --- |
| 1 | **Space on a focused button** did not trigger the button but toggled play/pause. Keyboard users could not use buttons with Space. | Bug (usability) | `src/ui/ui.ts`: new helper `ownsKeyboard()`; input fields, links, buttons, summaries and elements with `role="button"` keep their keys. In addition: global shortcuts pause while keys are held (`e.repeat`) and while any dialog is open (`dialog[open]`). | E2E test "Keyboard: Space activates a focused button (no play toggle)" |
| 2 | **MediaRecorder fallback promised alpha.** Suitability was guessed from the browser identification, the dialog said "Transparency on … real alpha" and the file was named `…_alpha.webm` – that was never guaranteed. | False claim | `src/export/capabilities.ts`: MediaRecorder always counts as "no alpha". Automatic profile selection uses MediaRecorder only as a last resort without any alpha claim. The plan then renders on the replacement color (#101014), says so clearly in the hint and in the warnings, and the file name has no `_alpha`. New profile label: "MediaRecorder · real-time fallback (WebM, no alpha guarantee)". | Unit test "MediaRecorder is never planned as transparent"; E2E test "Export 5" checks hint, warnings, file name and plan; ffprobe of the recording shows a fully opaque alpha plane (YMIN = YMAX = 255) |
| 3 | **Export texts lived in the interface**, not in the export plan. The view filtered warnings by a German text snippet (`w.includes('kein Alpha')`), and hint, quick summary and summary were built in two places. | Maintainability | `ExportPlan` now holds `summary`, `quickSummary`, `hint`, `hintLevel` and `warnings`. The interface only shows what the plan delivers. Duplicate ETA display and duplicated "Preparing" label removed. | Unit tests for hint levels and summaries; E2E tests 13–18 |
| 4 | **Dead interfaces and state** (among others `planSummary`, `FPS_OPTIONS`, `getRenderSettings/getLayout/getSeed`, `exportError`, `LayoutResult.swayX/swayY`, `AtlasPage.size`, phase `'render'`, `.has-photos`). | Quality | Removed. `travelSpeed()` is now used in `ui.ts` instead of writing the formula again. | `tsc --noEmit` with `noUnusedLocals`; unit and E2E tests |
| 5 | **Almost identical spline code** for tunnel and shot in `cameraRig.ts`. | Quality | Shared helper `buildSpline(samples, zOf, latOf)`; behavior unchanged (camera unit tests check loop, clearance, shot end). | Unit tests `cameraRig.test.ts` |
| 6 | **License information was missing** in the app and in the repository. | Functional gap | App license MIT, third-party notices, full license texts, dialog "License & Credits", notes in the footer and the empty state. See `docs/LICENSES.md`. | Unit test `licensing.test.ts`; E2E test "License & Credits" |
| 7 | **Documentation** consisted only of README and test report. | Functional gap | Detailed documentation under `docs/` (user guide, architecture, export, development, licenses, review, test report). See `docs/README.md`. | – |

### Deliberately left open (technical debt)

These points are design/quality topics without an acute bug. They were noted but not reworked in this round, so the tested behavior was not put at risk.

| Finding | Assessment | Recommended next step |
| --- | --- | --- |
| `AppController` carries a lot of responsibility (settings, photos, frame generation, playback, export). | Medium | Extract `FramePipeline` (cache, token, yields) and `ExportJob` (start, cancel, progress) as separate classes; settings via a typed path list instead of strings. |
| `AppUi` bundles many areas (panel, photo list, transport, export dialog, keyboard). | Medium | Split into small units per area (pattern: `src/ui/licenseDialog.ts`). A first step could be a separate `exportDialog.ts`. |
| `SceneManager` remembers `lastFrames`/`lastFrameSettings` only to rebuild the meshes when switching tunnel ↔ shot. | Low | Move the decision into the controller; the scene then owns GPU objects only. |
| 4K **with** alpha and other browsers (Firefox, Safari) are still not checked automatically. | Low (environment) | Export manually on a machine with a GPU and in Firefox/Safari; add the results to `docs/TEST_REPORT.md`. |
| `window.__polaroidApp` exposes the controller for tests. | Low | Set it only in development/test builds (`import.meta.env.DEV` or a test flag). |

## 3. What changes for users

- **MediaRecorder export** now always delivers an opaque video on the replacement color and says so clearly. For real alpha use "WebM · VP9" (or "Automatic").
- **Space** on a focused button triggers the button; only on the stage or on empty areas does it toggle play/pause.
- **License & Credits** is reachable through the footer in the panel and through the empty state.
- The export summary also states the video length (`… frames (0:14) · …`).

## 4. Test status after the revision

| Check | Result |
| --- | --- |
| `npm run build` (typecheck + Vite) | passed |
| Unit tests (Vitest) | **48/48** in 7 files (before 42/42) |
| Browser tests (`npm run test:e2e`) | **29/29** including new license and keyboard tests (before 27/27) |
| Release zip | rebuilt, content and start from the unpacked folder checked (`docs/TEST_REPORT.md`, section 8) |

Details of all measured values: [TEST_REPORT.md](TEST_REPORT.md).

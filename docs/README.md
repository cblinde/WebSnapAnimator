# Documentation – Web Snap Animator v0.20.0

The detailed documentation lives here. Each page answers a different question.

| Document | For whom | Answers |
| --- | --- | --- |
| [README.md](../README.md) | everyone | What is the app, what can it do, how do I start it in 2 minutes? |
| [USER_GUIDE.md](USER_GUIDE.md) | users | Interface, every slider with range and default value, export, keyboard, recipes, troubleshooting |
| [ARCHITECTURE.md](ARCHITECTURE.md) | developers | Modules, data flow, state, algorithms (layout, camera, frames, atlas, scene), memory management, extension points |
| [EXPORT.md](EXPORT.md) | users & developers | Export engines, profiles, alpha decision, codec check, bitrate, progress/cancel, browser compatibility, tested results |
| [DEVELOPMENT.md](DEVELOPMENT.md) | developers | Requirements, scripts, conventions, change workflow, tests, debugging, release zip, server |
| [LICENSES.md](LICENSES.md) | everyone | Licenses of the app and the libraries, obligations and how they are met, where everything is stored, changing the license |
| [REVIEW.md](REVIEW.md) | project owners | Result of the independent review, findings fixed, open design debt |
| [TEST_REPORT.md](TEST_REPORT.md) | everyone | Environment, all unit and browser tests, ffprobe measurements, 217-photo load case, zip check, limits |

## At a glance

- Version 0.20.0 (release file `release/Web-Snap-Animator-0.20.zip`)
- License: MIT; runtime libraries: three.js (MIT), mediabunny (MPL-2.0) – see [LICENSES.md](LICENSES.md)
- Requirements: Node.js ≥ 20, current browser (tested: Chrome 159)
- Start: double-click `Web-Snap-Animator.cmd` (builds only if needed) → `http://127.0.0.1:5173/`
- Phone: double-click `Phone.cmd` → open `Phone: http://<IP>:5173/` on the same Wi-Fi ([User guide, chapter 8](USER_GUIDE.md#8-on-the-phone))
- Tests: 75/75 unit tests, 40/40 browser tests (incl. LAN mode, phone context 390×844, long export/tab hint, speed, background/parallax, reset, eleven motion modes with hidden inactive sliders, card backs, video formats)
- Everything runs locally in the browser: no uploads, no external files at runtime

## Where do I find what in the project?

| I want to … | File / place |
| --- | --- |
| start the app | `Web-Snap-Animator.cmd`, `Start.cmd` |
| open the app on the phone | `Phone.cmd`, [USER_GUIDE.md](USER_GUIDE.md), chapter 8 |
| reinstall or build | `Install.cmd`, `npm run build` |
| understand a slider | [USER_GUIDE.md](USER_GUIDE.md), section 4 |
| know why an export is opaque | [EXPORT.md](EXPORT.md), section 4 |
| understand the code | [ARCHITECTURE.md](ARCHITECTURE.md), `src/` |
| change something and test it | [DEVELOPMENT.md](DEVELOPMENT.md), sections 5–8 |
| check the licenses | `LICENSE`, `THIRD_PARTY_NOTICES.md`, `licenses/`, [LICENSES.md](LICENSES.md) |
| see test results | [TEST_REPORT.md](TEST_REPORT.md); `tests/e2e/artifacts/report.json` is written by a test run |
| build a new release zip | `npm run release` |

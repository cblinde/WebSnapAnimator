# Licenses & third-party notices

This page explains under which license Web Snap Animator is published, which third-party libraries it contains, which obligations follow from that, and where everything can be found in the project, in the build and in the app.

> Note: This summary is not legal advice.

## 1. Quick overview

| Part | License | Where included | Where to read |
| --- | --- | --- | --- |
| Web Snap Animator (own code, documentation, tests) | **MIT** | source code, built bundle | [`LICENSE`](../LICENSE), [`public/licenses/LICENSE.txt`](../public/licenses/LICENSE.txt) (in the build: `dist/licenses/LICENSE.txt`) |
| three.js 0.188.0 | **MIT** | in the bundle (WebGL rendering) | [`licenses/three-LICENSE.txt`](../licenses/three-LICENSE.txt), `dist/licenses/three.js-LICENSE.txt` |
| mediabunny 1.66.8 | **MPL-2.0** | in the bundle (muxer, alpha encoding) | [`licenses/mediabunny-LICENSE.txt`](../licenses/mediabunny-LICENSE.txt), `dist/licenses/mediabunny-LICENSE.txt` |
| Vite 8.4.6, Vitest 5.1.2, @types/three 0.188.0 | MIT | development/test/build only (not in the bundle) | in the respective npm package; overview in [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) |
| TypeScript 5.9.3, playwright-core 1.66.1 | Apache-2.0 | development/test/build only (not in the bundle) | in the respective npm package; overview in [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) |

The full overview with copyright lines: [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md).

## 2. Own license (MIT)

Web Snap Animator is published under the MIT License. In short: anyone may use, copy, change, share and sell the app. The copyright notice and the license text must be passed along. The app comes with no warranty.

- SPDX identifier: `MIT`
- Copyright and creator: `cblinde (Christian Blinde)`; in the interface `cblinde` is used everywhere, the full name `Christian Blinde` appears only in the info dialog (“License & Credits”)
- Copyright line: `Copyright (c) 2026 cblinde (Christian Blinde)`
- Full text: [`LICENSE`](../LICENSE)

The identifier is stored in these places:

| Place | Content |
| --- | --- |
| `package.json` | `"license": "MIT"`, `"author": "cblinde (Christian Blinde)"` |
| `LICENSE` | full MIT text |
| `public/licenses/LICENSE.txt` | copy for the build → `dist/licenses/LICENSE.txt` |
| `index.html` | header comment (`SPDX-License-Identifier: MIT`), `<meta name="license" content="MIT">`, `<meta name="author" …>`, title tooltip on the version badge |
| Panel footer and empty state | line “© 2026 cblinde · MIT License · Third party: three.js (MIT), mediabunny (MPL-2.0)” and button “License & Credits” |
| Dialog “License & Credits” | app license, runtime libraries, tools, links to the license texts |
| `src/licensing.ts` | central data source for the dialog (versions, licenses, links, `APP_AUTHOR = 'cblinde'`, `APP_CREATOR = 'Christian Blinde'`) |
| Source files | header line `// SPDX-License-Identifier: MIT` in all `.ts`/`.mjs` files |
| `docs/LICENSES.md` | this page |
| Release zip | contains `LICENSE`, `THIRD_PARTY_NOTICES.md`, `licenses/`, `public/licenses/` and `dist/licenses/` |

## 3. Obligations from the library licenses

### three.js (MIT)

Obligation: the copyright notice and the permission text must be included with every distribution of the code.

Fulfilled by:

- `licenses/three-LICENSE.txt` (in the repository and in the release zip),
- `dist/licenses/three.js-LICENSE.txt` (shipped with the app; reachable at `http://127.0.0.1:<port>/licenses/three.js-LICENSE.txt`),
- full text additionally in `THIRD_PARTY_NOTICES.md` and `dist/licenses/THIRD_PARTY_NOTICES.txt`,
- display in the “License & Credits” dialog with a link to the text.

### mediabunny (MPL-2.0)

The MPL-2.0 is a file-level license: it applies to the files of mediabunny, not to the own code that works with them. Obligations and how they are met:

| Obligation (MPL-2.0) | Implementation here |
| --- | --- |
| Include the license text (section 3.1) | `licenses/mediabunny-LICENSE.txt` (full MPL-2.0 text, 373 lines), `dist/licenses/mediabunny-LICENSE.txt`, notice in `THIRD_PARTY_NOTICES.md` |
| Inform that the code is under MPL-2.0 | Dialog “License & Credits” (entry “mediabunny · MPL-2.0 · Version 1.66.8”), `THIRD_PARTY_NOTICES.md`, this page |
| Make the source code of the MPL files available (section 3.2) | mediabunny is included **unchanged** from the npm package `mediabunny@1.66.8`. Source code: https://github.com/Vanilagy/mediabunny and https://www.npmjs.com/package/mediabunny/v/1.66.8. The link is in the dialog, in `THIRD_PARTY_NOTICES.md` and in `src/licensing.ts` (`MEDIABUNNY_SOURCE_URL`). |
| No restrictions of third-party rights (section 3.4) | No additional license terms are imposed. |
| Mark changes to MPL files (section 3.3) | There are no changes. |
| Patents (section 5) | No own patents; the patent license of the MPL applies unchanged. |

Because Web Snap Animator (MIT) and mediabunny (MPL-2.0) are separate files that are only bundled together, the own code stays under MIT. Anyone who changes mediabunny itself must disclose those changes under MPL-2.0.

### Development and test tools

Vite, Vitest, TypeScript, playwright-core and @types/three are **not** part of the shipped bundle. They are installed with `npm install` and then live in `node_modules/` with their respective license files. The overview is in `THIRD_PARTY_NOTICES.md`; the dialog lists them under “Development and test tools (not in the build)”.

## 4. What exactly does the app show?

1. **Panel footer** (at the bottom of the settings area) and **empty state** (start screen):
   `© 2026 cblinde · MIT License · Third party: three.js (MIT), mediabunny (MPL-2.0)` and a link “License & Credits”.
2. **Dialog “License & Credits”** (accessible: Escape or “Close”):
   - intro sentence with version and SPDX identifier,
   - section “App license” with copyright, creator line “Creator: Christian Blinde (cblinde)”, short description and link to the MIT text,
   - section “Bundled libraries (included in the build)” with one entry each (name, SPDX identifier, version, description, links to the project page, license text and, for mediabunny, the source code),
   - section “Development and test tools (not in the build)” as a list,
   - links “Third-party notices (overview) as text” and “mediabunny source code (GitHub)”,
   - footnote with the paths of the license texts.
3. **HTML head**: `<meta name="license" content="MIT">`, `<meta name="author" content="cblinde">` and a comment with the SPDX identifier.
4. **License texts in the build**: `dist/licenses/LICENSE.txt`, `dist/licenses/three.js-LICENSE.txt`, `dist/licenses/mediabunny-LICENSE.txt`, `dist/licenses/THIRD_PARTY_NOTICES.txt`. They are served by the bundled server as `text/plain; charset=utf-8` (checked by the browser test).

The data for the dialog is in `src/licensing.ts`. The test `tests/unit/licensing.test.ts` checks that the list matches `package.json` and `package-lock.json` and that the runtime libraries name their license texts correctly. The browser test checks the dialog and that every linked file is reachable.

## 5. Changing or adapting the license

If the app should be distributed under a different license (e.g. proprietary or Apache-2.0):

1. Replace `LICENSE`.
2. Adjust `package.json` → `"license"` and, if needed, `"author"`.
3. Replace `public/licenses/LICENSE.txt` (copy of `LICENSE`).
4. Adjust `src/licensing.ts` → `APP_LICENSE` (name, SPDX, year, copyright holder, short description).
5. Adjust `index.html` → `<meta name="license">`, author meta, header comment, texts in the footer and in the empty state.
6. Adjust `THIRD_PARTY_NOTICES.md`, `README.md`, `docs/LICENSES.md`, `docs/REVIEW.md` and the dialog text in `src/ui/licenseDialog.ts` (“free software under the …”).
7. Adapt `tests/unit/licensing.test.ts` to the new license and run `npm test` and `npm run test:e2e` again.
8. The license texts of three.js and mediabunny **must** stay regardless (MIT and MPL-2.0 respectively).

## 6. Privacy and external services

- At runtime the app loads no external files, fonts or scripts. The browser test checks that no request goes to foreign addresses.
- Photos are processed only in the browser's memory. There is no upload and no backend.
- External links (project pages, license source texts) open only when the user clicks them.
- The mini web server (`server/serve.mjs`) listens only on `127.0.0.1` and serves files from `dist/` only.

## 7. File overview

```
LICENSE                          MIT text of the app
THIRD_PARTY_NOTICES.md           overview of all third-party notices (repository)
licenses/
  three-LICENSE.txt              MIT text of three.js (copy from node_modules/three/LICENSE)
  mediabunny-LICENSE.txt         full MPL-2.0 text (copy from node_modules/mediabunny/LICENSE)
public/licenses/                 copies for the build
  LICENSE.txt
  three.js-LICENSE.txt
  mediabunny-LICENSE.txt
  THIRD_PARTY_NOTICES.txt
src/licensing.ts                 data for the in-app dialog
src/ui/licenseDialog.ts          renders and opens the dialog
dist/licenses/                   copy of public/licenses/ created by the build (part of the release zip)
```

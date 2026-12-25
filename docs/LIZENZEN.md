# Lizenzen & Drittenhinweise

Diese Seite beschreibt, unter welcher Lizenz Polaroid Flythrough steht, welche fremden Bibliotheken enthalten sind, welche Pflichten daraus entstehen und wo alles im Projekt, im Build und in der App zu finden ist.

> Hinweis: Diese Zusammenfassung ersetzt keine Rechtsberatung.

## 1. Kurzüberblick

| Teil | Lizenz | Wo enthalten | Wo nachzulesen |
| --- | --- | --- | --- |
| Polaroid Flythrough (eigener Code, Dokumentation, Tests) | **MIT** | Quelltext, gebautes Bundle | [`LICENSE`](../LICENSE), [`public/licenses/LICENSE.txt`](../public/licenses/LICENSE.txt) (im Build: `dist/licenses/LICENSE.txt`) |
| three.js 0.188.0 | **MIT** | im Bundle (WebGL-Rendering) | [`licenses/three-LICENSE.txt`](../licenses/three-LICENSE.txt), `dist/licenses/three.js-LICENSE.txt` |
| mediabunny 1.66.8 | **MPL-2.0** | im Bundle (Muxer, Alpha-Kodierung) | [`licenses/mediabunny-LICENSE.txt`](../licenses/mediabunny-LICENSE.txt), `dist/licenses/mediabunny-LICENSE.txt` |
| Vite 8.4.6, Vitest 5.1.2, @types/three 0.188.0 | MIT | nur Entwicklung/Test/Build (nicht im Bundle) | jeweils im npm-Paket; Übersicht in [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) |
| TypeScript 5.9.3, playwright-core 1.66.1 | Apache-2.0 | nur Entwicklung/Test/Build (nicht im Bundle) | jeweils im npm-Paket; Übersicht in [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) |

Die vollständige Übersicht mit Copyright-Zeilen: [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md).

## 2. Eigene Lizenz (MIT)

Polaroid Flythrough steht unter der MIT-Lizenz. Kurz gesagt: Jede Person darf die App benutzen, kopieren, ändern, weitergeben und verkaufen. Dabei müssen der Copyright-Hinweis und der Lizenztext mitgegeben werden. Die App kommt ohne Gewährleistung.

- SPDX-Kennung: `MIT`
- Copyright: `Copyright (c) 2026 Polaroid Flythrough contributors`
- Vollständiger Text: [`LICENSE`](../LICENSE)

Die Kennung ist an diesen Stellen hinterlegt:

| Ort | Inhalt |
| --- | --- |
| `package.json` | `"license": "MIT"`, `"author": "Polaroid Flythrough contributors"` |
| `LICENSE` | vollständiger MIT-Text |
| `public/licenses/LICENSE.txt` | Kopie für den Build → `dist/licenses/LICENSE.txt` |
| `index.html` | Kommentar am Dateikopf (`SPDX-License-Identifier: MIT`), `<meta name="license" content="MIT">`, `<meta name="author" …>`, Titel-Tooltip am Versions-Badge |
| Panel-Footer und leerer Zustand | Zeile „© 2026 Polaroid Flythrough · MIT-Lizenz · Dritte: three.js (MIT), mediabunny (MPL-2.0)“ und Schaltfläche „Lizenz & Danksagung“ |
| Dialog „Lizenz & Danksagung“ | App-Lizenz, Laufzeit-Bibliotheken, Werkzeuge, Links zu den Lizenztexten |
| `src/licensing.ts` | zentrale Datenquelle für den Dialog (Versionen, Lizenzen, Links) |
| Quelldateien | Kopfzeile `// SPDX-License-Identifier: MIT` in allen `.ts`/`.mjs`-Dateien |
| `docs/LIZENZEN.md` | diese Seite |
| Release-Zip | enthält `LICENSE`, `THIRD_PARTY_NOTICES.md`, `licenses/`, `public/licenses/` und `dist/licenses/` |

## 3. Pflichten aus den Lizenzen der Bibliotheken

### three.js (MIT)

Pflicht: Copyright-Hinweis und Erlaubnistext müssen bei jeder Weitergabe des Codes dabei sein.

Erfüllt durch:

- `licenses/three-LICENSE.txt` (im Repository und in der Release-Zip),
- `dist/licenses/three.js-LICENSE.txt` (wird mit der App ausgeliefert; unter `http://127.0.0.1:<port>/licenses/three.js-LICENSE.txt` erreichbar),
- vollständiger Text zusätzlich in `THIRD_PARTY_NOTICES.md` und `dist/licenses/THIRD_PARTY_NOTICES.txt`,
- Anzeige im Dialog „Lizenz & Danksagung“ mit Link auf den Text.

### mediabunny (MPL-2.0)

Die MPL-2.0 ist eine Datei-Lizenz: Sie gilt für die Dateien von mediabunny, nicht für den eigenen Code, der mit ihnen zusammenarbeitet. Pflichten und Umsetzung:

| Pflicht (MPL-2.0) | Umsetzung hier |
| --- | --- |
| Lizenztext mitgeben (Abschnitt 3.1) | `licenses/mediabunny-LICENSE.txt` (vollständiger MPL-2.0-Text, 373 Zeilen), `dist/licenses/mediabunny-LICENSE.txt`, Hinweis in `THIRD_PARTY_NOTICES.md` |
| Informieren, dass der Code unter MPL-2.0 steht | Dialog „Lizenz & Danksagung“ (Eintrag „mediabunny · MPL-2.0 · Version 1.66.8“), `THIRD_PARTY_NOTICES.md`, diese Seite |
| Quelltext der MPL-Dateien verfügbar machen (Abschnitt 3.2) | mediabunny wird **unverändert** aus dem npm-Paket `mediabunny@1.66.8` eingebunden. Quelltext: https://github.com/Vanilagy/mediabunny und https://www.npmjs.com/package/mediabunny/v/1.66.8. Der Link steht im Dialog, in `THIRD_PARTY_NOTICES.md` und in `src/licensing.ts` (`MEDIABUNNY_SOURCE_URL`). |
| Keine Beschränkungen der Rechte Dritter (Abschnitt 3.4) | Es werden keine zusätzlichen Lizenzbedingungen auferlegt. |
| Änderungen an MPL-Dateien kennzeichnen (Abschnitt 3.3) | Es gibt keine Änderungen. |
| Patente (Abschnitt 5) | Keine eigenen Patente; die Patentlizenz der MPL gilt unverändert. |

Da Polaroid Flythrough (MIT) und mediabunny (MPL-2.0) getrennte Dateien sind und nur zusammen gebündelt werden, bleibt der eigene Code unter MIT. Wer mediabunny selbst ändert, muss diese Änderungen nach MPL-2.0 offenlegen.

### Werkzeuge für Entwicklung und Test

Vite, Vitest, TypeScript, playwright-core und @types/three sind **nicht** Teil des ausgelieferten Bundles. Sie werden mit `npm install` installiert und stehen dann unter `node_modules/` mit ihren jeweiligen Lizenzdateien. Die Übersicht steht in `THIRD_PARTY_NOTICES.md`; der Dialog zeigt sie unter „Werkzeuge für Entwicklung und Test (nicht im Build)“.

## 4. Was zeigt die App genau an?

1. **Panel-Footer** (unten im Einstellungsbereich) und **leerer Zustand** (Startbildschirm):
   `© 2026 Polaroid Flythrough · MIT-Lizenz · Dritte: three.js (MIT), mediabunny (MPL-2.0)` und ein Link „Lizenz & Danksagung“.
2. **Dialog „Lizenz & Danksagung“** (Barrierefrei: Escape oder „Schließen“):
   - Einleitungssatz mit Version und SPDX-Kennung,
   - Abschnitt „Lizenz der App“ mit Copyright, Kurzbeschreibung und Link auf den MIT-Text,
   - Abschnitt „Mitgelieferte Bibliotheken (im Build enthalten)“ mit je einem Eintrag (Name, SPDX-Kennung, Version, Beschreibung, Links auf Projektseite, Lizenztext und bei mediabunny auf den Quelltext),
   - Abschnitt „Werkzeuge für Entwicklung und Test (nicht im Build)“ als Liste,
   - Links „Drittenhinweise (Übersicht) als Text“ und „mediabunny Quelltext (GitHub)“,
   - Fußzeile mit den Pfaden der Lizenztexte.
3. **HTML-Kopf**: `<meta name="license" content="MIT">`, `<meta name="author" content="Polaroid Flythrough contributors">` und ein Kommentar mit SPDX-Kennung.
4. **Lizenztexte im Build**: `dist/licenses/LICENSE.txt`, `dist/licenses/three.js-LICENSE.txt`, `dist/licenses/mediabunny-LICENSE.txt`, `dist/licenses/THIRD_PARTY_NOTICES.txt`. Sie werden vom mitgelieferten Server mit `text/plain; charset=utf-8` ausgeliefert (vom Browser-Test geprüft).

Die Daten für den Dialog stehen in `src/licensing.ts`. Der Test `tests/unit/licensing.test.ts` prüft, dass die Liste zu `package.json` und `package-lock.json` passt und dass die Laufzeit-Bibliotheken ihre Lizenztexte korrekt benennen. Der Browser-Test prüft den Dialog und die Erreichbarkeit jeder verlinkten Datei.

## 5. Lizenz ändern oder anpassen

Falls die App unter einer anderen Lizenz weitergegeben werden soll (z. B. proprietär oder Apache-2.0):

1. `LICENSE` ersetzen.
2. `package.json` → `"license"` und ggf. `"author"` anpassen.
3. `public/licenses/LICENSE.txt` ersetzen (Kopie von `LICENSE`).
4. `src/licensing.ts` → `APP_LICENSE` anpassen (Name, SPDX, Jahr, Rechteinhaber, Kurzbeschreibung).
5. `index.html` → `<meta name="license">`, Autor-Meta, Kopfkommentar, Texte in Footer und leerem Zustand anpassen.
6. `THIRD_PARTY_NOTICES.md`, `README.md`, `docs/LIZENZEN.md`, `docs/REVIEW.md` und den Dialogtext in `src/ui/licenseDialog.ts` („freie Software unter der …“) anpassen.
7. `tests/unit/licensing.test.ts` an die neue Lizenz anpassen und `npm test` sowie `npm run test:e2e` erneut laufen lassen.
8. Die Lizenztexte von three.js und mediabunny **müssen** unabhängig davon erhalten bleiben (MIT bzw. MPL-2.0).

## 6. Datenschutz und externe Dienste

- Die App lädt zur Laufzeit keine externen Dateien, Schriften oder Skripte. Der Browser-Test prüft, dass keine Anfrage an fremde Adressen geht.
- Fotos werden nur im Arbeitsspeicher des Browsers verarbeitet. Es gibt keinen Upload und kein Backend.
- Externe Links (Projektseiten, Lizenz-Quelltext) öffnen sich nur, wenn die Nutzerin oder der Nutzer darauf klickt.
- Der Mini-Webserver (`server/serve.mjs`) hört nur auf `127.0.0.1` und dient ausschließlich Dateien aus `dist/` aus.

## 7. Dateiübersicht

```
LICENSE                          MIT-Text der App
THIRD_PARTY_NOTICES.md           Übersicht aller Drittenhinweise (Repository)
licenses/
  three-LICENSE.txt              MIT-Text three.js (Kopie aus node_modules/three/LICENSE)
  mediabunny-LICENSE.txt         MPL-2.0-Volltext (Kopie aus node_modules/mediabunny/LICENSE)
public/licenses/                 Kopien für den Build
  LICENSE.txt
  three.js-LICENSE.txt
  mediabunny-LICENSE.txt
  THIRD_PARTY_NOTICES.txt
src/licensing.ts                 Daten für den In-App-Dialog
src/ui/licenseDialog.ts          Rendert und öffnet den Dialog
dist/licenses/                   vom Build erzeugte Kopie von public/licenses/ (Teil des Release-Zips)
```

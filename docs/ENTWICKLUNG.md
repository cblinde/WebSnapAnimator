# Entwicklerhandbuch

Für alle, die Polaroid Flythrough bauen, testen, ändern oder weitergeben möchten. Version 0.2.0, Stand 25.12.2026.

## 1. Voraussetzungen

| Werkzeug | Version | Zweck |
| --- | --- | --- |
| Node.js | ≥ 20 (getestet mit 26.12.1) | Build, Server, Skripte, Tests |
| npm | mit Node (getestet 12.2.0) | Abhängigkeiten |
| Chrome oder Edge | aktuell (getestet Chrome 159) | Browser-Tests; für `test:e2e` ohne Download (`playwright-core` nutzt lokales Chrome) |
| ffmpeg und ffprobe | im `PATH` | Prüfung der exportierten Videos (optional; ohne ffmpeg laufen die Browser-Tests weiter, die Video-Prüfungen entfallen) |

Installiert wird nur im Projektordner (`node_modules/`, `dist/`, `logs/`, `release/`). Keine globalen npm-Pakete, kein Browser-Download.

## 2. Schnellstart

```bash
npm install          # Abhängigkeiten (package-lock.json, npm ci geht auch)
npm run build        # Typprüfung + Vite-Build nach dist/
npm run serve -- --no-open   # Mini-Webserver auf http://127.0.0.1:5173/
npm run serve:lan    # Mini-Webserver im LAN-Modus (Handys im gleichen WLAN)
npm test             # Unit-Tests (Vitest)
npm run test:e2e     # Browser-Tests (Playwright + Chrome + ffprobe)
npm run release      # Release-Zip unter release/
```

Alternativ: `node scripts/setup.mjs` prüft Node, installiert bei Bedarf, baut bei Bedarf und schreibt nach `logs/install.log`. Die `.cmd`-Dateien im Projektordner rufen dieses Skript auf.

| npm-Skript | Datei | Aufgabe |
| --- | --- | --- |
| `dev` | Vite | Entwicklungsserver mit Hot Reload auf `127.0.0.1:5173` (nur Entwicklung) |
| `typecheck` | `tsc --noEmit` | Typprüfung |
| `build` | `tsc --noEmit && vite build` | Typprüfung + Produktions-Build nach `dist/` (Quellen ohne Sourcemaps, Ziel ES2022) |
| `preview` | Vite | gebauten Build über Vite anzeigen |
| `serve` | `server/serve.mjs` | Mini-Webserver für `dist/` (Optionen: `--port=`, `--dir=`, `--no-open`, `--lan`, `--host=<addr>`, `--help`) |
| `serve:lan` | `server/serve.mjs --lan` | wie `serve`, aber auf allen Schnittstellen (für Handys im WLAN), ohne Browser zu öffnen |
| `test` | Vitest | Unit-Tests in `tests/unit/**/*.test.ts` |
| `test:e2e` | `tests/e2e/run-e2e.mjs` | Browser-Tests inkl. Exportprüfung, schreibt `tests/e2e/artifacts/` |
| `release` | `scripts/build-release.mjs` | Release-Zip |

## 3. Projektstruktur

```
index.html                  Markup, Templates für Export-Steuerelemente, Lizenzdialog, Meta-Angaben
package.json                Skripte, Abhängigkeiten, Lizenz, Autor
package-lock.json           exakt gepinnte Versionen (lockfileVersion 3)
tsconfig.json               strict, noUnusedLocals/-Parameters, ES2022, DOM
vite.config.ts              base './', Server 127.0.0.1, Vitest-Include
Polaroid-Flythrough.cmd     One-Click: Setup bei Bedarf, dann Server + Browser
Handy.cmd                   One-Click fürs Handy: Setup bei Bedarf, dann Server mit --lan
Install.cmd / Start.cmd     nur installieren / nur starten
LICENSE                     MIT-Lizenz der App
THIRD_PARTY_NOTICES.md      Drittenhinweise (Repository)
licenses/                   Lizenztexte three.js (MIT), mediabunny (MPL-2.0)
public/licenses/            dieselben Texte + App-Lizenz + Notices, werden nach dist/licenses/ kopiert
public/manifest.webmanifest PWA-Manifest (Name, Icons, standalone, Theme #0f0f13)
public/icons/               icon-192.png, icon-512.png, apple-touch-icon.png (erzeugt von scripts/make-icons.ps1)
server/serve.mjs            Mini-Webserver (Node, ohne Abhängigkeiten; Standard 127.0.0.1, --lan = alle Schnittstellen)
scripts/setup.mjs           Installer-Logik (prüft Node, installiert, baut, loggt)
scripts/make-icons.ps1      zeichnet die App-Icons mit System.Drawing (PowerShell, einmalig, Ergebnis liegt bei)
scripts/build-release.mjs   Zip-Erzeugung über Staging-Ordner
src/                        Quelltext (siehe ARCHITEKTUR.md)
tests/unit/                 Unit-Tests (Vitest)
tests/fixtures/             Testbilder + Erzeugerskript make-fixtures.mjs
tests/e2e/run-e2e.mjs       Browser-End-to-End-Test
tests/e2e/artifacts/        Screenshots, Videos, Logs, report.json (nicht in Git/Zip)
docs/                       Dokumentation (dieser Ordner)
dist/                       Build-Ergebnis (in der Release-Zip enthalten)
release/                    Release-Zip (nicht in Git)
logs/                       Setup-Protokoll (nicht in Git/Zip)
```

## 4. Konventionen

- **Sprache:** Oberflächentexte, Fehlermeldungen für Nutzer, Dokumentation und Kommentare in der Doku sind deutsch. Code-Bezeichner und Code-Kommentare sind englisch.
- **Kopfzeilen:** Jede `.ts`-, `.mjs`- und `.js`-Datei beginnt mit `// SPDX-License-Identifier: MIT` (nach einem eventuellen Shebang). `index.html` hat einen entsprechenden Kommentar.
- **Formatierung:** 2 Leerzeichen, einfache Anführungszeichen, Semikolon am Zeilenende, `type`-Importe wo möglich, `import type` für reine Typen. Kein Prettier/ESLint im Projekt; `tsc` mit `strict`, `noUnusedLocals` und `noUnusedParameters` ist der Torwächter.
- **Keine externen Laufzeit-Assets:** keine CDN-Verweise, keine Web-Fonts, keine Bilder aus dem Netz. Alles, was die App zur Laufzeit braucht, steckt im Bundle oder in `public/`.
- **Abhängigkeiten:** Laufzeit nur `three` und `mediabunny`. Neue Laufzeit-Abhängigkeiten brauchen einen Eintrag in `src/licensing.ts`, `THIRD_PARTY_NOTICES.md`, `licenses/`, `public/licenses/` und `docs/LIZENZEN.md`.
- **Zustand:** Die Ansicht ändert den Zustand nur über `AppController`-Methoden und aktualisiert sich über `sync(scopes)`. Die Szene bekommt fertige Daten (`setCards`, `setLayout`, `setCamera`, `setBackdrop`).
- **Texte zum Export:** Zusammenfassung, Hinweis, Warnungen und Dateiname kommen aus `ExportPlan` (`src/export/capabilities.ts`), nicht aus der Ansicht.
- **Determinismus:** Zufall nur über `mulberry32`/`hashSeed` mit Seed. Kein `Math.random()` in Szene, Layout, Kamera oder Rahmen (nur „Mischen“ und „Neu würfeln“ in der Bedienung nutzen `Math.random`).
- **Doku pflegen:** Änderungen an Verhalten, Bedienung, Export oder Tests gehören in dieselbe Änderung wie `README.md`, die passende Datei in `docs/` und `docs/TESTBERICHT.md`.

## 5. Typischer Änderungsablauf

1. `npm install` (falls nötig), `npm test` als Ausgangspunkt.
2. Änderung umsetzen. Bei neuem Parameter: `src/types.ts` (Typ + Standardwert), Steuerelement in `index.html` mit `data-setting="gruppe.schlüssel"`, ggf. Formatter in `src/ui/ui.ts` (`OUTPUT_FORMATTERS`), Verhalten in `src/app.ts`/`sceneManager.ts`.
3. `npm run build` (Typprüfung + Build).
4. `npm test` und bei UI-/Export-/Szenenänderungen `npm run test:e2e`.
5. Doku und `docs/TESTBERICHT.md` aktualisieren, `npm run release` für eine neue Zip.

### Neuen Parameter hinzufügen (Beispiel `camera.foo`)

1. `src/types.ts`: Feld in `CameraSettings` und Standardwert in `DEFAULT_SETTINGS.camera`.
2. `src/scene/cameraRig.ts` (oder `sceneManager.ts`): Wert verwenden.
3. `index.html`: Steuerelement, z. B.
   `<label class="field"><span>Foo</span><input type="range" data-setting="camera.foo" min="0" max="1" step="0.01" /><output data-output="camera.foo"></output></label>`
4. `src/ui/ui.ts`: falls Zahl mit Einheit, Eintrag in `OUTPUT_FORMATTERS`; falls die Änderung einen Neuaufbau braucht, im `switch` von `setSetting` behandeln.
5. `tests/unit/…` und ggf. `tests/e2e/run-e2e.mjs` ergänzen; `docs/BENUTZERHANDBUCH.md` und `docs/ARCHITEKTUR.md` nachziehen.

### Exportprofil hinzufügen

Siehe [EXPORT.md](EXPORT.md), Abschnitt 11.

### Testbilder

`tests/fixtures/make-fixtures.mjs` erzeugt mit ffmpeg die Testbilder: JPEG quer (`photo_landscape_01.jpg`, `photo_landscape_07.jpg`), JPEG hoch (`photo_portrait_02.jpg`), PNG quadratisch (`photo_square_03.png`), WebP quer (`photo_wide_04.webp`), WebP hoch (`photo_portrait_05.webp`), AVIF quer (`photo_avif_06.avif`) sowie das Hintergrundbild `bg_sky.jpg`. Dazu kommt `not_an_image.txt` als ungültige Datei. Die fertigen Dateien liegen bei. Die Dateiliste für den Datei-Input steht in `tests/e2e/run-e2e.mjs` (`fixtureFiles`). Neue Fixtures dort ergänzen und die erwarteten Fotozahlen in den Tests anpassen.

## 6. Tests

### Unit-Tests (`npm test`, Vitest, Node-Umgebung)

7 Dateien, 53 Tests:

| Datei | Tests | Prüft |
| --- | --- | --- |
| `math.test.ts` | 3 | PRNG-Determinismus, Seed-Hashing, Mathe-Helfer |
| `layoutEngine.test.ts` | 11 | Seed-Determinismus, Kartenanzahlen, Tunnel-Periode, Shot-Strecke, Freiraum, Überlappung, Tilt/Skalierung |
| `cameraRig.test.ts` | 11 | Nahtloser Loop, Flugrichtung, Freiraum, Shot-Start/-Ende, Sway/Roll, Fade, 0 Fotos ohne NaN, Ellipsen-Sway mit konstanter Geschwindigkeit und ruhigem Blick (Tunnel/Shot), Tempo-Faktor (Flugtempo, halbe Zeit = halber Weg, Loop nahtlos nach Dauer ÷ Tempo) |
| `atlas.test.ts` | 4 | Einzelkarte, 250 gemischte Karten ohne Überlappung, 1/200-Fall, Fehler bei zu großer Karte |
| `frameGenerator.test.ts` | 3 | Beschriftungen, Texturkantelänge, Cache-Schlüssel |
| `capabilities.test.ts` | 16 | Profilwahl, Alpha-/Matte-Entscheidung, Hinweisstufen, Texte, MediaRecorder opak, Blockade, Bitrate, geschätzte Dateigröße, Dateiname, Tempo-Faktor im Export-Plan (Dauer ÷ Geschwindigkeit) |
| `licensing.test.ts` | 5 | Lizenzdaten passen zu `package.json` und `package-lock.json`, Laufzeit-Lizenzen und -Texte benannt |

Unit-Tests dürfen keine Browser-APIs brauchen (außer reinen Typen). Deshalb gibt es in `tests/unit` keine `node:fs`-Importe (die Typprüfung kennt nur `vite/client`); Datei- und HTTP-Prüfungen der Lizenztexte macht der Browser-Test.

### Browser-Tests (`npm run test:e2e`)

`tests/e2e/run-e2e.mjs` (Playwright-core, keine Test-Runner-Abhängigkeit):

- startet `server/serve.mjs` auf Port 5199 (`E2E_PORT` überschreibbar), sucht Chrome/Edge (`CHROME_PATH` überschreibbar),
- öffnet die gebaute App in 1440×900, lädt Fixtures über den echten Datei-Input, Drag & Drop und `addPhotoFiles`,
- startet zusätzlich `server/serve.mjs --lan` auf Port 5205 (`E2E_LAN_PORT` überschreibbar) und prüft Ausgabe, Manifest-/Icon-Auslieferung und Pfadschutz,
- öffnet die App ein zweites Mal in einem Handy-Kontext (390×844, `isMobile`, `hasTouch`, `deviceScaleFactor: 2`) und prüft Schublade/Backdrop, Touch-Größen, Manifest, Touch-Bedienung (Upload, Sortieren per ↑, Rahmen-Schalter, Export im Hochformat),
- prüft 37 Fälle (Liste in `docs/TESTBERICHT.md`), darunter sieben echte Exporte (fünf am Desktop, einer im Handy-Kontext, ein 4-Sekunden-Alpha-Export bei verstecktem Tab), Abbruch, 217 Fotos, Lizenzdialog und Tastatur, geschätzte Dateigröße, Panel-Synchronisation und Tab-Hinweis, Geschwindigkeits-Faktor, aufrechtes Hintergrundbild (Pixelprüfung, Testbild per ffmpeg) und wirksamen Parallax,
- validiert Exporte mit `ffprobe` (Codec, Größe, Frames, Dauer, Tags) und `ffmpeg` (vollständige Dekodierung, Alpha-Ebene, Eckfarben),
- schreibt Screenshots, Videos, `e2e.log` und `report.json` nach `tests/e2e/artifacts/` (nicht in Git/Zip),
- endet mit Exit-Code 0 oder 1 und druckt eine Zusammenfassung.

Tipps für stabile Tests:

- **Download:** `page.waitForEvent('download')` immer **vor** dem Klick auf „Export starten“ registrieren. Kleine Exporte sind sonst schneller fertig als der Listener.
- **Warten statt Schlafen:** Auf Zustände warten (`page.waitForFunction` auf `controller`-Felder), nicht auf feste Zeiten. Das Projekt läuft headless mit Software-WebGL (SwiftShader), Zeiten schwanken.
- **Konsolenfehler:** Der Test schlägt bei jedem unerwarteten `console.error` oder `pageerror` fehl und bei jeder Anfrage an eine fremde Adresse.
- **Schublade (mobil):** Nach dem Tippen auf ☰ dauert die Einblend-Animation ~0,2 s. Auf Zustände warten (`!panel-collapsed` **und** Breite > 280), sonst misst man mitten in der Animation.
- **Versteckter Tab:** `document.hidden` ist eine schreibgeschützte Eigenschaft. Die Tests Export 7/8 ersetzen sie per `Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })`, lösen `visibilitychange` aus und stellen sie am Ende wieder auf `false` zurück. So wird die Oberfläche deterministisch geprüft, ohne echte Browser-Drosselung.
- **LAN-Test:** Manche Umgebungen (z. B. sandboxed Terminals) erzwingen über `NODE_OPTIONS` einen Loopback-Preload für Node; dann ist die LAN-Adresse von außen nicht erreichbar. Der Test wertet das in diesem Fall als Umgebungsgrenze (Hinweis im Log), prüft aber weiter Ausgabe, Manifest/Icons und Pfadschutz über `127.0.0.1`. Auf einem normalen Rechner wird der Zugriff über die LAN-Adresse mitgeprüft.
- **Fehlgeschlagene Tests:** Das Skript läuft weiter und listet am Ende alle Fehler. Einzelne Tests kann man temporär mit einer Bedingung im Skript auskommentieren; besser ist ein eigener kleiner Playwright-Aufsatz gegen `npm run serve`.
- **Artefakte:** `report.json` enthält pro Test Name, Dauer, Ergebnis und Fehlermeldung sowie `stressInfo` (217-Foto-Lauf).

## 7. Debuggen

- `window.__polaroidApp` (Konsole): `controller`, `ui`. Nützlich: `controller.settings`, `controller.layout`, `controller.frames.length`, `controller.getPlan()`, `controller.scene.getStats()`, `controller.scene.getCardCount()`, `controller.scene.getMeshCount()`, `controller.scene.getAtlasTextureCount()`, `controller.caps`.
- `controller.scene.rig.getPose(t)` liefert Position, Blickziel und Roll zu einer Zeit.
- Die Bühne ist ein normales Canvas mit `preserveDrawingBuffer: true`; `#gl.toDataURL()` oder ein Screenshot in den DevTools zeigt den aktuellen Frame.
- **Speicherleck suchen:** `scene.getStats()` vor und nach einer Aktion vergleichen. `geometriesDisposed`/`materialsDisposed`/`texturesDisposed` müssen steigen, `getAtlasTextureCount()` darf nicht wachsen.
- **Schwarze oder fehlende Karten:** Prüfen, ob `controller.frames.length === controller.photos.length` und `controller.busyFrames === false`.
- **Hängender Export:** Konsole auf Fehler prüfen; `controller.cancelExport()` löst den Abbruch aus. Der Export läuft in der Seite, nicht in einem Worker.

## 8. Build und Release

```bash
npm run build      # muss fehlerfrei sein
npm test           # 53/53
npm run test:e2e   # 37/37, mit ffprobe
npm run release    # release/Polaroid-Flythrough-0.2.zip
```

`scripts/build-release.mjs`:

1. prüft, dass `dist/index.html`, `README.md`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, `Handy.cmd`, `dist/manifest.webmanifest`, `dist/icons/icon-192.png` und die drei Lizenztexte in `dist/licenses/` existieren,
2. kopiert in einen Staging-Ordner `<Temp>/polaroid-release-…/Polaroid-Flythrough-0.2/`:
   `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `README.md`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, die vier `.cmd`-Dateien (`Polaroid-Flythrough.cmd`, `Handy.cmd`, `Install.cmd`, `Start.cmd`), `src/`, `public/` (inkl. Manifest und Icons), `licenses/`, `server/`, `scripts/`, `docs/`, `dist/`, `tests/unit`, `tests/fixtures`, `tests/e2e/run-e2e.mjs`,
3. schreibt `VERSION` (Name, Version, Build-Zeitpunkt),
4. packt mit PowerShell `Compress-Archive` (Windows) bzw. `zip` (POSIX) nach `release/Polaroid-Flythrough-0.2.zip` und löscht den Staging-Ordner.

Nicht in der Zip: `node_modules/`, `release/`, `logs/`, `tests/e2e/artifacts/`.

**Zip prüfen (nach jedem Release):** Zip in ein Temp-Verzeichnis entpacken, daraus `node server/serve.mjs --port=5183 --no-open` starten, `/` und ein Asset abrufen, `/licenses/LICENSE.txt` abrufen, optional einen kurzen Browser-Smoke-Test (zwei Fotos laden, HD-Export) fahren. Das Vorgehen ist in `docs/TESTBERICHT.md`, Abschnitt 8 beschrieben.

**Version erhöhen – Pflicht nach jeder Änderung:** Nach jeder Änderung an der App wird die Version erhöht und ein neues Release-Zip gespeichert; ältere Zips in `release/` bleiben liegen.

1. `package.json` und `package-lock.json` (`version`, erste zwei Einträge), `src/version.ts` (`APP_VERSION`), `index.html` (Kommentar und Versions-Badge) sowie die Doku-Angaben (Version, Zip-Name, `docs/TESTBERICHT.md`) auf die neue Version setzen. Der Zip-Name wird aus den ersten beiden Zahlenteilen gebildet: `0.2.0` → `release/Polaroid-Flythrough-0.2.zip`.
2. `npm run build`, `npm test`, `npm run test:e2e` (Browser-Test 1 prüft die Versionsanzeige) und `npm run release` ausführen.
3. Zip prüfen (siehe oben), bei Bedarf Zahlen in `docs/TESTBERICHT.md` (Größe, Dateien, Stand) nachtragen und die Zip erneut bauen.

**Git:** Das Projekt ist lokal versioniert (`git log`, `git status`). `dist/` wird mit versioniert; ignoriert sind `node_modules/`, `release/`, `logs/`, `tests/e2e/artifacts/`, `*.log` und `.freebuff/`. Nach jeder Änderung: Version erhöhen, Release-Zip bauen, dann committen (z. B. `git add -A && git commit -m "…"`). Ein Remote ist nicht eingerichtet.

## 9. Mini-Webserver (`server/serve.mjs`)

- Optionen: `--port=5173`, `--dir=dist`, `--no-open`, `--lan`, `--host=<addr>`, `--help`.
- Bindet standardmäßig nur an `127.0.0.1`; mit `--lan` an `0.0.0.0` (alle Schnittstellen), mit `--host=<addr>` an eine feste Adresse. Ist der Port belegt, probiert er bis zu 20 folgende Ports.
- Im LAN-Modus listet er alle IPv4-Adressen des Rechners (ohne Loopback) als `Handy:  http://<ip>:<port>/   (im gleichen WLAN öffnen)` und weist auf die mögliche Windows-Firewall-Abfrage hin. Die Dateiauslieferung bleibt gleich (nur `dist/`, nur GET/HEAD, Pfadschutz).
- Löst `/` und Ordner auf `index.html` auf, liefert Dateien aus `dist/` mit MIME-Tabelle (u. a. `.txt` als `text/plain; charset=utf-8` für die Lizenztexte, `.webmanifest` als `application/manifest+json; charset=utf-8`), `no-cache` nur für HTML, sonst `public, max-age=3600`.
- Unbekannte Pfade ohne Dateiendung fallen auf `index.html` zurück (SPA), fehlende Dateien mit Endung liefern 404, Pfad-Ausbrüche außerhalb von `dist/` 403/404, andere Methoden als GET/HEAD 405.
- Setzt `X-Content-Type-Options: nosniff`.

## 10. Häufige Entwicklungsprobleme

| Problem | Lösung |
| --- | --- |
| `tsc` meldet fehlende Node-Typen in `tests/unit` | `tests/unit` läuft in Node, aber ohne `@types/node`. Entweder ohne Node-Importe testen (bevorzugt) oder `@types/node` als Dev-Abhängigkeit aufnehmen und `"types"` in `tsconfig.json` erweitern. |
| `test:e2e` findet kein Chrome | `CHROME_PATH` auf die `chrome.exe`/`msedge.exe` setzen. |
| `test:e2e` schlägt bei Video-Prüfungen fehl | ffmpeg/ffprobe installieren und in den `PATH` legen; Version mit VP9-Dekoder nötig (Standard-Builds haben ihn). |
| `test:e2e`-Port belegt | `E2E_PORT=5201 npm run test:e2e` (Git Bash) bzw. `set E2E_PORT=5201` (cmd). |
| Download-Test schlägt zufällig fehl | Listener vor dem Klick registrieren, siehe Abschnitt 6. |
| `release` bricht mit „… fehlt“ ab | Erst `npm run build`; die Lizenztexte in `public/licenses/` müssen vorhanden sein. |
| Vite-Dev-Server zeigt 404 für `./licenses/…` | Dateien liegen in `public/licenses/`; Vite liefert `public/` unter `/` aus. Pfad mit `./licenses/...` verwenden, nicht `../licenses/`. |
| Nach `npm update` schlägt `licensing.test.ts` fehl | Versionen in `src/licensing.ts` an `package-lock.json` anpassen (und Doku-Einträge, falls sich Lizenzen ändern). |
| Handy erreicht den Server nicht | Gleiches WLAN, Firewall-Freigabe für Node.js erlauben, Adresse aus der `Handy:`-Zeile nehmen. Im Test: Der LAN-Test ist in Umgebungen mit Loopback-Preload (`NODE_OPTIONS`) toleriert. |
| Icons neu erzeugen | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/make-icons.ps1` (schreibt `public/icons/*.png`); danach `npm run build`. |

## 11. Veröffentlichen und weitergeben

- Die Zip enthält den fertigen Build (`dist/`) und die Lizenztexte (`LICENSE`, `THIRD_PARTY_NOTICES.md`, `licenses/`, `dist/licenses/`). Wer die App weitergibt, muss diese Dateien mitgeben (MIT: Copyright und Erlaubnistext; MPL-2.0: Lizenztext und Quelltext-Hinweis für mediabunny).
- Der Build enthält keine Zugangsdaten, keine Telemetrie und keine Umgebungsvariablen.
- Ein Git-Repository ist im Projektordner nicht angelegt. `.gitignore` ist vorbereitet (u. a. `node_modules/`, `logs/`, `release/`, `tests/e2e/artifacts/`).

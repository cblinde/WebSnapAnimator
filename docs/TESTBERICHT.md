# Testbericht – Polaroid Flythrough v0.2.0

Stand: 25.12.2026 · Getestete Version: 0.2.0 · Ergebnis: **alle automatisierten Tests bestanden** (53/53 Unit, 37/37 Browser-E2E) plus manuelle Prüfungen von Installer, Mini-Webserver, LAN-Modus, Release-Zip und Screenshots.

Letzter vollständiger Browser-Testlauf: 2026-12-25T15:05:48Z (Bericht: `tests/e2e/artifacts/report.json`, Protokoll: `tests/e2e/artifacts/e2e.log`).

> Änderungen seit dem ersten Testbericht: unabhängige Prüfung ([REVIEW.md](REVIEW.md)) mit Korrekturen (Leertaste auf Buttons, MediaRecorder nicht mehr als Alpha-fähig, Export-Texte im Plan, toten Code entfernt), Lizenzinformationen in App und Repository, ausführliche Dokumentation, **Handy-Unterstützung** (responsive Schubladen-Panel, Touch-Größen, PWA-Manifest und Icons, `--lan`-Modus im Server, `Handy.cmd`), **Export-Dialog für lange Exporte** (geschätzte Dateigröße vor dem Start, Panel-Zeile live, Tab-im-Hintergrund-Hinweis) sowie **sanftes Schwingen neu umgesetzt** (analytische Ellipsen-Bahn, ruhiger Blick). Deshalb jetzt 51 Unit-Tests und 34 statt 29 Browser-Tests. Danach: **Geschwindigkeits-Regler** (0,25–3×, Videolänge = Dauer ÷ Tempo), **Hintergrundbild aufrecht** und **wirksamer Parallax** (Rückmeldung des Nutzers, siehe Abschnitt 7, Punkte 10 und 11) – jetzt 53 Unit-Tests und 37 Browser-Tests. Siehe auch Abschnitt 7.

## 1. Testumgebung

| Komponente | Wert |
| --- | --- |
| Betriebssystem | Windows (Git Bash), Projekt unter `Z:\Tools-DEV\WebPhotoFlythrough` |
| Node.js / npm | v26.12.1 / 12.2.0 |
| Browser | Google Chrome 159.0.8154.113 (Headless, WebGL über SwiftShader – Software-Rendering) |
| Browser-Automatisierung | `playwright-core` 1.66.1 mit bereits installiertem Chrome (kein Browser-Download) |
| Video-Prüfung | ffmpeg/ffprobe (Build 2023-08-30, libvpx-vp9-Dekoder) |
| Build | TypeScript 5.9.3 (`tsc --noEmit`), Vite 8.4.6 |
| Bibliotheken | three 0.188.0 (MIT), mediabunny 1.66.8 (MPL-2.0) |

Hinweis: Die Browser-Tests liefen headless mit Software-WebGL. Die Exportzeiten sind daher **konservative Obergrenzen**; auf einem Rechner mit GPU sind sie in der Regel kürzer. Echte GPU-Beschleunigung, Firefox und Safari wurden nicht geprüft (siehe Abschnitt 11).

## 2. Überblick

| Prüfgruppe | Werkzeug | Ergebnis |
| --- | --- | --- |
| Typecheck + Produktions-Build | `npm run build` | bestanden (`tsc --noEmit` fehlerfrei, Vite-Build in ~0,25 s, Bundle 841 kB / 217 kB gzip, `dist/licenses/` mit 4 Dateien) |
| Unit-Tests | `npm test` (Vitest) | **53/53 bestanden** in 7 Dateien |
| Browser-End-to-End-Tests | `npm run test:e2e` | **37/37 bestanden**, keine Konsolen-/Seitenfehler, keine externen Requests |
| Installer / Setup | `node scripts/setup.mjs` | bestanden (erkennt installierte Abhängigkeiten und aktuellen Build; Log in `logs/install.log`) |
| One-Click-Skript + Server | `Polaroid-Flythrough.cmd --port=5182 --no-open` | bestanden (Start, Auslieferung, MIME-Typen, SPA-Fallback, 404, Traversal-Schutz) |
| Release-Zip | `npm run release` | erstellt und als eigenständig lauffähig geprüft (Abschnitt 8) |
| Visuelle Prüfung | 18 Screenshots in `tests/e2e/artifacts/` | durchgeführt (leerer Zustand, geladen, Rahmen aus, Hintergrund, Export-Dialog, 4K, 217 Fotos, Panel eingeklappt, 1 Foto, Lizenzdialog, 4 Handy-Ansichten in 390×844: leer, Schublade, Export-Dialog, Bühne sowie Export-Plan mit geschätzter Größe und Tab-Hinweis bei verstecktem Tab) |
| Lange Exporte | Export 7/8 (4 s Alpha-Export, `document.hidden` emuliert) | bestanden: geschätzte Dateigröße im Plan (2,11 MB), Panel-Zeile live („Export läuft …“, „Zuletzt exportiert …“), Export-Einstellungen gesperrt, Hinweis im Dialog bei verstecktem Tab (WebCodecs läuft weiter, 120 Frames, `alpha_mode=1`), Warnhinweis bei MediaRecorder |
| Handy / LAN | Handy-Kontext in Chrome (390×844, Touch, 2× DPR) + `serve.mjs --lan` | bestanden (Tests 29–31): Schublade, Backdrop, kein Überlauf, Touch-Größen, Manifest/Icons, Touch-Upload, Sortieren per ↑/↓, Rahmen-Schalter, Alpha-Export im Hochformat |

Unit-Tests im Detail:

| Datei | Tests | Inhalt |
| --- | --- | --- |
| `tests/unit/math.test.ts` | 3 | Deterministischer PRNG, Seed-Hashing, clamp/lerp/smoothstep/mod |
| `tests/unit/layoutEngine.test.ts` | 11 | Determinismus, Seed-Wechsel, Anzahl 0/1/250, Tunnel-Periode, Shot-Strecke, Freiraum-Ellipse, Überlappungsdämpfung, Tilt-/Skalierungsgrenzen, Wrap-Distanz |
| `tests/unit/cameraRig.test.ts` | 11 | Nahtloser Loop (Position/Tangente), Flugrichtung −Z, Freiraum, Shot-Start/-Ende, Sway/Roll, Look-Ahead, Fade-Reichweite, 0 Fotos ohne NaN, Ellipsen-Sway mit konstanter Vorwärtsgeschwindigkeit und ruhigem Blick (Tunnel und Shot), Amplitudengrenzen, Tempo-Faktor (doppeltes Tempo = doppelte Fluggeschwindigkeit, halbe Zeit = halber Weg, Loop nach Dauer ÷ Tempo nahtlos, Shot danach am Ende) |
| `tests/unit/atlas.test.ts` | 4 | Einzelkarte, 250 gemischte Karten ohne Überlappung, 1/200-Fall, Fehler bei zu großer Karte |
| `tests/unit/frameGenerator.test.ts` | 3 | Caption-Formate, adaptive Texturkantenlänge, Cache-Schlüssel |
| `tests/unit/capabilities.test.ts` | 16 | Profilwahl (Alpha/Opak/Hintergrund), Ersatz-Hintergrund-Hinweise und -Warnungen, Hinweisstufen/Summary, Blockade bei nicht unterstütztem Profil, MediaRecorder nie transparent, Bitrate-Heuristik, geschätzte Dateigröße (`bitrate × Dauer / 8`, in beiden Summaries), Dateiname, Tempo-Faktor im Export-Plan (Dauer ÷ Geschwindigkeit, Frames, Größe) |
| `tests/unit/licensing.test.ts` | 5 | App-Lizenz passt zu `package.json`/`author`, Software-Liste = Abhängigkeiten aus `package.json`, Versionen = `package-lock.json`, Laufzeit-Lizenzen (MIT/MPL-2.0) und Textdateien benannt, Einträge vollständig |

## 3. Browser-End-to-End-Tests (37/37)

Ablauf: `node tests/e2e/run-e2e.mjs` startet den mitgelieferten Server auf Port 5199, öffnet die gebaute App in Chrome (1440×900), lädt Testbilder (JPEG, PNG, WebP, AVIF; hoch/quer/quadratisch/breit) und prüft die exportierten Dateien mit ffprobe/ffmpeg. Danach startet er den Server zusätzlich mit `--lan` (Port 5205) und öffnet die App in einem Handy-Kontext (390×844, Touch, 2× Pixeldichte). Ergebnisdatei: `tests/e2e/artifacts/report.json`.

| # | Test | Ergebnis | Dauer |
| --- | --- | --- | --- |
| 1 | App startet: Version v0.2.0, leerer Zustand, `scene.background = null` | PASS | 21 ms |
| 2 | Renderer: `alpha: true`, `premultipliedAlpha: false`, `preserveDrawingBuffer: true`, WebGL2 | PASS | <1 ms |
| 3 | Datei-Picker: 7 Bilder (JPEG/PNG/WebP/AVIF) + 1 ungültige Datei → 7 Fotos, Toast mit „übersprungen“ | PASS | 678 ms |
| 4 | Rahmen: Seitenverhältnis erhalten, Hoch-/Querformat gemischt, Maße exakt 1136×907 (quer) bzw. 795×1248 (hoch) | PASS | 2 ms |
| 5 | Rahmen aus: randlose Karte (1024×683, Seitenverhältnis 1,499), Hinweis sichtbar, Felder deaktiviert, Dispose-Zähler steigen; wieder an | PASS | 428 ms |
| 6 | Rahmen-Parameter live: Randstärke 2, Caption „Dateiname“, Papierfarbe, Glanz 1 → Material-Rauheit 0,5 | PASS | 1238 ms |
| 7 | Reihenfolge: Mischen, Umkehren, Verschieben, Entfernen über Listen-Button, Neuaufbau | PASS | 657 ms |
| 8 | Seed: deterministisch, „Neu würfeln“ ändert Layout, Rückkehr zum Seed stellt Layout exakt wieder her, Mesh folgt Layout | PASS | 323 ms |
| 9 | Streuung/Abstand/Tilt/Modus: Tunnel-Periode 30 bei 6 Fotos × 5, Shot-Reisestrecke 40, Freiraum eingehalten | PASS | 208 ms |
| 10 | Transport: Play/Pause, Timeline-Scrubbing (2,0 s), Loop aus → Stopp am Ende, Loop an → Wrap im Tunnel, Tastatur (Leertaste auf Bühne, F, L) | PASS | 3250 ms |
| 11 | Drag & Drop: Overlay erscheint, Datei wird als Foto übernommen | PASS | 195 ms |
| 12 | Hintergrundbild: Backdrop als Kamera-Kind, Status, Exportplan opak (MP4 H.264), Entfernen → wieder transparent (WebM VP9) | PASS | 972 ms |
| 13 | Export-Dialog: 6 Profile, Plan, Alpha-Hinweis „Transparenz aktiv“; MP4 H.264 ohne Hintergrund → Warnhinweis „Kein Alpha … Ersatz-Hintergrund #101014“; Panel/Dialog synchron | PASS | 395 ms |
| 14 | Export 1: HD 1280×720, 30 fps, 2 s, WebM VP9 **mit Alpha** (Abschnitt 4) | PASS | 1773 ms |
| 15 | Export 2: Full HD 1920×1080, 30 fps, 1,5 s, MP4 H.264 mit Hintergrundbild | PASS | 1609 ms |
| 16 | Export 3: HD 1280×720, 24 fps, 1 s, MP4 H.264 mit Matte #101014 | PASS | 937 ms |
| 17 | Export 4: 4K 3840×2160, 24 fps, 1 s, WebM VP9 opak, UI-Reaktionsfähigkeit (Abschnitt 4) | PASS | 3001 ms |
| 18 | Export 5: MediaRecorder-Fallback, HD 1280×720, 24 fps, 1,5 s Echtzeit; Hinweis „Kein Alpha … #101014“ (Warnstufe), Plan opak, Dateiname ohne `_alpha`, Warnungen „Echtzeit“ + „Alpha“ | PASS | 2042 ms |
| 19 | Export 6: Abbruch per Cancel-Button, Ergebnis „Export abgebrochen.“, Start wieder aktiv, Preview-Canvas = Bühne | PASS | 2023 ms |
| 20 | Panel ein-/ausklappen: Bühne wird breiter, Renderer und Canvas folgen | PASS | 726 ms |
| 21 | Darstellung: ACES an/aus (ToneMapping 0 ↔ 4), Belichtung, Fade aus → Deckkraft 1 | PASS | 392 ms |
| 22 | Kamera-Parameter: FOV 70 im Renderer, Look-Ahead 7, Fade-Reichweite = Abstand × (2 + 12 × Stärke), Roll innerhalb Amplitude | PASS | 184 ms |
| 23 | Schnelle Rahmen-Änderungen: letzter Wert gewinnt, 7 Karten, Atlas ≤ 2 Texturen, Dispose-Zähler steigen | PASS | 694 ms |
| 24 | 217 Fotos (7 + 210 synthetische, gemischt hoch/quer): 217 Rahmen, 217 Karten, 4 Atlas-Texturen, alle Positionen endlich, Wiedergabe läuft | PASS | 6397 ms |
| 25 | Reduzieren auf 5 Fotos: 1 Atlas-Textur, 10 Meshes (5 Karten + 5 Loop-Kopien) | PASS | 227 ms |
| 26 | 1 Foto: 1 Rahmen, 1 Karte, 2 Meshes, Wiedergabe läuft | PASS | 648 ms |
| 27 | Lizenz & Danksagung: Meta (`license=MIT`, Autor), SPDX-Kommentar, Footer- und Leerzustand-Zeile; Dialog mit App-Lizenz, 2 Laufzeit-Einträgen (three.js 0.188.0 MIT, mediabunny 1.66.8 MPL-2.0 + Quelltext-Link) und 5 Werkzeugen; alle verlinkten `./licenses/*.txt` per HTTP 200 als `text/plain`; Notices-Inhalt; Kürzel im Dialog wirkungslos; Escape schließt | PASS | 176 ms |
| 28 | Tastatur: Leertaste aktiviert einen fokussierten Button (Panel-Button) und startet **nicht** die Wiedergabe; auf der Bühne schaltet Leertaste weiter Play/Pause | PASS | 54 ms |
| 29 | LAN-Modus: `--lan` meldet lokale URL, Handy-Adressen („im gleichen WLAN öffnen“) und Firewall-Hinweis; App, JS, Manifest (`application/manifest+json`), Icon über HTTP 200; `/package.json` 404; POST 405 | PASS | 2194 ms |
| 30 | Mobil (390×844, Touch): Panel startet eingeklappt, kein Backdrop, kein Überlauf, Bühne volle Breite, Viewport-Meta (`viewport-fit=cover`), Theme-Meta, Handy-Hinweis sichtbar; Manifest (short_name „Polaroid“, `standalone`, 3 Icons) und 3 Icons per HTTP 200; Tippen auf ☰ öffnet die Schublade (passt ins Bild, Backdrop über die volle Breite); Touch-Größen (Buttons ≥ 34 px, Selects/Seed ≥ 38 px, Schieberegler ≥ 24 px, Formularschrift ≥ 16 px); Tippen auf Backdrop schließt | PASS | 1066 ms |
| 31 | Mobil: 3 Fotos per Datei-Input, Transport passt ins Hochformat, Wiedergabe/Pause per Tipp; Schublade öffnen, Foto per ↑ verschieben (Hochformat wird erstes), „Rahmen an“ per Tipp aus/an; Dauer 1 s, HD, 24 fps → Plan WebM VP9 transparent 24 Frames; Export-Dialog passt ins Hochformat, Start-Button ≥ 38 px, Hinweis „Transparenz aktiv“; Export per Tipp → Download `polaroid-flythrough_1280x720_24fps_webm-vp9_alpha.webm` (VP9 1280×720, 24 Frames, `alpha_mode=1`); Dialog schließen | PASS | 2320 ms |
| 32 | Export 7 (Langexport): HD 1280×720, 30 fps, 4 s, WebM VP9 Alpha (120 Frames) – Export-Plan zeigt `Dateigröße ≈ 2,11 MB (geschätzt)` (= `round(bitrate × 4 / 8)`), Panel-Zeile zeigt denselben Plan mit `≈ 2,11 MB`; während des Exports Panel-Zeile `Export läuft: … % · Frame … · Tab im Hintergrund – läuft weiter`, Export-Einstellungen in Panel und Dialog gesperrt; Tab versteckt (`document.hidden = true` + `visibilitychange`): Hinweis im Dialog sichtbar und vollständig innerhalb des Dialogs, Text „läuft weiter (WebCodecs)“, keine Warnstufe; Export läuft vollständig weiter und lädt `polaroid-flythrough_1280x720_30fps_webm-vp9_alpha.webm` herunter (ffprobe: VP9, 1280×720, 120 Frames, 4,0 s, `alpha_mode=1`); nach dem Zurückwechseln Hinweis weg, Panel-Zeile `Zuletzt exportiert: …`, Steuerelemente frei; Dauer auf 2 s ändern → Panel-Zeile zeigt wieder den Plan (60 Frames) | PASS | 1889 ms |
| 33 | Export 8: MediaRecorder (HD, 24 fps, 2 s) – Tab versteckt: gelber Warnhinweis („Echtzeitaufnahme … kann jetzt stocken oder Frames verlieren“), Panel-Zeile mit „Tab im Hintergrund – Echtzeitaufnahme kann stocken“; Tab wieder sichtbar → Hinweis weg; Abbruch → „Export abgebrochen.“, kein Fehler | PASS | 338 ms |
| 34 | Geschwindigkeit: 3 Fotos, Dauer 14 s, Tempo 2×, HD/30 fps → Plan 7 s / 210 Frames; Schieberegler und Anzeige `2.00×`; Kamera-Tempo = Periode / 7 s; Loop nach 7 s nahtlos (Abstand < 1e-6); Zeitachse max 7, Label `0:00.0 / 0:07`; Infozeile „bei 7.0 s (Tempo 2.00×)“; Regler auf 0,5× → Plan 28 s / 840 Frames, Zeitachse 28, Label `/ 0:28`, Info „bei 28.0 s (Tempo 0.50×)“; zurück auf Tempo 1×, Dauer 6 s → 180 Frames | PASS | 115 ms |
| 35 | Hintergrundbild aufrecht: Testbild (ffmpeg, oben rot / unten blau) geladen, Vorschau neu gerendert, Pixel oben/unten gelesen → oben rot `[255,0,0]`, unten blau `[0,0,255]` | PASS | 129 ms |
| 36 | Parallax: Sky-Hintergrund, Sway 0,6, Zeitpunkt mit maximaler Querauslenkung (camX 0,73) – Parallax 0 → Verschiebung 0; 0,5 → 5,7 %; 1 → 11,8 % der halben Sichtbreite, Vorzeichen entgegengesetzt zur Kamera; vertikal bei Sway-Auslenkung 0,42 → 9,4 % entgegengesetzt; Rand-Reserve (`scaleX`) wächst mit dem Parallax-Wert | PASS | 85 ms |
| 37 | Keine Page-Errors, keine Console-Errors, keine externen Requests (auch nicht im Handy-Kontext) | PASS | <1 ms |

## 4. Export-Verifikation (ffprobe/ffmpeg)

Alle Dateien liegen in `tests/e2e/artifacts/`.

| Datei | Auflösung | Codec / Container | FPS | Frames | Dauer | Größe | Alpha |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `alpha_hd_720p_vp9.webm` | 1280×720 | VP9 / WebM | 30/1 | 60 | 2,000 s | 0,97 MB | **ja** – `alpha_mode=1`, Alpha-Ebene YMIN 0 / YMAX 255 |
| `opaque_fhd_1080p_h264_bg.mp4` | 1920×1080 | H.264 / MP4 | 30/1 | 45 | 1,500 s | 0,45 MB | nein (Hintergrundbild) |
| `matte_hd_720p_h264.mp4` | 1280×720 | H.264 / MP4 | 24/1 | 24 | 1,000 s | 0,19 MB | nein (Matte #101014 in den Ecken gemessen) |
| `opaque_4k_2160p_vp9.webm` | 3840×2160 | VP9 / WebM | 24/1 | 24 | 1,000 s | 1,02 MB | nein |
| `recorder_hd_720p.webm` | 1280×720 | VP9 / WebM (MediaRecorder) | Zeitbasis 60 | 31 | ohne Duration-Header (Chrome-typisch) | 0,23 MB | Tag `alpha_mode=1` (Chromium-Eigenheit); Alpha-Ebene **vollständig opak** (YMIN = YMAX = 255) – der Plan war opak mit Matte |
| `mobile_hd_720p_vp9_alpha.webm` (Test 31, Handy-Kontext) | 1280×720 | VP9 / WebM | 24/1 | 24 | 1,000 s | 0,32 MB | **ja** – `alpha_mode=1` |
| `long_hd_720p_vp9_alpha.webm` (Test 32, Tab versteckt) | 1280×720 | VP9 / WebM | 30/1 | 120 | 4,000 s | 1,57 MB | **ja** – `alpha_mode=1`; Schätzung vor dem Start: 2,11 MB |

**Alpha-Nachweis (Export 1):** Mit `ffmpeg -c:v libvpx-vp9 … -vf alphaextract,signalstats,metadata=print` wurde die Alpha-Ebene separat dekodiert:

| Frame | Zeit | YMIN | YMAX | YAVG | Bedeutung |
| --- | --- | --- | --- | --- | --- |
| 0 | 0,0 s | 0 | 255 | 47,2 | transparenter Hintergrund + opake Karten |
| 15 | 0,5 s | 0 | 255 | 35,4 | dito |
| 30 | 1,0 s | 0 | 255 | 17,4 | dito |
| 45 | 1,5 s | 0 | 255 | 26,7 | dito |
| 59 | 1,967 s | 0 | 255 | 43,1 | dito (Loop-Ende ohne Lücke) |

Zusätzlich geprüft: vollständige Dekodierung ohne Fehler, Fortschrittsereignisse (Phasen `prepare` → `encode` → `finalize` → `done`, Frame-Zähler bis 60, ETA vorhanden), Dateiname `polaroid-flythrough_1280x720_30fps_webm-vp9_alpha.webm`, automatischer Download, Wiederherstellung des Preview-Viewports (1088×848 bei dpr 1, Canvas = Bühne).

**Matte-Nachweis (Export 3):** Die Ecken des dekodierten Frames haben die Farbe des Ersatz-Hintergrunds (#101014, Toleranz 28), kein Alpha-Tag im Container → der Film ist opak, nicht schwarz/transparent.

**Hintergrund-Nachweis (Export 2):** Ecken zeigen das Hintergrundbild (nicht die Matte, nicht Schwarz); Frame `opaque_fhd_frame.png` zeigt das Backdrop formatfüllend ohne Ränder, die Karten liegen davor.

**4K (Export 4):** 24 Frames in **1077 ms** (SwiftShader, opak, VP9; frühere Läufe 977–1077 ms je nach Rechnerlast). Während des Exports wurden **70 rAF-Ticks** (früher 65) und Fortschrittswerte von **36 % → 73 %** gemessen – die Oberfläche blieb reaktionsfähig und der Fortschrittsbalken lief weiter. Die Datei wurde vollständig nach 3840×2160/24 fps/24 Frames/1,0 s dekodiert; `opaque_4k_frame_small.png` zeigt den Frame.

**MediaRecorder (Export 5):** Echtzeitaufnahme ~1,5 s; 31 Frames statt der geplanten 36 (Echtzeit-Fallback unter Software-Rendering). Der Plan war opak mit Matte #101014, der Dialog zeigte die Warnstufe „Kein Alpha …“ und die Warnungen zu Echtzeit und Alpha, der Dateiname war `polaroid-flythrough_1280x720_24fps_mediarecorder.webm`. Die Alpha-Ebene der Aufnahme ist vollständig opak (255).

**Abbruch (Export 6):** 1080p-Export (240 Frames geplant) nach ~0,9 s abgebrochen → `ExportCancelledError`, Muxer sauber beendet, Dialog bleibt offen, Start-Button wieder aktiv, Preview-Canvas exakt 1088×848, kein Download.

## 5. Lastfall 217 Fotos

- Upload von 210 zusätzlichen JPEGs (480×720, 720×480, 720×400) zu 7 bestehenden Fotos; `addPhotoFiles` inkl. Dekodieren: ~5,1 s. Gesamter Test inkl. Warten auf Rahmen, Prüfungen und Wiedergabe: 6,4 s.
- Ergebnis: 217 Fotos, 217 Rahmen, 217 logische Karten (+ 217 Loop-Kopien im Tunnel = 434 Meshes), **4 Atlas-Texturen**, Fotokantenlänge automatisch auf 476 px reduziert, alle Kartenpositionen endlich, Freiraum eingehalten, Wiedergabe läuft, keine Fehler.
- Screenshot `09_217_photos.png`.

## 6. Lizenz, Tastatur und Oberfläche (neu geprüft)

| Prüfung | Ergebnis |
| --- | --- |
| Lizenzdialog (Screenshot `12_license_dialog.png`) | visuell kontrolliert: Titel „Lizenz & Danksagung“, Einleitungssatz mit v0.2.0 und MIT, Abschnitt App-Lizenz, zwei Bibliothekskarten (three.js 0.188.0 MIT, mediabunny 1.66.8 MPL-2.0 mit Quelltext-Link), fünf Werkzeuge, Links auf Lizenztexte, Fußnote, „Schließen“ |
| Lizenztexte im Build | `dist/licenses/LICENSE.txt`, `three.js-LICENSE.txt`, `mediabunny-LICENSE.txt`, `THIRD_PARTY_NOTICES.txt`; per HTTP 200 mit `text/plain; charset=utf-8` ausgeliefert (Test 27) |
| Meta und Kopfzeile | `<meta name="license" content="MIT">`, `<meta name="author" content="Polaroid Flythrough contributors">`, HTML-Kommentar mit SPDX-Kennung (Test 27) |
| Footer und leerer Zustand | „© 2026 Polaroid Flythrough · MIT-Lizenz · Dritte: three.js (MIT), mediabunny (MPL-2.0)“ + „Lizenz & Danksagung“ (Test 27) |
| Tastatur auf fokussiertem Button | Leertaste löst den Panel-Button aus, Wiedergabe bleibt pausiert; auf der Bühne schaltet Leertaste Play/Pause (Test 28) |
| Shortcuts im Dialog | `L` im Lizenzdialog ändert Loop nicht; Escape schließt (Test 27) |

## 7. Manuelle Prüfungen

| Prüfung | Ergebnis |
| --- | --- |
| `node scripts/setup.mjs` | „Abhängigkeiten sind bereits installiert“, „Build ist aktuell“, Exit 0, Protokoll in `logs/install.log` |
| `Polaroid-Flythrough.cmd --port=5182 --no-open` | startet Mini-Webserver, gibt URL/Ordner aus (Aufruf aus Git Bash mit `cmd //c ".\\Polaroid-Flythrough.cmd …"`) |
| `GET /` | 200, `text/html; charset=utf-8`, `Cache-Control: no-cache`, `X-Content-Type-Options: nosniff` |
| `GET /assets/index-*.js` | 200, `text/javascript; charset=utf-8`, vollständige Größe |
| `GET /assets/nope.js` | 404 |
| `GET /some/deep/route` | 200, `index.html` (SPA-Fallback) |
| `GET /../package.json` | 404 (kein Pfad-Ausbruch) |
| `HEAD /` | 200 mit korrekten Headern |
| Screenshots | `01_empty`, `02_loaded`, `03_frames_off`, `04_background`, `05_export_dialog`, `06_after_alpha_export`, `07_background_export_done`, `08_4k_done`, `09_217_photos`, `10_panel_collapsed`, `11_single_photo`, `12_license_dialog`, `13_mobile_empty`, `14_mobile_panel`, `15_mobile_export_dialog`, `16_mobile_stage`, `17_export_estimate`, `18_export_tab_hidden` – visuell kontrolliert (die vier Handy-Ansichten in 390×844: kein Überlauf, Schublade vollständig sichtbar, Dialoge bildschirmfüllend lesbar; 17: Plan mit „Dateigröße ≈ 2,11 MB (geschätzt)“; 18: Hinweis bei verstecktem Tab) |
| Tab-Hinweis (visuell) | Beim ersten Lauf lag der Hinweis im scrollbaren Dialog-Body und war unten abgeschnitten. Behoben: Hinweis sitzt fest zwischen Dialog-Body und Fußzeile (immer sichtbar) und der Fortschrittsblock scrollt beim ersten Fortschritt ins Sichtfeld. Test prüft, dass der Hinweis vollständig innerhalb des Dialogs liegt; Screenshot 18 danach erneut geprüft. |
| Handy-Layout (visuell) | Beim ersten Lauf wurde die Schublade während der Einblend-Animation (0,22 s) fotografiert und wirkte rechts abgeschnitten; zusätzlich waren Select-Felder im Export-Dialog zu schmal. Behoben: Panel-Transition erst nach dem ersten Zustand aktiv (`#app.ready`), Formularfelder im Dialog unter 620 px einspaltig (Label über dem Feld), Test wartet auf das Ende der Animation. Danach Screenshots erneut geprüft. |
| LAN-Modus | `node server/serve.mjs --lan`: Ausgabe enthielt lokale URL, 4 `Handy:`-Adressen (Tailscale, Ethernet, VMware) und Firewall-Hinweis. **Einschränkung der Testumgebung:** In der sandboxed Shell dieses Rechners erzwingt ein `NODE_OPTIONS`-Loopback-Preload, dass Node nur an `127.0.0.1` bindet; die LAN-Adressen waren daher von hier aus nicht erreichbar (Test wertet das als Umgebungsgrenze). Der Zugriff von einem echten Handy wurde **nicht** geprüft. |
| Release-Zip | `npm run release` → `release/Polaroid-Flythrough-0.2.zip`; Inhalt und Start aus dem entpackten Ordner geprüft (Abschnitt 8) |

### Während der Entwicklung und Prüfung gefundene und behobene Fehler

1. **Tunnel-Kamera lief rückwärts:** Eine geschlossene `CatmullRomCurve3` mit linearem Z-Verlauf erzeugte eine Schleife, die nach der Hälfte wieder nach oben lief. Behoben durch eine offene Spline von u = 0 bis 1 mit ganzzahligen Harmonischen – Position und Tangente sind an u = 0 und u = 1 identisch. Durch Unit-Test „Nahtloser Loop“ abgesichert.
2. **Lücke am Loop-Ende:** Jede Karte existierte nur einmal; kurz vor dem Loop-Wechsel war die Sicht leer. Behoben durch eine zweite Loop-Kopie jeder Karte bei `z − Periode`.
3. **Backdrop mit Rändern:** Die Sky-Plane war ein Weltobjekt und deckte bei Rollen/Neigen nicht das ganze Bild; außerdem war die Cover-Formel invertiert. Behoben: Backdrop ist Kind der Kamera, Cover-Formel korrigiert. Screenshot und FHD-Frame danach randlos.
4. **Papier zu dunkel:** Lichtwerte auf 2,8 / 1,9 / 0,5 abgestimmt.
5. **Leertaste auf fokussiertem Button** schaltete Play/Pause statt den Button auszulösen (vom Prüfer gefunden, siehe [REVIEW.md](REVIEW.md)). Behoben mit `ownsKeyboard()`; Test 28.
6. **MediaRecorder als Alpha-fähig versprochen** (vom Prüfer gefunden). Behoben: MediaRecorder gilt immer als opak (Matte), Hinweis und Dateiname angepasst; Unit-Test und Test 18.
6a. **Handy:** Panel-Transition lief beim Laden sichtbar ab und Selects im Export-Dialog waren im Hochformat abgeschnitten – behoben (siehe Abschnitt 7, „Handy-Layout“).
7. **Export-Texte in der Ansicht statt im Plan**, doppelte ETA-/Phasenbeschriftung, toter Code, doppelter Spline-Code – bereinigt (REVIEW.md, Abschnitt 2).
8. **Testrobustheit:** Erwartungen an dokumentiertes Verhalten angepasst (nicht die App), z. B. Play-Fortschritt unter SwiftShader.
9. **Sanftes Schwingen wirkte ruckelig (Rückmeldung des Nutzers):** Drei Ursachen in `cameraRig.ts`: (a) zwei überlagerte Harmonische (62 % / 38 %) mit versetzten Phasen ließen die Querbewegung unregelmäßig hin- und herschwenken, (b) die Blickrichtung folgte der vollen Tangente der Bahn, wodurch die Kamera bis ±13,6° (ca. 20°/s, mehrere Richtungswechsel pro Loop) gierte, (c) die Bogenlängen-Parametrisierung der Spline ließ die Vorwärtsgeschwindigkeit um ±2 % schwanken. Neu: analytische Bahn in geschlossener Form, eine Ellipsen-Schwingung pro Loop, Blick nur mit 25 % der Querbewegung. Messung im laufenden Browser (7 Fotos, Standardwerte, 14 s): Gieren ±2,8° statt ±13,6°, max. 1,24°/s statt ca. 19°/s, Vorwärtsgeschwindigkeit exakt 1,7000 E/s, Querbeschleunigung max. 0,147 E/s² mit genau zwei Vorzeichenwechseln pro Loop. Unit-Tests in `cameraRig.test.ts`; E2E-Tests unverändert grün.
10. **Hintergrundbild stand auf dem Kopf (Rückmeldung des Nutzers, oben und unten vertauscht):** Die Backdrop-Textur entsteht aus einem `ImageBitmap`; WebGL ignoriert dafür `UNPACK_FLIP_Y_WEBGL`, Three.js lädt das Bild deshalb ohne Spiegelung hoch und es erschien auf dem Kopf. Messung in der Vorschau vorher: oberer Rand blau `[0,0,255]`, unterer Rand rot `[255,0,0]`. Behoben: `texture.flipY = false` und gespiegelte V-Koordinaten der Ebene. Nachher: oben rot, unten blau; E2E-Test 35 prüft die Pixel.
11. **Parallax unsichtbar (Rückmeldung des Nutzers):** Die Verschiebung wurde in Welteinheiten der Backdrop-Ebene (Entfernung 80) berechnet und auf ±10 % der halben Größe begrenzt. Die Kamera schwenkt bei Standardwerten aber nur ca. ±0,7 Einheiten seitlich, das Bild verschob sich also um weniger als 1 % der Sicht – nicht wahrnehmbar. Behoben: Verschiebung als Anteil der sichtbaren Sicht, normiert auf die größte Auslenkung des aktuellen Layouts und Sway-Werts (`rangeX = max(0,25, spreadX · 0,38 · sway)`, analog Y), bis 10 % von `halfW` bzw. 8 % von `halfH` bei Parallax 1. Messung (7 Fotos, Sway 0,6, t = 5,75 s, camX = 0,73): Parallax 0 → 0 %; 0,5 → 5,7 %; 1 → 11,8 % der halben Sichtbreite, jeweils entgegengesetzt zur Kamera. E2E-Test 36. Bei „Sanftes Schwingen“ 0 steht die Kamera still in der Mitte – dann bewegt sich auch der Hintergrund nicht; das ist so gewollt.
12. **Geschwindigkeit (Wunsch des Nutzers, neues Bedienelement):** Neuer Regler `Geschwindigkeit` (0,25–3,00×) im Abschnitt „Kamera“, Standard 1,00×. Der Flugweg bleibt gleich, nur das Tempo ändert sich: Videolänge (und Zeitachse, Frames, geschätzte Größe) = Dauer ÷ Geschwindigkeit (`flightDuration()` in `types.ts`; benutzt von `CameraRig`, `planForSettings()`, Wiedergabe und Anzeige). Der Tunnel-Loop bleibt für jeden Faktor nahtlos, weil eine volle Runde nach Dauer ÷ Tempo abgeschlossen ist. Unit-Tests (Rig und Export-Plan) und E2E-Test 34.

## 8. Release-Zip

- Datei: `release/Polaroid-Flythrough-0.2.zip` (Version 0.2, App-Version 0.2.0, 0,63 MB, entpackt 1,9 MB, 83 Dateien).
- Inhalt (Ordner `Polaroid-Flythrough-0.2/`): `src/`, vorgebautes `dist/` inkl. `dist/licenses/`, `dist/manifest.webmanifest` und `dist/icons/` (3 PNG), `public/` inkl. Manifest und Icons, `server/serve.mjs`, `scripts/setup.mjs`, `scripts/make-icons.ps1`, `scripts/build-release.mjs`, `Polaroid-Flythrough.cmd`, `Handy.cmd`, `Install.cmd`, `Start.cmd`, `index.html`, `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `README.md`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, `licenses/`, `docs/` (alle Seiten), `VERSION`, `tests/unit`, `tests/fixtures`, `tests/e2e/run-e2e.mjs`.
- Nicht enthalten: `node_modules/`, `release/`, `logs/`, Test-Artefakte (Screenshots/Videos).
- Eigenständige Prüfung (nach dem letzten Build): Zip in ein temporäres Verzeichnis entpackt (83 Dateien, 1,9 MB; `Handy.cmd`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, `licenses/`, `public/licenses/`, `public/manifest.webmanifest`, `dist/manifest.webmanifest`, `dist/icons/` (3 PNG), `public/icons/` (3 PNG), `dist/licenses/` und alle 8 Dokumentationsseiten vorhanden), daraus den Mini-Webserver gestartet (`node server/serve.mjs --port=5211 --no-open`); `/`, `/manifest.webmanifest` (`application/manifest+json; charset=utf-8`) und `/icons/icon-512.png` (`image/png`) mit HTTP 200. Frühere Prüfung (vor der Handy-Ergänzung) zusätzlich mit Browser-Smoke-Test gegen die entpackte App: Dialog „Lizenz & Danksagung“ geöffnet (2 Laufzeit-Einträge, Footer-Zeile, 4 Links auf `./licenses/*.txt`), alle vier Lizenztexte per HTTP 200 als `text/plain; charset=utf-8` abgerufen (u. a. MPL-2.0 mit 16,7 kB); danach zwei Fotos aus den mitgelieferten Fixtures geladen und Export „HD 1280×720, 24 fps, 1 s“ → `polaroid-flythrough_1280x720_24fps_webm-vp9_alpha.webm`; ffprobe: VP9, 1280×720, 24 Frames, Dauer 1,0 s, `alpha_mode=1`; keine Seiten- oder Konsolenfehler. Für den reinen Start genügt Node.js ≥ 20; `npm install` ist nur für eigene Änderungen/Neubau nötig. `/`, das JS-Bundle und alle Lizenztexte wurden mit 200 ausgeliefert. Browser-Smoke-Test gegen die entpackte App: Dialog „Lizenz & Danksagung“ geöffnet (2 Laufzeit-Einträge, Footer-Zeile, 4 Links auf `./licenses/*.txt`), alle vier Lizenztexte per HTTP 200 als `text/plain; charset=utf-8` abgerufen (u. a. MPL-2.0 mit 16,7 kB); danach zwei Fotos aus den mitgelieferten Fixtures geladen und Export „HD 1280×720, 24 fps, 1 s“ → `polaroid-flythrough_1280x720_24fps_webm-vp9_alpha.webm`; ffprobe: VP9, 1280×720, 24 Frames, Dauer 1,0 s, `alpha_mode=1`; keine Seiten- oder Konsolenfehler. Für den reinen Start genügt Node.js ≥ 20; `npm install` ist nur für eigene Änderungen/Neubau nötig.

## 9. Reproduktion

```bash
npm install
npm run build
npm test            # 53 Unit-Tests
npm run test:e2e    # 37 Browser-Tests, schreibt tests/e2e/artifacts/report.json
npm run release     # baut release/Polaroid-Flythrough-0.2.zip
```

Voraussetzungen für `test:e2e`: installiertes Chrome oder Edge (oder `CHROME_PATH` setzen) sowie `ffmpeg`/`ffprobe` im `PATH` (ohne ffmpeg laufen die Browser-Tests weiter, die Video-Prüfungen werden dann übersprungen).

## 10. Artefakte in `tests/e2e/artifacts/`

| Datei | Inhalt |
| --- | --- |
| `report.json`, `e2e.log` | Ergebnis, Dauer und Fehlermeldungen aller 34 Tests, `stressInfo` |
| `01_empty.png` … `18_export_tab_hidden.png` | Screenshots der geprüften Zustände (13–16 im Handy-Format 390×844, 2× Pixeldichte; 17–18 Export-Plan mit Schätzung bzw. Tab-Hinweis) |
| `alpha_hd_720p_vp9.webm`, `alpha_hd_720p_vp9_frame30.png` | Alpha-Export und extrahierter Frame |
| `opaque_fhd_1080p_h264_bg.mp4`, `opaque_fhd_frame.png` | Full-HD-Export mit Hintergrundbild |
| `matte_hd_720p_h264.mp4` | HD-Export mit Matte |
| `opaque_4k_2160p_vp9.webm`, `opaque_4k_frame_small.png` | 4K-Export und verkleinerter Frame |
| `recorder_hd_720p.webm` | MediaRecorder-Fallback (opak) |
| `mobile_hd_720p_vp9_alpha.webm` | Alpha-Export aus dem Handy-Kontext (Test 31) |
| `long_hd_720p_vp9_alpha.webm` | 4-Sekunden-Alpha-Export bei verstecktem Tab (Test 32) |

## 11. Grenzen dieser Prüfung

- Getestet wurde nur **Chrome 159** (headless, SwiftShader). Firefox/Safari und echte GPU-Beschleunigung wurden nicht geprüft; die App prüft Codecs zur Laufzeit und zeigt nicht unterstützte Profile im Dialog an.
- **4K mit Alpha** (zwei parallele VP9-Encoder) ist implementiert, wurde automatisiert aber nur in HD (Alpha) und 4K (opak) geprüft.
- Der MediaRecorder-Export ist Echtzeit; der WebM-Datei von Chrome fehlt der Duration-Header, und die Framerate kann abweichen. Die Alpha-Ebene war im Test vollständig opak – die App plant MediaRecorder deshalb immer opak.
- Die Wiedergabe-Geschwindigkeit mit 200+ Fotos unter Software-Rendering ist nicht aussagekräftig für GPU-Systeme.
- Farben: Der Export mit ACES-Tonemapping ist ein filmischer Look; für farbverbindliche Ausgaben Tonemapping in der App abschalten.
- Die Lizenzprüfung ist eine technische Prüfung (Dateien vorhanden, Inhalte korrekt, Links erreichbar), keine Rechtsberatung.
- **Tab im Hintergrund:** Tests 32/33 emulieren den versteckten Tab über `document.hidden` und `visibilitychange`, keinen echten Tab-Wechsel mit Browser-Drosselung. Für WebCodecs ist das unkritisch (kein Warten auf `requestAnimationFrame`), die MediaRecorder-Warnung ist belegt durch die bekannte Timer-Drosselung von Hintergrund-Tabs, aber nicht separat gemessen.
- **Geschätzte Dateigröße:** Der Wert ist Bitrate × Dauer und damit nur ein Richtwert (im Test 2,11 MB geschätzt zu 1,57 MB tatsächlich). Die echte Größe steht nach dem Export im Ergebnis.
- **Handy:** Geprüft wurde ein emulierter Handy-Kontext in Chrome (390×844, Touch, 2× Pixeldichte) gegen `http://127.0.0.1`, **kein echtes Handy** und kein iOS-Safari/Android-Chrome auf Hardware.
- **LAN-Zugriff vom Handy:** Auf dem Testrechner war der Zugriff über die LAN-Adresse wegen des Loopback-Preloads der Test-Shell nicht möglich (Abschnitt 7). Die Serverausgabe, Auslieferung über HTTP, Manifest, Icons und der Pfadschutz wurden geprüft; der echte Zugriff von einem zweiten Gerät im WLAN ist offen und hängt zusätzlich an der Windows-Firewall-Freigabe für Node.js.
- **Export über LAN (http):** Nicht separat gemessen. Erwartet wird der MediaRecorder-Fallback (Echtzeit, opak), weil WebCodecs einen sicheren Kontext verlangt; der MediaRecorder-Fallback selbst ist in Test 18 (Desktop) geprüft, der Alpha-Export im Handy-Kontext in Test 31 (über `127.0.0.1`).

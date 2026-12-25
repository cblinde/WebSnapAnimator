# Review-Bericht – Polaroid Flythrough v0.1.0

Stand: 25.12.2026 · Anlass: unabhängige Prüfung („review“) der Version 0.1.0 vor der Weitergabe.

Die Prüfung wurde von einem separaten Prüfer ohne Schreibrechte durchgeführt. Er hat den gesamten Quelltext gelesen (`src/`, `index.html`, `server/`, `scripts/`, `tests/`), die gebaute App auf einem lokalen Server gestartet und mit eigenen Testskripten in Chrome 159 (headless) sechs Szenarien ausprobiert. Die 27 Browser-Tests der bestehenden Suite hat er nicht erneut ausgeführt, sondern sich auf den Bericht in `docs/TESTBERICHT.md` verlassen.

## 1. Bewertung des Prüfers (vor den Korrekturen)

| Bereich | Note | Begründung des Prüfers |
| --- | --- | --- |
| Fachliche Abdeckung (Spec) | 8/10 | Alle geforderten Funktionen sind vorhanden und laufen. Zwei Ehrlichkeitslücken: Alpha-Versprechen beim MediaRecorder-Fallback und nicht geprüfte Kombinationen (4K mit Alpha, andere Browser). |
| Entwurf (Design) | 6/10 | Funktioniert, aber zwei sehr große Klassen (`AppController`, `AppUi`) und doppelte Zuständigkeiten. |
| Korrektheit | 8/10 | Ein reproduzierbarer Bedienfehler (Leertaste auf fokussierten Buttons), sonst lief alles. |
| Qualität | 6/10 | Rund 20–25 % der Zeilen ließen sich ohne Verhaltensänderung zusammenfassen oder streichen. |

## 2. Befunde und was damit passiert ist

### Behoben in dieser Überarbeitung

| # | Befund | Schwere | Lösung | Nachweis |
| --- | --- | --- | --- | --- |
| 1 | **Leertaste auf einem fokussierten Button** löste nicht den Button aus, sondern Play/Pause. Tastaturnutzer konnten Buttons nicht mit der Leertaste bedienen. | Fehler (Bedienbarkeit) | `src/ui/ui.ts`: neuer Helfer `ownsKeyboard()`; Eingabefelder, Links, Buttons, Summary und Elemente mit `role="button"` behalten ihre Tasten. Zusätzlich: globale Kürzel pausieren bei gehaltenen Tasten (`e.repeat`) und bei jedem offenen Dialog (`dialog[open]`). | E2E-Test „Tastatur: Leertaste aktiviert einen fokussierten Button (kein Play-Toggle)“ |
| 2 | **MediaRecorder-Fallback versprach Alpha.** Die Eignung wurde aus der Browser-Kennung geraten, der Dialog schrieb „Transparenz aktiv … echtes Alpha“ und die Datei hieß `…_alpha.webm` – garantiert war das nie. | Falschaussage | `src/export/capabilities.ts`: MediaRecorder gilt immer als „ohne Alpha“. Automatische Profilwahl nutzt MediaRecorder nur noch als letzten Ausweg ohne Alpha-Anspruch. Der Plan rendert dann auf der Ersatzfarbe (#101014), nennt das klar im Hinweis und in den Warnungen, und der Dateiname enthält kein `_alpha`. Neue Profilbezeichnung: „MediaRecorder · Echtzeit-Fallback (WebM, ohne Alpha-Garantie)“. | Unit-Test „MediaRecorder is never planned as transparent“; E2E-Test „Export 5“ prüft Hinweis, Warnungen, Dateinamen und Plan; ffprobe der Aufnahme zeigt Alpha-Ebene vollständig opak (YMIN = YMAX = 255) |
| 3 | **Export-Texte lagen in der Oberfläche**, nicht im Export-Plan. Die Ansicht filterte Warnungen über einen deutschen Textausschnitt (`w.includes('kein Alpha')`), und Hinweis, Kurzfassung und Zusammenfassung wurden an zwei Stellen gebaut. | Wartbarkeit | `ExportPlan` enthält jetzt `summary`, `quickSummary`, `hint`, `hintLevel` und `warnings`. Die Oberfläche zeigt nur noch an, was der Plan liefert. Doppelte ETA-Anzeige und doppelt gesetzte Beschriftung „Vorbereitung“ entfernt. | Unit-Tests für Hinweisstufen und Zusammenfassungen; E2E-Tests 13–18 |
| 4 | **Tote Schnittstellen und Zustände** (u. a. `planSummary`, `FPS_OPTIONS`, `getRenderSettings/getLayout/getSeed`, `exportError`, `LayoutResult.swayX/swayY`, `AtlasPage.size`, Phase `'render'`, `.has-photos`). | Qualität | Entfernt. `travelSpeed()` wird jetzt in `ui.ts` benutzt, statt die Formel erneut hinzuschreiben. | `tsc --noEmit` mit `noUnusedLocals`; Unit- und E2E-Tests |
| 5 | **Fast gleicher Spline-Code** für Tunnel und Shot in `cameraRig.ts`. | Qualität | Gemeinsamer Baustein `buildSpline(samples, zOf, latOf)`; Verhalten unverändert (Kamera-Unit-Tests prüfen Loop, Freiraum, Shot-Ende). | Unit-Tests `cameraRig.test.ts` |
| 6 | **Lizenzinformationen fehlten** in App und Repository. | Fachliche Lücke | App-Lizenz MIT, Drittenhinweise, vollständige Lizenztexte, Dialog „Lizenz & Danksagung“, Hinweise in Footer und leerem Zustand. Siehe `docs/LIZENZEN.md`. | Unit-Test `licensing.test.ts`; E2E-Test „Lizenz & Danksagung“ |
| 7 | **Dokumentation** bestand nur aus README und Testbericht. | Fachliche Lücke | Ausführliche Dokumentation unter `docs/` (Handbuch, Architektur, Export, Entwicklung, Lizenzen, Review, Testbericht). Siehe `docs/README.md`. | – |

### Bewusst offen gelassen (technische Schuld)

Diese Punkte sind Entwurfs-/Qualitätsthemen ohne akuten Fehler. Sie wurden notiert, aber nicht in dieser Runde umgebaut, um das geprüfte Verhalten nicht zu gefährden.

| Befund | Einschätzung | Empfohlener nächster Schritt |
| --- | --- | --- |
| `AppController` trägt viel Verantwortung (Einstellungen, Fotos, Rahmen-Erzeugung, Wiedergabe, Export). | Mittel | `FramePipeline` (Cache, Token, Yields) und `ExportJob` (Start, Abbruch, Fortschritt) als eigene Klassen herauslösen; Einstellungen über eine typisierte Pfad-Liste statt Zeichenketten. |
| `AppUi` bündelt viele Bereiche (Panel, Fotoliste, Transport, Export-Dialog, Tastatur). | Mittel | In kleine Bausteine je Bereich teilen (Muster: `src/ui/licenseDialog.ts`). Erster Schritt könnte ein eigener `exportDialog.ts` sein. |
| `SceneManager` merkt sich `lastFrames`/`lastFrameSettings`, nur um beim Wechsel Tunnel ↔ Shot die Meshes neu zu bauen. | Gering | Entscheidung in den Controller verlagern; die Szene besitzt dann nur GPU-Objekte. |
| 4K **mit** Alpha und andere Browser (Firefox, Safari) sind weiterhin nicht automatisiert geprüft. | Gering (Umgebung) | Auf einem Rechner mit GPU und in Firefox/Safari manuell exportieren; Ergebnisse in `docs/TESTBERICHT.md` ergänzen. |
| `window.__polaroidApp` legt den Controller für Tests offen. | Gering | Nur in Entwicklungs-/Test-Builds setzen (`import.meta.env.DEV` oder ein Test-Flag). |

## 3. Was sich für Nutzer ändert

- **MediaRecorder-Export** liefert jetzt immer einen opaken Film auf der Ersatzfarbe und sagt das klar. Für echtes Alpha „WebM · VP9“ (oder „Automatisch“) nutzen.
- **Leertaste** auf einem fokussierten Button löst den Button aus; nur auf der Bühne oder auf leeren Flächen schaltet sie Play/Pause.
- **Lizenz & Danksagung** ist über den Footer im Panel und über den leeren Zustand erreichbar.
- Export-Zusammenfassung nennt zusätzlich die Videolänge (`… Frames (0:14) · …`).

## 4. Prüfstand nach der Überarbeitung

| Prüfung | Ergebnis |
| --- | --- |
| `npm run build` (Typecheck + Vite) | bestanden |
| Unit-Tests (Vitest) | **48/48** in 7 Dateien (vorher 42/42) |
| Browser-Tests (`npm run test:e2e`) | **29/29** inkl. neuer Lizenz- und Tastatur-Tests (vorher 27/27) |
| Release-Zip | neu gebaut, Inhalt und Start aus dem entpackten Ordner geprüft (`docs/TESTBERICHT.md`, Abschnitt 8) |

Details zu allen Messwerten: [TESTBERICHT.md](TESTBERICHT.md).

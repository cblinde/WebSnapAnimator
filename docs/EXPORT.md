# Video-Export – Funktionsweise, Profile und Prüfung

Diese Seite erklärt, wie der Video-Export von Polaroid Flythrough v0.2.0 arbeitet, welches Profil wann gewählt wird, wie Alpha entsteht, was die Ersatzfarbe („Matte“) bedeutet und welche Ergebnisse die Tests geliefert haben.

## 1. Zwei Engines

| Engine | Wann | Eigenschaften |
| --- | --- | --- |
| **WebCodecs + mediabunny** (primär) | wenn `VideoEncoder` und `VideoFrame` vorhanden sind und der Encoder das Profil unterstützt | deterministisch (Frame i bei Zeit `i / fps`), kein Frame-Verlust, Fortschritt und ETA, Abbruch, echte Alpha-Ausgabe für VP8/VP9 in WebM |
| **MediaRecorder** (Fallback) | wenn WebCodecs fehlt oder nicht unterstützt wird, oder wenn das Profil ausdrücklich gewählt ist | Echtzeitaufnahme über `canvas.captureStream(fps)`, Dauer ≈ Videolänge, Frames können verworfen werden, **immer opak** (Ersatzfarbe) |

Der Dialog „Video exportieren“ zeigt jederzeit, welche Profile der aktuelle Browser kann (Codec-Prüfung), was geplant ist (Export-Plan inkl. **geschätzter Dateigröße**) und welche Warnungen gelten.

**Wann welche Engine läuft:** WebCodecs gibt es nur in **sicheren Kontexten** (`https://…`, `http://localhost:…`, `http://127.0.0.1:…`). Wird die App z. B. auf dem Handy über `http://<LAN-IP>:5173/` geöffnet, fehlen `VideoEncoder`/`VideoFrame`; die App fällt dann automatisch auf **MediaRecorder** zurück (Echtzeit, immer opak mit Ersatzfarbe). Das ist keine Einstellung, sondern eine Browser-Regel. Für Alpha-Exporte über das Netzwerk muss die App über HTTPS ausgeliefert werden (z. B. Reverse Proxy); auf dem Rechner selbst genügt `http://127.0.0.1:5173/`.

## 2. Ablauf eines Exports (WebCodecs)

1. **Plan** (`getPlan()`): `resolveExportPlan()` hat Profil, Größe, FPS, Frameanzahl, Bitrate, Alpha/Matte und alle Texte festgelegt. Ein blockierender Plan (Profil nicht unterstützt) verhindert den Start.
2. **Vorbereitung (Staging):** `exportVideo()` merkt sich die Vorschaugröße, stellt den Renderer auf `Breite × Höhe` mit `devicePixelRatio = 1` und meldet Phase `prepare`.
3. **Rendern und Kodieren, Frame für Frame:**
   - `t = i / fps` (i = 0 … frames − 1); `scene.renderAt(t, matteColor)` rendert genau diesen Zeitpunkt. Ohne Matte bleibt der Puffer transparent.
   - `await source.add(t, 1/fps, { keyFrame: i % round(fps·2) === 0 })` gibt das Canvas an mediabunny. Dadurch entsteht alle 2 Sekunden ein Keyframe.
   - Nach jedem Frame wird an den Main-Thread abgegeben (`yieldToMain` über `MessageChannel`), jeder 4. Frame zusätzlich mit `yieldForPaint` (wartet auf `requestAnimationFrame`, höchstens 34 ms). So bleibt die Oberfläche auch bei 4K bedienbar.
   - Fortschritt: `fraction = min(0.97, (i+1)/frames · 0,97)`, `etaSeconds = elapsed / fraction − elapsed`.
4. **Abschluss:** Phase `finalize` mit 98 %, `await output.finalize()`, Phase `done` mit 100 % und Meldung „Fertig in m:ss · X MB“.
5. **Download:** `downloadBlob()` erzeugt eine Objekt-URL, klickt ein verstecktes `<a download>` an und gibt die URL nach 60 s frei. Dateiname: `polaroid-flythrough_<Breite>x<Höhe>_<fps>fps_<Profil>[_alpha].<webm|mp4>`.
6. **Aufräumen (immer, auch bei Fehler/Abbruch):** Vorschaugröße und Pixelverhältnis wiederherstellen, Vorschau neu rendern. Bei Abbruch (`AbortSignal`) wirft der Exporter `ExportCancelledError`, `output.cancel()` räumt den Muxer auf; die Oberfläche zeigt „Export abgebrochen.“ und der Start-Button ist wieder aktiv.

### Container

- **WebM:** `WebMOutputFormat` (VP9, VP8, AV1).
- **MP4:** `Mp4OutputFormat({ fastStart: 'in-memory' })` – der Index (moov) steht am Dateianfang, dadurch starten Player und Schnittprogramme sofort. H.264 (AVC) oder AV1.

### Wie kommt Alpha in die Datei?

Chrome akzeptiert im WebCodecs-`VideoEncoder` kein `alpha: 'keep'` – ein einzelner Encoder kann dort kein Alpha liefern. mediabunny löst das für VP8/VP9 in WebM so: Es kodiert die Alpha-Ebene als **zweiten VP9/VP8-Stream** und schreibt sie als WebM-`BlockAdditional` mit `AlphaMode = 1` in den Container. Der Plan setzt dafür `alpha: 'keep'` an der `CanvasSource` (was `canEncodeVideo` bestätigt) und rendert die Szene ohne Matte.

Ergebnis (per ffmpeg geprüft): `alpha_mode=1`, und die separat dekodierte Alpha-Ebene enthält transparente Pixel (0) und opake Karten (255).

## 3. Profile

| ID | Bezeichnung im Dialog | Container | Codec | Alpha | Engine |
| --- | --- | --- | --- | --- | --- |
| `webm-vp9` | WebM · VP9 (Alpha möglich) | `.webm` | VP9 | **ja** | WebCodecs + mediabunny |
| `webm-vp8` | WebM · VP8 (Alpha möglich) | `.webm` | VP8 | **ja** | WebCodecs + mediabunny |
| `webm-av1` | WebM · AV1 (ohne Alpha) | `.webm` | AV1 | nein | WebCodecs + mediabunny |
| `mp4-avc` | MP4 · H.264 / AVC (ohne Alpha) | `.mp4` | H.264 | nein | WebCodecs + mediabunny |
| `mp4-av1` | MP4 · AV1 (ohne Alpha) | `.mp4` | AV1 | nein | WebCodecs + mediabunny |
| `mediarecorder` | MediaRecorder · Echtzeit-Fallback (WebM, ohne Alpha-Garantie) | `.webm`/`.mp4` | was der Browser kann | nein (immer Matte) | MediaRecorder |

Auflösungen: HD 1280×720, Full HD 1920×1080, 4K 3840×2160. FPS: 24, 30, 60.

Die Videolänge ist die **Flugdauer** = Kamera-Dauer ÷ Geschwindigkeit (`flightDuration()`). Beispiel: Dauer 14 s, Geschwindigkeit 2× → 7 s Video mit 210 Frames bei 30 fps. Frames, Dauer, geschätzte Größe und Dateiname folgen automatisch.

### Codec-Prüfung

`detectCapabilities(resolution, fps)` fragt für jedes WebCodecs-Profil `canEncodeVideo(codec, { width, height, frameRate, quality: { bitrate }, alpha })`. Das Ergebnis wird pro Auflösung/FPS gecacht. Für MediaRecorder wird die erste unterstützte MIME-Art aus `video/webm;codecs=vp9`, `video/webm;codecs=vp8`, `video/webm`, `video/mp4;codecs=avc1`, `video/mp4` gewählt. Die Profilliste im Dialog zeigt ✓/✗, die Kennzeichnung „Alpha“/„ohne Alpha“ und bei Fehlern den Grund als Tooltip.

## 4. Plan und Alpha-Entscheidung

Eingaben: Exporteinstellungen (Auflösung, FPS, Profil, Alpha-Modus, Ersatzfarbe), Fähigkeiten, ob ein Hintergrundbild gesetzt ist, und die Dauer.

**Alpha-Modus:**
- `auto` (Standard): Transparenz ist gewünscht, wenn **kein** Hintergrundbild gesetzt ist.
- `opaque`: Der Film soll opak sein; die Ersatzfarbe wird verwendet.

### Automatische Profilwahl

| Situation | Reihenfolge |
| --- | --- |
| Alpha gewünscht (`auto`, kein Hintergrundbild) | `webm-vp9` → `webm-vp8` → sonst erstes unterstütztes Profil (opak mit Matte) |
| Opak (Hintergrundbild oder `opaque`) | `mp4-avc` → `webm-vp9` → `webm-vp8` → `mp4-av1` → `webm-av1` → `mediarecorder` |

### Entscheidungstabelle

| Hintergrundbild | Alpha-Modus | Profil kann Alpha? | Ergebnis | Hinweis im Dialog | Dateiname |
| --- | --- | --- | --- | --- | --- |
| nein | `auto` | ja (VP9/VP8 mit WebCodecs) | **transparent** | „Transparenz aktiv: … schreibt echtes Alpha …“ (neutral) | `…_alpha.webm` |
| nein | `auto` | nein | **opak mit Matte** | „Kein Alpha mit „…“ in diesem Browser. Statt stillschweigend Schwarz zu rendern, … Ersatz-Hintergrund #101014 …“ (Warnung) + bei MediaRecorder zwei Warnungen | ohne `_alpha` |
| nein | `opaque` | egal | **opak mit Matte** | „Opaker Export gewählt: Der Film bekommt den Ersatz-Hintergrund …“ (Info) | ohne `_alpha` |
| ja | egal | egal | **opak (Hintergrundbild)** | „Hintergrundbild aktiv: Der Export ist opak. …“ (Info) | ohne `_alpha` |
| – | – | Profil nicht unterstützt | **blockiert** | Fehlermeldung als Hinweis (Error), Start-Button deaktiviert | – |

Die Matte-Farbe ist standardmäßig `#101014` (fast schwarz, aber nicht Schwarz) und im Dialog wählbar. **Nie** wird stillschweigend ein schwarzer oder transparenter Hintergrund erzeugt, wo Opakheit erwartet wird.

**MediaRecorder ist nie „transparent“:** Alpha mit MediaRecorder hängt vom Browser ab (Chromium behält Canvas-Alpha bei WebM/VP8/VP9, andere Engines nicht) und ist nicht garantierbar. Deshalb plant die App MediaRecorder immer mit Matte. Im Test hatte die Aufnahme zwar das Tag `alpha_mode=1` (Chromium-Eigenheit), die Alpha-Ebene war aber vollständig opak (YMIN = YMAX = 255).

### Texte kommen aus dem Plan

`ExportPlan` enthält `summary`, `quickSummary`, `hint`, `hintLevel` (`neutral` | `info` | `warn` | `error`), `warnings`, `blockingReason`, `bitrate` und `estimatedBytes`. Die Oberfläche setzt nur noch Klassen und Text ein. Dadurch können Hinweis und Warnungen nicht auseinanderlaufen.

**Geschätzte Dateigröße:** `estimatedBytes = round(bitrate × Dauer / 8)`. Sie steht im Dialog-Plan (`… · Bitrate ≈ 4,4 Mbit/s · Dateigröße ≈ 2,11 MB (geschätzt)`) und in der Panel-Kurzfassung (`… · ≈ 2,11 MB`). Der Wert ist ein **Richtwert**: Die Bitrate ist eine Qualitätsvorgabe an den Encoder; die echte Größe hängt vom Bildinhalt ab (im Test: 2,11 MB geschätzt, 1,57 MB tatsächlich bei 4 s HD/30 fps VP9 mit Alpha). Der Dialog nennt ihn deshalb ausdrücklich „geschätzt“.

## 5. Bitrate

```
basis   = clamp(Breite · Höhe · FPS · 0,16, 4 000 000, 80 000 000)   [Bit/s]
Faktor  = 1,25 für H.264 · 0,70 für AV1 · 1,0 sonst
bitrate = round(basis · Faktor / 1000) · 1000
```

| Auflösung | 24 fps VP9/VP8 | 30 fps VP9/VP8 | 60 fps VP9/VP8 | 30 fps H.264 | 30 fps AV1 |
| --- | --- | --- | --- | --- | --- |
| HD 1280×720 | 4,0 Mbit/s | 4,4 Mbit/s | 8,8 Mbit/s | 5,5 Mbit/s | 4,0 Mbit/s |
| Full HD 1920×1080 | 8,0 Mbit/s | 10,0 Mbit/s | 19,9 Mbit/s | 12,4 Mbit/s | 7,0 Mbit/s |
| 4K 3840×2160 | 31,8 Mbit/s | 39,8 Mbit/s | 79,6 Mbit/s | 49,8 Mbit/s | 27,9 Mbit/s |

Die Bitrate ist ein Richtwert für den Encoder (`Quality`), keine Garantie für die Dateigröße. Die **geschätzte Dateigröße** vor dem Export ist `round(bitrate × Dauer / 8)`; siehe Abschnitt 4.

## 6. Fortschritt, Abbruch, Oberfläche

Fortschrittsereignis (`ExportProgress`): `phase`, `frame`, `totalFrames`, `fraction` (0…1), `etaSeconds`, `elapsedSeconds`, `message`.

| Phase | Anzeige | fraction |
| --- | --- | --- |
| `prepare` | „Vorbereitung“ | 0 |
| `encode` | „Kodieren · Frame x / y“ + „Frame x / y · ETA m:ss“ | bis 97 % |
| `finalize` | „Abschluss · Frame y / y“ | 98 % |
| `done` | „Fertig“ (Balken verschwindet, Ergebniszeile erscheint) | 1 |

Während des Exports sind alle Export-Steuerelemente, „Schließen“ und ✕ gesperrt; „Export abbrechen“ erscheint. Escape und Klick auf den Hintergrund schließen den Dialog nicht. Nach Ende oder Abbruch wird die Vorschau wiederhergestellt; das Ergebnis nennt Dateiname, Größe, Exportzeit in Sekunden (ganzzahlig gerundet) und Frameanzahl.

**MediaRecorder-Fortschritt:** Echtzeit, Meldung „Echtzeitaufnahme m:ss / m:ss“, ETA = Restdauer.

### Lange Exporte: Panel, Hintergrund-Tab

- **Panel bleibt synchron:** Die Zeile unter „Export“ im Panel zeigt vor dem Start den Plan (`quickSummary` inkl. geschätzter Größe), während des Exports `Export läuft: 42 % · Frame 178 / 420 · ETA 0:05` und danach `Zuletzt exportiert: Dateiname · Größe · Zeit`. Ändert sich der Plan (Dauer, Export-Einstellungen, Hintergrundbild), verschwindet die Ergebniszeile wieder. Export-Einstellungen in Panel **und** Dialog sind während des Exports gesperrt, damit der angezeigte Plan nicht vom laufenden Export abweicht; der Controller hält den laufenden Plan in `activePlan`.
- **Tab im Hintergrund:** `visibilitychange` zeigt im Dialog (außerhalb des Scrollbereichs, immer sichtbar) und in der Panel-Zeile einen Hinweis, solange `document.hidden` gilt und ein Export läuft:
  - **WebCodecs:** „Der Tab ist im Hintergrund. Der Export läuft weiter (WebCodecs) – du musst nichts tun. Lass das Fenster nur offen, bis der Download startet.“ Der Export rendert und kodiert weiter: `yieldForPaint()` wechselt bei `document.hidden` auf `yieldToMain()` (MessageChannel statt `requestAnimationFrame`), es wird also nicht auf ein Bild-Takt gewartet. Der Test Export 7 führt einen 4-Sekunden-Export mit Alpha vollständig bei `document.hidden === true` durch (Download kommt an, 120 Frames, `alpha_mode=1`).
  - **MediaRecorder:** Warnstufe (gelb): „… Die Echtzeitaufnahme (MediaRecorder) kann jetzt stocken oder Frames verlieren – hol den Tab wieder in den Vordergrund.“ Hintergrund-Tabs drosseln `setTimeout`, dadurch wird die Echtzeitaufnahme lückenhaft. Test Export 8 prüft den Warnhinweis und den sauberen Abbruch.
- Wenn der Tab wieder sichtbar wird, verschwindet der Hinweis. Nach dem Export wird das Ergebnis wie bisher im Dialog und zusätzlich in der Panel-Zeile angezeigt.
- **Scrollen:** Beim ersten Fortschritt scrollt der Dialog den Fortschrittsblock ins Sichtfeld (`scrollIntoView({ block: 'nearest' })`), damit Prozent, Frame und ETA bei langen Dialogen sofort sichtbar sind.

## 7. Browser-Kompatibilität

| Browser | WebCodecs-Profile | Alpha (VP9/VP8) | MediaRecorder | Status |
| --- | --- | --- | --- | --- |
| Chrome 159 (Windows, headless, SwiftShader) | VP9, VP8, AV1, H.264 (je nach Build), 4K geprüft | ja, geprüft | ja | **automatisiert getestet** |
| Chrome 159, Handy-Emulation (390×844, Touch, 2× DPR, `http://127.0.0.1`) | wie oben | ja, geprüft (HD 1280×720, 24 fps, 1 s, VP9 Alpha) | ja | **automatisiert getestet** |
| Handy über `http://<LAN-IP>` (kein sicherer Kontext) | nicht verfügbar | nein | ja (Echtzeit, opak) | erwartet; MediaRecorder-Fallback ist getestet |
| Edge (Chromium, aktuell) | wie Chrome | erwartet ja | ja | erwartet, nicht separat getestet |
| Firefox (aktuell) | teilweise (H.264/VP8/VP9 je nach System) | nicht vorgesehen (WebCodecs-Alpha eingeschränkt) | ja, opak | nicht getestet; Dialog zeigt Fähigkeiten an |
| Safari (aktuell) | H.264/HEVC, teils AV1 | nein | ja (MP4) | nicht getestet |

Die App entscheidet nichts anhand des Browser-Namens. Sie fragt die Codecs ab und zeigt das Ergebnis im Dialog. Fehlt WebCodecs, bleibt der MediaRecorder-Fallback.

## 8. Geprüfte Ergebnisse (Chrome 159, headless)

| Export | Datei | Auflösung | Codec | FPS | Frames | Dauer | Größe | Alpha |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `alpha_hd_720p_vp9.webm` | 1280×720 | VP9 / WebM | 30 | 60 | 2,000 s | 0,97 MB | ja (`alpha_mode=1`; Alpha-Ebene YMIN 0 / YMAX 255 in allen Stichproben) |
| 2 | `opaque_fhd_1080p_h264_bg.mp4` | 1920×1080 | H.264 / MP4 | 30 | 45 | 1,500 s | 0,45 MB | nein, Hintergrundbild formatfüllend |
| 3 | `matte_hd_720p_h264.mp4` | 1280×720 | H.264 / MP4 | 24 | 24 | 1,000 s | 0,19 MB | nein, Ecken ≈ #101014 |
| 4 | `opaque_4k_2160p_vp9.webm` | 3840×2160 | VP9 / WebM | 24 | 24 | 1,000 s | 1,02 MB | nein, opak; 1077 ms, 70 rAF-Ticks während des Exports |
| 5 | `recorder_hd_720p.webm` | 1280×720 | VP9 / WebM (MediaRecorder) | Zeitbasis 60 | 31 | ohne Duration-Header | 0,23 MB | Tag `alpha_mode=1`, Alpha-Ebene vollständig opak (255) – Plan war Matte |
| 6 (Handy-Kontext) | `mobile_hd_720p_vp9_alpha.webm` | 1280×720 | VP9 / WebM | 24 | 24 | 1,000 s | 0,32 MB | **ja** – `alpha_mode=1` |
| 7 (Langexport, Tab versteckt) | `long_hd_720p_vp9_alpha.webm` | 1280×720 | VP9 / WebM | 30 | 120 | 4,000 s | 1,57 MB | **ja** – `alpha_mode=1`; geschätzt waren 2,11 MB |

Zusätzlich geprüft: vollständige Dekodierung ohne Fehler, Fortschrittsphasen (`encode`, `finalize`, `done`), ETA vorhanden, Dateinamen, automatischer Download, Wiederherstellung der Vorschau, Abbruch mitten im 1080p-Export, 4K-Reaktionsfähigkeit der Oberfläche, keine Alpha-Tags bei opaken Exporten. Export 6 wurde in einem emulierten Handy-Kontext (390×844, Touch, 2× Pixeldichte) gestartet: Dialog passte ins Hochformat, Export-Plan und Hinweis „Transparenz aktiv“, Download und ffprobe ok.

## 9. Grenzen und Hinweise

- **4K mit Alpha** (zwei parallele VP9-Encoder) ist implementiert, wurde automatisiert aber nicht gemessen. Erwartungsgemäß ist er deutlich langsamer als der opake 4K-Export.
- **MediaRecorder** erzeugt WebM ohne Duration-Header (Dauer zeigen Player nach dem ersten Durchlauf an) und kann die Bildrate leicht verfehlen. Er ist der bewusste Fallback für Browser ohne WebCodecs.
- **Farben:** ACES-Tonemapping (Standard an) ist ein filmischer Look; für farbverbindliche Ausgaben im Panel unter „Darstellung“ ausschalten. Das Hintergrundbild ist immer unverändert (kein Tonemapping).
- **Kein Ton.** Es werden nur Videospuren geschrieben.
- **Speicher:** Der komplette Film entsteht im Arbeitsspeicher (`BufferTarget`, MP4-Index im Speicher). Bei 4K und langen Videos (z. B. 60 s) können mehrere hundert MB zusammenkommen.
- **Tab sichtbar halten:** Beim MediaRecorder-Fallback werden Hintergrund-Tabs gedrosselt.
- **Geschätzte Dateigröße:** Der Wert vor dem Export ist Bitrate × Dauer und damit nur ein Richtwert (Abweichung im Test ca. ±30 %, je nach Inhalt und Alpha). Die echte Größe steht nach dem Export im Ergebnis.
- **Tab im Hintergrund:** Der Test emuliert den versteckten Tab über `document.hidden` und `visibilitychange`; echte Hintergrund-Drosselung (Timer auf ≥ 1 s) wurde nicht gemessen. Für WebCodecs ist das unkritisch (kein `requestAnimationFrame`-Warten, MessageChannel-Yield), für MediaRecorder gilt die Warnung.
- **Sicherer Kontext (Handy/LAN):** WebCodecs und damit der Alpha-Export funktionieren nur über `localhost`/`127.0.0.1` oder HTTPS. Über `http://<LAN-IP>` nutzt die App MediaRecorder (Echtzeit, opak). Siehe Abschnitt 1 und 7.
- **Handy:** Echtzeitaufnahmen brauchen einen aktiven Bildschirm und den Vordergrund-Tab; 4K ist auf Handys langsam. Geprüft ist nur die Emulation in Chrome, kein echtes Gerät.
- **Testumgebung:** Alle Zeiten stammen aus headless Chrome mit Software-WebGL (SwiftShader) auf dem Testrechner.

## 10. Export aus der Konsole (für Tests)

In der Browser-Konsole (oder in Playwright) stehen der Controller und der Plan bereit:

```js
const c = window.__polaroidApp.controller;
c.getPlan();                       // aktueller Export-Plan inkl. summary, hint, warnings
c.setSetting('export.profile', 'webm-vp9');
c.setSetting('export.alphaMode', 'auto');
c.getPlan().transparent;           // true = echter Alpha-Kanal geplant
await c.startExport();             // startet Export und Download
```

Der Export-Assistent `tests/e2e/run-e2e.mjs` nutzt genau diese Schnittstelle und prüft die Dateien anschließend mit `ffprobe`/`ffmpeg`.

## 11. Neues Profil hinzufügen

1. `src/types.ts`: neue ID zu `ExportProfileId` hinzufügen.
2. `src/export/capabilities.ts`: Eintrag in `PROFILE_DEFINITIONS` (Label, Container, Codec, Endung, MIME, Engine, `supportsAlpha`) und ggf. in `autoProfileOrder()`.
3. `index.html`: Option im `<select data-setting="export.profile">` innerhalb von `#tpl-export-controls` ergänzen.
4. `tests/unit/capabilities.test.ts` um Erwartungen erweitern; `npm test` und `npm run test:e2e` laufen lassen.
5. Bei WebCodecs-Engine zusätzlich `ExportCodec` erweitern und prüfen, ob mediabunny den Codec/Container unterstützt (`src/export/videoExporter.ts`, `buildOutput`).

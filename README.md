# Polaroid Flythrough – v0.2.0

Clientseitige 3D-Polaroid-Flythrough-Web-App: Fotos werden als Polaroids im Raum verteilt, eine Kamera fliegt langsam hindurch, alle Parameter sind live editierbar, und das Ergebnis lässt sich als Video in **HD, Full HD oder 4K** exportieren – optional mit **echtem Alpha-Kanal** (Transparenz).

Alles läuft **lokal im Browser**: kein Backend, keine Uploads, keine externen Assets zur Laufzeit. Es wird nur im Projektordner installiert.

**Am Handy:** `Handy.cmd` startet den Server im WLAN-Modus. Die angezeigte Adresse `http://<IP>:5173/` im Browser des Handys öffnen (gleiches WLAN). Die Oberfläche ist für Touch angepasst (Panel als Schublade, große Schaltflächen, Hochformat). Details: [Variante C](#variante-c--am-handy-gleiches-wlan) und [Handbuch, Kapitel 8](docs/BENUTZERHANDBUCH.md#8-am-handy).

**Lizenz:** MIT (siehe [LICENSE](LICENSE)) · Laufzeit-Bibliotheken: three.js (MIT), mediabunny (MPL-2.0) · Drittenhinweise: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

## Dokumentation

| Dokument | Inhalt |
| --- | --- |
| [docs/BENUTZERHANDBUCH.md](docs/BENUTZERHANDBUCH.md) | Oberfläche, jeder Regler, Export in der Praxis, Rezepte, Problemlösungen |
| [docs/EXPORT.md](docs/EXPORT.md) | Export-Engines, Profile, Alpha-Regeln, Bitrate, Browser-Kompatibilität, Messwerte |
| [docs/ARCHITEKTUR.md](docs/ARCHITEKTUR.md) | Module, Datenfluss, Algorithmen, Speicherverwaltung, Erweiterungspunkte |
| [docs/ENTWICKLUNG.md](docs/ENTWICKLUNG.md) | Bauen, testen, debuggen, Release-Zip, Konventionen |
| [docs/LIZENZEN.md](docs/LIZENZEN.md) | Lizenzen, Pflichten und wo sie erfüllt werden |
| [docs/REVIEW.md](docs/REVIEW.md) | Unabhängige Prüfung, behobene Befunde, offene Entwurfsschulden |
| [docs/TESTBERICHT.md](docs/TESTBERICHT.md) | Alle Testläufe, Messwerte, Artefakte, Grenzen |
| [docs/README.md](docs/README.md) | Übersicht der Dokumentation |

---

## 1. Schnellstart

Voraussetzungen: **Node.js ≥ 20** (getestet mit 26.12.1) und ein moderner Browser (getestet mit **Chrome 159**; Edge funktioniert genauso). Der Export nutzt WebCodecs; der Export-Dialog prüft die Codecs des aktuellen Browsers und zeigt das Ergebnis an.

### Variante A – Release-Zip (One-Click)

1. `release/Polaroid-Flythrough-0.2.zip` entpacken.
2. **`Polaroid-Flythrough.cmd` doppelklicken.**
   - Der fertige Build liegt bereits in `dist/` → es wird nur der mitgelieferte Mini-Webserver gestartet und der Browser geöffnet.
   - `npm install` ist dafür **nicht** nötig.
3. Der Browser öffnet `http://127.0.0.1:5173/` (ist der Port belegt, nimmt der Server automatisch den nächsten freien).

### Variante B – Im Projektordner

| Datei / Befehl | Wirkung |
| --- | --- |
| `Polaroid-Flythrough.cmd` | One-Click: installiert/baut nur, wenn `dist/` fehlt, startet dann den Server und öffnet den Browser |
| `Handy.cmd` | One-Click fürs Handy: wie oben, aber mit `--lan` (Server im WLAN erreichbar) |
| `Install.cmd` | Installiert Abhängigkeiten (in `./node_modules`) und baut `dist/` neu; Optionen: `--force`, `--rebuild`; Log in `logs/install.log` |
| `Start.cmd` | Startet nur den Server (baut vorher, falls `dist/` fehlt) |
| `npm install` → `npm run build` → `npm run serve` | Manueller Weg |
| `npm run serve -- --port=5180 --no-open` | Server-Optionen: `--port`, `--no-open`, `--dir`, `--lan`, `--host=<addr>` |
| `npm run serve:lan` | Server im LAN-Modus (wie `Handy.cmd`, ohne Browser zu öffnen) |
| `npm run dev` | Vite-Entwicklungsserver mit Hot Reload (nur für Entwicklung) |

Der Mini-Webserver (`server/serve.mjs`, keine Abhängigkeiten) bindet standardmäßig nur an `127.0.0.1`, liefert `dist/` mit korrekten MIME-Typen aus, blockiert Pfad-Ausbrüche und fällt bei unbekannten Routen ohne Dateiendung auf `index.html` zurück. Mit `--lan` (oder `--host=0.0.0.0`) hört er auf allen Schnittstellen und zeigt die WLAN-Adressen an; Dateien kommen weiterhin nur aus `dist/` (nur GET/HEAD).

### Variante C – Am Handy (gleiches WLAN)

1. **`Handy.cmd` doppelklicken** (baut bei Bedarf, startet den Server mit `--lan`).
2. Im Fenster steht z. B. `Handy:  http://192.168.1.23:5173/   (im gleichen WLAN öffnen)`.
3. Diese Adresse im Browser des Handys öffnen – Handy und Rechner müssen im **gleichen WLAN** sein.
4. Windows fragt beim ersten Start evtl. nach einer **Firewall-Freigabe für Node.js** → „Zulassen“ (private Netzwerke). Ohne Freigabe bleibt die Seite am Handy unerreichbar.
5. Am Handy: ☰ öffnet die Einstellungen als Schublade (Tippen außerhalb schließt sie). „Zum Startbildschirm hinzufügen“ (Chrome: ⋮, Safari: Teilen) legt ein Icon an; die App startet dann im Vollbild, braucht aber weiterhin den laufenden Server.

**Wichtig – Export am Handy:** Über `http://<LAN-IP>` ist die Seite kein „sicherer Kontext“; Browser bieten dort kein WebCodecs an. Der Export nutzt dann automatisch den **MediaRecorder-Fallback** (Echtzeit, **opak** mit Ersatzfarbe). Echter Alpha-Export (WebM VP9) bleibt auf dem Rechner selbst (`http://127.0.0.1:5173/`) und über HTTPS verfügbar. Der Export-Dialog zeigt das in der Codec-Prüfung an.

---

## 2. Bedienung

- **Fotos:** per Drag & Drop aufs Fenster oder über „Fotos hinzufügen“ (JPEG, PNG, WebP, AVIF; bis 400 Fotos).
- **Reihenfolge:** Foto-Zeile ziehen, ↑/↓-Buttons, „Mischen“, „Umkehren“; ✕ entfernt ein Foto.
- **Hintergrund:** „Bild wählen“ setzt ein Cover-Backdrop (Vollbild, keine Verzerrung, Parallax-Regler). Ohne Hintergrundbild ist die Szene **wirklich transparent** – in der Vorschau als Schachbrett sichtbar.
- **Polaroid-Rahmen:** eigener Schalter „Rahmen an“. Aus = randlose Karte mit Original-Seitenverhältnis; ausgeschaltete Regler werden ausgegraut.
- **Transport:** Play/Pause, Timeline-Slider (Scrubbing), Loop-Schalter.
- **Tastatur:** `Leertaste` = Play/Pause (nur wenn kein Button oder Feld fokussiert ist) · `←`/`→` = 0,25 s zurück/vor · `L` = Loop · `F` = Rahmen an/aus.
- **Panel:** über ☰ oben rechts ein-/ausklappen; die Bühne wird dabei größer und der Renderer passt sich an. Auf schmalen Bildschirmen (≤ 920 px, Handy) ist das Panel eine Schublade, die von rechts hereinfährt und beim Start eingeklappt ist.
- **Am Handy (Touch):** Schaltflächen und Regler sind größer, Eingabefelder nutzen 16 px Schrift (kein iOS-Zoom), Dialoge sind bildschirmfüllend. Fotos kommen über „Fotos auswählen“ aus Galerie oder Kamera. Ziehen zum Sortieren geht nur mit Maus – am Handy die ↑/↓-Knöpfe in der Fotoliste nutzen. Tastaturkürzel entfallen.
- **Lizenz & Danksagung:** Link im Panel-Footer und im Startbildschirm öffnet einen Dialog mit App-Lizenz, Bibliotheken und Links zu den Lizenztexten (`./licenses/`).

Alle Regler mit Bereich, Standardwert und Wirkung: [docs/BENUTZERHANDBUCH.md](docs/BENUTZERHANDBUCH.md).

### Parameter im Panel

| Gruppe | Parameter |
| --- | --- |
| Polaroid-Rahmen | Rahmen an/aus, Randstärke (0,3–2,5), Papierfarbe, Beschriftung (Aus / Nummer `#01` / Dateiname), Glanz (0–1, senkt zusätzlich die Material-Rauheit) |
| Raumverteilung | Seed + „Neu würfeln“, Modus (Endloser Tunnel / Endlicher Shot), Streuung X/Y, Tiefenabstand, Neigung/Tilt, Skalierung min/max |
| Kamera | Dauer (4–60 s), Geschwindigkeit (0,25–3×), Blickwinkel/FOV, sanftes Schwingen, Rollen, Blick voraus (Look-Ahead), Fade an/aus + Fade-Stärke |
| Darstellung | ACES-Tonemapping an/aus, Belichtung |
| Export | Auflösung, FPS, Codec/Container, Alpha-Modus, Ersatz-Hintergrund |

---

## 3. Video-Export

Der Export-Dialog zeigt jederzeit den **Export-Plan** (Auflösung, FPS, Frames, Dauer, Profil, Alpha/Opak, Bitrate und **geschätzte Dateigröße**), einen **Hinweis** („Transparenz aktiv“, Info, Warnung oder Fehler), **Warnungen** und die **Codec-Prüfung** des aktuellen Browsers. Während des Exports gibt es Fortschrittsbalken, Frame-Zähler, ETA und einen Abbrechen-Button; nach Abschluss startet der Download automatisch.

**Bei langen Exporten:** Die geschätzte Dateigröße (Bitrate × Dauer) steht vor dem Start im Plan und in der Panel-Zeile. Während der Export läuft, zeigt die Panel-Zeile denselben Fortschritt wie der Dialog (Prozent, Frame, ETA); die Export-Einstellungen sind dann gesperrt. Ist der Browser-Tab im Hintergrund, erscheint im Dialog ein Hinweis: Der WebCodecs-Export läuft weiter, die Echtzeitaufnahme per MediaRecorder kann dagegen stocken (Warnung). Nach dem Ende zeigt die Panel-Zeile „Zuletzt exportiert: Dateiname · Größe · Zeit“, bis sich der Plan ändert.

| Auflösung | Pixel | FPS |
| --- | --- | --- |
| HD | 1280×720 | 24 / 30 / 60 |
| Full HD | 1920×1080 | 24 / 30 / 60 |
| 4K | 3840×2160 | 24 / 30 / 60 |

| Profil | Container | Codec | Alpha | Engine |
| --- | --- | --- | --- | --- |
| WebM · VP9 | `.webm` | VP9 | **ja** | WebCodecs + Muxer (mediabunny) |
| WebM · VP8 | `.webm` | VP8 | **ja** | WebCodecs + Muxer |
| WebM · AV1 | `.webm` | AV1 | nein | WebCodecs + Muxer |
| MP4 · H.264 / AVC | `.mp4` | H.264 | nein | WebCodecs + Muxer |
| MP4 · AV1 | `.mp4` | AV1 | nein | WebCodecs + Muxer |
| MediaRecorder | `.webm`/`.mp4` | was der Browser kann | nein (immer Matte) | MediaRecorder (Echtzeit-Fallback) |

**Automatische Profilwahl (`Automatisch`):**
- Kein Hintergrundbild + Alpha-Modus „Automatisch“ → erstes unterstütztes Profil mit Alpha (normalerweise WebM VP9).
- Sonst → erstes unterstütztes Profil ohne Alpha (normalerweise MP4 H.264).

**Alpha-Verhalten (nie stillschweigend Schwarz):**
- Kein Hintergrundbild + Alpha-Modus „Automatisch“ + Profil kann Alpha → Film mit echtem Alpha-Kanal (Dateiname endet auf `_alpha.webm`).
- Kein Hintergrundbild + Profil kann kein Alpha (z. B. MP4 H.264, AV1, MediaRecorder) oder Alpha-Modus „Opak“ → deutlicher Hinweis und Film auf dem wählbaren **Ersatz-Hintergrund** (Standard `#101014`).
- Mit Hintergrundbild → opak (das Backdrop ist Teil der Szene).

**WebCodecs-Pfad (primär):** deterministisches Frame-Stepping `t = frameIndex / fps`, kein Dropped-Frame-Risiko. Der Renderer wird für den Export temporär auf die Zielauflösung mit `devicePixelRatio = 1` gestellt, jeder Frame wird gerendert, als `VideoFrame` erfasst und an den Encoder gegeben (`keyFrame` alle 2 s). Zwischen den Frames gibt der Exporter den Main-Thread frei (MessageChannel-Yield, regelmäßig zusätzlich ein Paint-Takt), damit die Oberfläche bei 4K bedienbar bleibt. Danach werden Vorschaugröße, Pixelverhältnis und Transparenz-Zustand wiederhergestellt.

**Warum ein Muxer nötig ist:** Chrome lehnt `alpha: 'keep'` im WebCodecs-`VideoEncoder` grundsätzlich ab. Die Bibliothek **mediabunny** kodiert bei VP8/VP9 in WebM den Alpha-Kanal deshalb als zweiten VP9/VP8-Stream und schreibt ihn als WebM-`BlockAdditional`-Daten mit `AlphaMode = 1` in den Container. (Verifiziert per ffmpeg: `TAG:alpha_mode=1`, Alpha-Ebene mit transparenten und opaken Pixeln.)

**MediaRecorder-Fallback:** `canvas.captureStream(fps)` + `MediaRecorder` in Echtzeit (Dauer ≈ Videolänge). Bei 4K können Frames verworfen werden; das Tab muss sichtbar bleiben. Die App plant MediaRecorder **immer opak** (Ersatzfarbe), weil Alpha dort vom Browser abhängt (Chromium behält Canvas-Alpha, andere nicht) und nicht garantierbar ist. Der Export-Dialog sagt das klar.

**Bitrate (Richtwert):** `clamp(Breite × Höhe × FPS × 0,16, 4 Mbit/s, 80 Mbit/s)`, H.264 ×1,25, AV1 ×0,70. Beispiele: 720p30 ≈ 4,4 Mbit/s, 1080p30 ≈ 10 Mbit/s, 4K30 ≈ 40 Mbit/s.

Mehr Details, Entscheidungstabelle und Messwerte: [docs/EXPORT.md](docs/EXPORT.md).

---

## 4. Projektstruktur

```
WebPhotoFlythrough/
├─ index.html                  Markup, Export-Templates, Lizenzdialog, Meta-Angaben
├─ package.json / package-lock.json
├─ tsconfig.json / vite.config.ts
├─ LICENSE                     MIT-Lizenz der App
├─ THIRD_PARTY_NOTICES.md      Drittenhinweise
├─ licenses/                   Lizenztexte three.js (MIT), mediabunny (MPL-2.0)
├─ public/licenses/            Kopien + App-Lizenz + Notices → werden nach dist/licenses/ kopiert
├─ public/manifest.webmanifest PWA-Manifest (Name, Icons, standalone, Theme-Farben)
├─ public/icons/               icon-192.png, icon-512.png, apple-touch-icon.png
├─ Polaroid-Flythrough.cmd     One-Click-Start (Installation nur falls nötig)
├─ Handy.cmd                   One-Click fürs Handy: Server im LAN-Modus (--lan)
├─ Install.cmd / Start.cmd
├─ server/serve.mjs            Mini-Webserver (Node, ohne Abhängigkeiten; Standard 127.0.0.1, mit --lan im WLAN)
├─ scripts/
│  ├─ setup.mjs                Installer: Node-Check, npm ci, Build, Log in logs/install.log
│  ├─ make-icons.ps1           erzeugt die App-Icons in public/icons/ (PowerShell, einmalig)
│  └─ build-release.mjs        erzeugt release/Polaroid-Flythrough-0.2.zip
├─ src/
│  ├─ main.ts                  Bootstrap, einheitlicher rAF-Loop
│  ├─ app.ts                   AppController: Zustand, Upload, Frame-Pipeline, Playback, Export
│  ├─ types.ts                 Einstellungen, Grenzen, Standardwerte
│  ├─ version.ts / styles.css
│  ├─ licensing.ts             Lizenzdaten für den In-App-Dialog
│  ├─ polaroid/
│  │  ├─ frameGenerator.ts     Canvas-2D-Polaroidrahmen (Seitenverhältnis, Caption, Papier, Glanz)
│  │  └─ atlas.ts              Shelf-Packer für Textur-Atlasseiten + UV-Rechtecke
│  ├─ scene/
│  │  ├─ layoutEngine.ts       seedbare 3D-Verteilung (Tunnel/Shot) + Überlappungsdämpfung
│  │  ├─ cameraRig.ts          analytische Flugbahn (Ellipsen-Sway, konstante Geschwindigkeit), Look-Ahead, Roll, Fade-Reichweite
│  │  └─ sceneManager.ts       Three.js-Szene, Lichter, Karten, Loop-Kopien, Backdrop, renderAt(t)
│  ├─ export/
│  │  ├─ capabilities.ts       Profile, Codec-Prüfung, Export-Plan inkl. aller Texte
│  │  └─ videoExporter.ts      WebCodecs+mediabunny, MediaRecorder-Fallback, Fortschritt/Abbruch
│  ├─ ui/
│  │  ├─ ui.ts                 Bindings, Fotoliste, Dialog, Fortschritt, Tastatur, Schubladen-Panel (mobil)
│  │  └─ licenseDialog.ts      Dialog „Lizenz & Danksagung“
│  └─ util/math.ts · util/async.ts
├─ tests/
│  ├─ unit/                    53 Vitest-Tests (7 Dateien)
│  ├─ fixtures/                Testbilder (Erzeugerskript make-fixtures.mjs)
│  └─ e2e/run-e2e.mjs          37 Browser-Tests inkl. ffprobe/ffmpeg-Prüfung der Exporte, LAN- und Handy-Tests (390×844, Touch), Langexport/Tab-Hinweis, Geschwindigkeit, Hintergrund/Parallax
├─ docs/                       Handbuch, Architektur, Export, Entwicklung, Lizenzen, Review, Testbericht
├─ dist/                       gebauter Build (im Release-Zip enthalten, inkl. dist/licenses/)
└─ release/Polaroid-Flythrough-0.2.zip
```

### Kernpunkte der Umsetzung

- **Renderer:** `WebGLRenderer({ alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: true })`, `scene.background = null`, ACES-Tonemapping optional (Panel „Darstellung“). Die Szene ist ohne Hintergrundbild echt transparent.
- **Polaroid-Rahmen:** Canvas 2D mit gleich breiten Seiten-/Top-Rändern und dreimal so breitem unterem Rand (Captions); das Foto passt sich mit **unverändertem Seitenverhältnis** ein. Papierfarbe, deterministische Papierstruktur, Rand-Abschattung, weicher Innenschatten, Glanz-Verlauf, gerundete Ecken (per `alphaTest` freigestellt), optional `#01` oder Dateiname.
- **Textur-Atlas & Speicher:** Karten werden in Atlasseiten (≤ 4096 px, 2 px Padding) gepackt; 217 Fotos brauchen 4 Texturen. Die Fotokantenlänge sinkt mit der Fotozahl (1024 px bei ≤ ~48 Fotos, 476 px bei 217, min. 384 px). Beim Neuaufbau werden Texturen, Materialien und Geometrien freigegeben; ein Cache verhindert unnötige Neuerzeugung.
- **Verteilung:** Pro Foto ein eigener Seed-Stream (`hashSeed(seed, index)`) → gleicher Seed = gleiches Layout. Karten liegen auf einer Ellipse um die Kameraachse, mit Jitter, Tilt und Skalierung; eine iterative Dämpfung verhindert Überlappungen und hält einen Freiraum um die Kamera frei.
- **Modi:** *Endloser Tunnel* (Periode = Tiefenabstand × Anzahl; das Layout wiederholt sich nahtlos, jede Karte existiert zusätzlich bei `z − Periode`) und *Endlicher Shot* (Kamera startet vor der ersten und endet nach der letzten Karte).
- **Kamera:** analytische Bahn in geschlossener Form (kein Spline, keine Bogenlängen-Tabelle), dadurch exakt konstante Vorwärtsgeschwindigkeit. Sanftes Schwingen = eine ruhige Ellipse pro Durchlauf (im Tunnel nahtlos); die Blickrichtung folgt nur zu 25 % der Querbewegung, damit die Kamera gleitet statt zu schwenken (Standard: ±2,8° Gieren, max. 1,2°/s). Look-Ahead, Rollen, FOV. Tempo = Strecke / Dauer.
- **Fade:** Karten blenden per Material-Deckkraft zu **echter Transparenz** aus (kein Nebel-Farbschleier, dadurch auch im Alpha-Export sauber).
- **Backdrop:** Kind der Kamera in 80 Einheiten Entfernung, dadurch immer formatfüllend; Cover-Fit ohne Verzerrung; Parallax verschiebt die Ebene leicht entgegen der Kamerabewegung.
- **Erweiterte Eigenschaften:** Fotos per `createImageBitmap` (mit EXIF-Orientierung); nicht lesbare Dateien werden mit Toast übersprungen. Frame-Neuerzeugung läuft asynchron in Blöcken mit Yields und wird bei neuen Änderungen abgebrochen (letzter Stand gewinnt).

Ausführlich: [docs/ARCHITEKTUR.md](docs/ARCHITEKTUR.md).

---

## 5. Tests

```bash
npm test              # 53 Unit-Tests (Vitest, 7 Dateien)
npm run test:e2e      # 37 Browser-Tests (Playwright-core + lokales Chrome + ffprobe/ffmpeg)
npm run build         # Typecheck (tsc --noEmit) + Vite-Build
npm run release       # baut release/Polaroid-Flythrough-0.2.zip
```

- Die Browser-Tests starten den mitgelieferten Mini-Webserver selbst auf Port 5199, nutzen ein bereits installiertes Chrome/Edge (Pfad über `CHROME_PATH` überschreibbar, kein Browser-Download) und legen Screenshots, exportierte Videos und `report.json` unter `tests/e2e/artifacts/` ab.
- Geprüft werden u. a.: Alpha-Renderer, Upload aller vier Formate inkl. ungültiger Datei, Rahmen-Geometrie und Seitenverhältnisse, Rahmen aus/an, Live-Parameter, Reihenfolge/Entfernen, Seed-Determinismus, Modi, Transport/Scrubben/Loop/Tastatur, Leertaste auf fokussierten Buttons, Drag & Drop, Hintergrundbild, Codec-Prüfung und Alpha-Hinweise, sieben echte Exporte (WebM VP9 mit Alpha, MP4 H.264 1080p mit Hintergrund, MP4 H.264 mit Matte, 4K VP9, MediaRecorder, Alpha-Export im Handy-Kontext, 4-Sekunden-Alpha-Export bei verstecktem Tab) mit ffprobe/ffmpeg-Verifikation, geschätzte Dateigröße im Plan, Live-Anzeige der Panel-Zeile und Sperre der Export-Einstellungen während des Exports, Tab-Hinweis bei verstecktem Tab (WebCodecs läuft weiter, MediaRecorder mit Warnung), Geschwindigkeits-Faktor (Videolänge = Dauer ÷ Tempo, Zeitachse, Export-Plan, nahtloser Loop), aufrechtes Hintergrundbild (Pixelprüfung oben/unten) und wirksamer Parallax (Verschiebung entgegen der Kamerabewegung), Abbruch, Panel-Einklappen, UI-Reaktionsfähigkeit während 4K, 217 Fotos, 1 Foto, Lizenzdialog inkl. aller Lizenztexte, Meta-Angaben und Footer, LAN-Modus des Servers (Adressen, Manifest, Icons, kein Zugriff außerhalb `dist/`), Bedienung in einem Handy-Kontext (390×844, Touch, 2× Pixeldichte: Schublade mit Backdrop, kein Überlauf, Touch-Größen, Manifest/Icons, Fotos, Sortieren per ↑/↓, Rahmen-Schalter, Alpha-Export im Hochformat) sowie „keine externen Requests“.
- Alle Ergebnisse, Messwerte und Artefakte: **[docs/TESTBERICHT.md](docs/TESTBERICHT.md)**.

---

## 6. Version & Release

- Version: **0.2.0** (Anzeige „v0.2.0“, Release-Datei `release/Polaroid-Flythrough-0.2.zip`).
- **Nach jeder Änderung:** Version erhöhen (z. B. 0.2.0 → 0.3.0), bauen, testen und ein neues Zip mit der neuen Version in `release/` speichern (`npm run release` erzeugt `release/Polaroid-Flythrough-<major>.<minor>.zip`). Ältere Zips bleiben liegen. Das Projekt ist lokal mit Git versioniert (siehe [docs/ENTWICKLUNG.md](docs/ENTWICKLUNG.md), Abschnitt 8).
- Das Zip enthält Quellcode, vorgebauten `dist/` (inkl. `dist/licenses/`), Mini-Webserver, Installer-/Start-Skripte, Dokumentation, Lizenzen (`LICENSE`, `THIRD_PARTY_NOTICES.md`, `licenses/`, `public/licenses/`) und Tests – **ohne** `node_modules`, `release/`, `logs/` und Test-Artefakte.
- Neu bauen: `npm run release`. Ablauf und Prüfung: [docs/ENTWICKLUNG.md](docs/ENTWICKLUNG.md), Abschnitt 8.

---

## 7. Bekannte Grenzen & Hinweise

- **Alpha nur mit VP8/VP9 in WebM** (Dual-Encoder von mediabunny). MP4/H.264, AV1 und MediaRecorder liefern opak; die App sagt das im Dialog und nutzt dann den Ersatz-Hintergrund.
- **4K mit Alpha** ist möglich (zwei parallele VP9-Encoder), aber deutlich langsamer als der geprüfte opake 4K-Export. Der 4K-Test im Bericht nutzt daher VP9 opak.
- **MediaRecorder-Fallback** nimmt in Echtzeit auf: Die WebM-Datei von Chrome enthält keinen Duration-Header (Dauer erscheint in Playern nach dem ersten Durchlauf), und die Framerate kann leicht abweichen.
- **AVIF** hängt vom Bild-Decoder des Browsers ab (Chrome/Edge: ja).
- **Kein Ton** – die App exportiert stumme Videos.
- **Farbverbindlichkeit:** ACES-Tonemapping ist standardmäßig an (filmischer Look). Für farbverbindlichen Export im Panel unter „Darstellung“ ausschalten; das Backdrop ist immer unverändert (kein Tonemapping).
- **Obergrenze 400 Fotos** (Speicherschutz); der Upload meldet übersprungene Dateien.
- **Getestet nur mit Chrome 159** (headless, Software-WebGL). Firefox, Safari und echte GPU-Beschleunigung sind nicht geprüft.
- **Handy:** Geprüft ist ein emulierter Handy-Kontext in Chrome (390×844, Touch, 2× Pixeldichte), kein echtes Gerät. iOS-Safari und Android-Chrome auf echter Hardware sind nicht geprüft.
- **Handy über LAN (http):** Kein sicherer Kontext → kein WebCodecs; Export nur per MediaRecorder (Echtzeit, opak). Echter Alpha-Export nur auf `127.0.0.1`/`localhost` oder über HTTPS. Große Auflösungen (4K) sind am Handy langsam; HD/Full HD sind die sichere Wahl. Der Bildschirm muss während der Echtzeitaufnahme an bleiben.
- **Handy-Zugriff:** Nur im gleichen WLAN; Gäste-WLAN/AP-Isolation oder eine fehlende Firewall-Freigabe für Node.js verhindern den Zugriff. Der Rechner muss während der Nutzung laufen (kein Offline-Betrieb; kein Service Worker).

## 8. Lizenzen

- Die App steht unter der **MIT-Lizenz**: [LICENSE](LICENSE).
- Mitgeliefert und im Bundle enthalten: **three.js 0.188.0** (MIT) und **mediabunny 1.66.8** (MPL-2.0, unverändert; Quelltext: https://github.com/Vanilagy/mediabunny).
- Vollständige Texte: `licenses/three-LICENSE.txt`, `licenses/mediabunny-LICENSE.txt`; im Build: `dist/licenses/`; Übersicht: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- In der App: Zeile „© 2026 Polaroid Flythrough · MIT-Lizenz · Dritte: three.js (MIT), mediabunny (MPL-2.0)“ im Panel-Footer und im Startbildschirm, Dialog „Lizenz & Danksagung“, `<meta name="license" content="MIT">` und SPDX-Kopfzeilen in den Quelldateien.
- Details und Pflichten: [docs/LIZENZEN.md](docs/LIZENZEN.md).

## 9. Datenschutz

- Keine Netzwerkaufrufe zur Laufzeit (im Browser-Test geprüft); Fotos und Videos verlassen den Rechner nicht.
- Der Mini-Webserver hört standardmäßig nur auf `127.0.0.1`. Im LAN-Modus (`Handy.cmd`, `--lan`) ist die App für Geräte im gleichen WLAN lesbar (nur GET/HEAD, nur Dateien aus `dist/`), solange das Fenster offen ist.
- Abhängigkeiten: `three` (MIT), `mediabunny` (MPL-2.0); Entwicklung: `vite` (MIT), `vitest` (MIT), `playwright-core` (Apache-2.0), `typescript` (Apache-2.0), `@types/three` (MIT).

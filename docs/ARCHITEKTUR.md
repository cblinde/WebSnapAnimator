# Architektur & technische Referenz

Diese Seite beschreibt, wie Polaroid Flythrough v0.2.0 aufgebaut ist: Module, Datenfluss, Zuständigkeiten, Algorithmen, Speicherverwaltung und die Stellen, an denen man erweitern würde.

## 1. Überblick

Die App ist eine reine Browser-Anwendung ohne Backend. Der gesamte Ablauf – Dateien lesen, Polaroid-Rahmen zeichnen, 3D-Szene aufbauen, Kamerafahrt berechnen, Vorschau rendern, Video erzeugen und herunterladen – passiert im Browser-Tab.

```
 Fotos (File[]) ─► decodeImage (ImageBitmap)
 Hintergrundbild ─► ImageBitmap
                       │
         AppController (src/app.ts)  ◄──────── UI (src/ui/ui.ts)  ◄─► index.html
          │  settings, photos, time, playing, loop, exporting      ▲
          │                                                       │ sync(scopes) / toast / progress
          ├─► computeLayout()  ──► LayoutResult (Kartenpositionen)
          ├─► generateFrame()  ──► GeneratedFrame[] (Canvas je Foto) ─► packFrames() ─► Atlas-Seiten
          │        (Cache + Token)                                         │
          └─► SceneManager (src/scene/sceneManager.ts)  ◄──────────────────┘
                   │  Three.js-Szene: Karten-Meshes, Loop-Kopien, Backdrop, Lichter, CameraRig
                   ▼
              WebGL-Canvas  ──► Vorschau (jeder rAF-Tick)
                   │
                   └─► exportVideo() (src/export/videoExporter.ts)
                          ├─ WebCodecs + mediabunny  (Frames deterministisch, t = i / fps)
                          └─ MediaRecorder           (Echtzeit-Fallback, opak)
                                   │
                                   ▼
                              Blob ─► downloadBlob()
```

Grundregeln:

- **Kein Netzwerk zur Laufzeit.** Keine CDN-Verweise, keine Web-Fonts, keine Analyse. Das Favicon ist ein Inline-SVG-Data-URL.
- **Ein Controller, eine Szene, eine Ansicht.** `AppController` hält den Zustand und entscheidet; `SceneManager` besitzt GPU-Objekte und rendert; `AppUi` liest Zustand und zeigt ihn an. Die Ansicht ändert den Zustand nur über Methoden des Controllers.
- **Deterministisches Rendern.** Sowohl Vorschau als auch Export rufen `scene.renderAt(time, matteColor)` mit einer Zeit in Sekunden auf. Es gibt keinen zeitabhängigen Zustand im Szenenaufbau, deshalb ist ein Export exakt reproduzierbar.
- **Ein Renderpfad.** Vorschau und Export teilen sich Renderer, Materialien, Licht und Kamera. Der Export vergrößert nur den Renderpuffer und setzt `devicePixelRatio = 1`.

## 2. Modulübersicht

| Modul | Zeilen (ca.) | Aufgabe |
| --- | --- | --- |
| `src/main.ts` | 40 | Einstieg: Controller und UI erzeugen, `ResizeObserver` auf die Bühne, ein einziger `requestAnimationFrame`-Loop ruft `controller.tick(dt)`. Stellt `window.__polaroidApp = { controller, ui }` für Tests/Diagnose bereit. |
| `src/app.ts` | 570 | `AppController`: Einstellungen, Fotoliste (hinzufügen, entfernen, verschieben, mischen, umkehren, leeren), Hintergrundbild, Layout- und Rahmen-Pipeline (Cache, Token, Yields), Wiedergabe, Fähigkeitsprüfung, Export-Lebenszyklus. Definiert `AppView` und `ChangeScope`. |
| `src/types.ts` | 150 | Datentypen und Standardwerte aller Einstellungsgruppen (`frame`, `layout`, `camera` inkl. `speed`, `backdrop`, `render`, `export`), `RESOLUTIONS`, `MAX_PHOTOS = 400`, `flightDuration()` (Dauer ÷ Geschwindigkeit), `travelSpeed()`. |
| `src/ui/ui.ts` | 720 | `AppUi implements AppView`: Bindings der Formularelemente über `data-setting`, Fotoliste mit Drag-Sortierung, Transport, Export-Dialog, Codec-Liste, Fortschritt, Toasts, Tastatur; responsives Panel (`setPanelCollapsed`, `setupResponsivePanel`: Schublade mit Backdrop unter 920 px). |
| `src/ui/licenseDialog.ts` | 140 | Baut und öffnet den Dialog „Lizenz & Danksagung“ aus `src/licensing.ts`. |
| `src/licensing.ts` | 140 | Lizenzdaten: App-Lizenz und Liste aller Software-Einträge (Laufzeit und Entwicklung). |
| `src/polaroid/frameGenerator.ts` | 250 | Zeichnet Polaroid-Rahmen bzw. randlose Karten auf ein Canvas, erzeugt Miniaturbilder, berechnet Texturkantelänge und Cache-Schlüssel. |
| `src/polaroid/atlas.ts` | 135 | Shelf-Packer: verteilt erzeugte Karten auf möglichst wenige Texturseiten (≤ 4096 px) und liefert UV-Rechtecke. |
| `src/scene/layoutEngine.ts` | 160 | Seedbare 3D-Verteilung (Tunnel oder Shot) mit deterministischer PRNG, Überlappungsdämpfung und Kamera-Freiraum. |
| `src/scene/cameraRig.ts` | 127 | Flugbahn in geschlossener Form (analytische Ellipsen-Schwingung statt Spline), Tempo-Faktor (`flightDuration`), Rollen, Blick voraus, Fade-Reichweite, Fortschrittsparameter `u(time)`. |
| `src/scene/sceneManager.ts` | 390 | Three.js-Szene: Renderer, Lichter, Karten-Meshes inkl. Loop-Kopien, Backdrop (aufrecht, Parallax), Distanz-Fade, `renderAt()`, Freigabe (Dispose), Diagnosezähler. |
| `src/export/capabilities.ts` | 390 | Profile, Codec-Prüfung (`canEncodeVideo`), Export-Plan mit Alpha-/Matte-Entscheidung, allen Texten (Zusammenfassung, Hinweis, Warnungen), Bitrate und Dateinamen. |
| `src/export/videoExporter.ts` | 300 | Führt den Export aus: WebCodecs + mediabunny mit Frame-Stepping, MediaRecorder-Fallback, Fortschritt, Abbruch, Download. |
| `src/util/math.ts` | 40 | `mulberry32`, `hashSeed`, `clamp`, `lerp`, `smoothstep`, `mod`. |
| `src/util/async.ts` | 55 | `yieldToMain` (MessageChannel), `yieldForPaint` (rAF mit Timeout), `formatBytes`, `formatSeconds`. |
| `src/version.ts` | 2 | `APP_VERSION = '0.2.0'`, `APP_NAME`. |
| `src/styles.css` | 1360 | Gesamtes Layout (dunkles Panel, Bühne, Dialoge, Lizenzdialog, responsives Verhalten; Block „Mobile & Touch“: Schublade, Backdrop, Touch-Größen, volle Dialoge unter 620 px, Safe-Area-Abstände). |
| `index.html` | 330 | Statisches Markup, zwei `<template>`-Kopien der Export-Steuerelemente (Panel und Dialog), Lizenzdialog, Datei-Inputs, Backdrop-Button, Viewport-/PWA-Meta, Manifest- und Icon-Links, Handy-Hinweis im leeren Zustand. |
| `public/manifest.webmanifest`, `public/icons/` | 4 | PWA-Manifest (Name, Icons, `standalone`, Theme-/Hintergrundfarbe) und drei PNG-Icons (192, 512, Apple-Touch); werden nach `dist/` kopiert. Erzeugt mit `scripts/make-icons.ps1`. |
| `server/serve.mjs` | 196 | Mini-Webserver ohne Abhängigkeiten: Standard `127.0.0.1`, mit `--lan`/`--host=` im Netzwerk, MIME-Tabelle (inkl. `.webmanifest`), SPA-Fallback, Schutz gegen Pfad-Ausbruch, Auto-Port, optional Browser öffnen, LAN-Adressliste. |
| `scripts/setup.mjs` | 130 | Installer: Node-Prüfung, `npm ci`/`npm install`, Build bei Bedarf, Log in `logs/install.log`. |
| `scripts/build-release.mjs` | 120 | Baut die Release-Zip über einen Staging-Ordner im Temp-Verzeichnis. |

## 3. Zustand und Reaktivität

### Einstellungen

`AppController.settings` ist ein Baum aus sechs Gruppen (Standardwerte in `src/types.ts`). Die Oberfläche bindet Steuerelemente deklarativ über `data-setting="gruppe.schlüssel"` (z. B. `layout.seed`, `export.fps`). `AppUi.bindSettings()` liest den Wert (Checkbox → boolescher Wert, `data-kind="number"` oder `type="range"`/`number` → Zahl, sonst Zeichenkette) und ruft `controller.setSetting(pfad, wert)`.

`setSetting` prüft, ob Gruppe und Schlüssel existieren, normalisiert den Seed (ganzzahlig, 0…999 999) und verteilt die Arbeit nach Gruppe:

| Gruppe | Wirkung in `setSetting` |
| --- | --- |
| `frame` | Rahmen-Neuaufbau einplanen (`frames`), Ansicht aktualisieren |
| `layout` | Layout-Neuberechnung einplanen (`layout`) |
| `camera` | Zeit kappen (Tunnel: modulo, Shot: auf Dauer), Kamera-Rig neu bauen |
| `backdrop` | nur Parallax-Wert setzen |
| `render` | Tone Mapping / Belichtung anwenden |
| `export` | Codec-Prüfung aktualisieren (Ergebnis ist gecacht) |

### Sicht aktualisieren (`ChangeScope`)

`AppUi.sync(scopes)` bekommt eine Liste von Bereichen und aktualisiert nur die betroffenen Teile:

| Bereich | Aktualisiert |
| --- | --- |
| `photos` | Fotoliste, Zähler, Leerzustand, Szenen-Info, Transport-Sichtbarkeit |
| `settings` | Alle Formularwerte und `output`-Anzeigen, Rahmen-Felder aktiv/inaktiv, Exportplan |
| `layout` | Layout-Zeile, Szenen-Info, Timeline-Maximum |
| `backdrop` | Hintergrundstatus und „Entfernen“-Button |
| `playback` | Play-Symbol, Zeitlabel, Timeline-Position, Loop-Schalter |
| `busy` | Status-Pille „Rahmen werden erzeugt …“, Export-Start-Button |
| `caps` / `export` | Exportplan, Alpha-Hinweis, Warnungen, Codec-Liste, Buttons |

### Planung und Zusammenführung (`pending` / `flush`)

Layout- und Rahmen-Neuberechnung werden nicht sofort ausgeführt, sondern in `pending` gesammelt und über `queueMicrotask` einmal pro Task ausgeführt. Damit lösen mehrere Änderungen (z. B. `addPhotoFiles` mit 210 Dateien) nur einen Layout- und einen Rahmenlauf aus. Jeder Rahmenlauf erhöht `frameToken`; ein älterer Lauf bricht beim nächsten Yield ab, wenn ein neuerer gestartet wurde („letzter Stand gewinnt“).

## 4. Raumverteilung (`layoutEngine.ts`)

Konstanten: `CARD_HEIGHT = 1.7` Welteinheiten (Kartenhöhe bei Skalierung 1), `CARD_RADIUS = 0.95` (grober Kartenradius), `MAX_SWAY_X = 0.38`, `MAX_SWAY_Y = 0.34` (maximale seitliche Auslenkung der Kamera relativ zur Korridorbreite), `DAMPING_ITERATIONS = 16`.

### Zufall

`mulberry32` erzeugt eine schnelle deterministische Zahlenfolge. `hashSeed(...teile)` mischt mehrere 32-Bit-Zahlen (xmur3-artig). Jede Karte bekommt einen eigenen Strom `hashSeed(seed, index, 0x51ed270b)`. Folge: Gleicher Seed ergibt dasselbe Layout, und ein neues Foto am Ende ändert die Plätze der vorhandenen Fotos nicht.

### Ausgangslage je Karte i

```
z      = -spacing * (i + 0.5)
scale  = scaleMin + (scaleMax - scaleMin) * rng()
Winkel = rng() * 2π
rx     = spreadX,  ry = spreadY * (0.55 + 0.45 * rng())
x      = cos(Winkel) * rx,  y = sin(Winkel) * ry
Rotation: rxRot = ±tilt * 0.45, ryRot = ±tilt, rzRot = ±tilt (jeweils rng(), Bogenmaß)
```

Karten sitzen also auf einer Ellipse um die Z-Achse. `spacing * 1.7` (Standard 3,4) ist der Abstand in Z, die Standard-Skalierung reicht von 0,72 bis 1,08.

### Modi

| Modus | `period` | `travel` | Bedeutung |
| --- | --- | --- | --- |
| `tunnel` | `spacing * n` | `spacing * (n + 2)` | Layout wiederholt sich nahtlos nach einer Periode in −Z. Die Kamera fliegt genau eine Periode pro Dauer. |
| `shot` | `null` | `spacing * (n + 2)` | Einmaliger Durchflug; Kamera startet vor der ersten und endet hinter der letzten Karte. |

### Freiraum und Dämpfung

- `clearanceX = 1.1 * 0.95 * scaleMax + 0.35 + spreadX * 0.38`
- `clearanceY = 0.92 * 0.95 * scaleMax + 0.30 + spreadY * 0.34`

Die Kamera kann seitlich bis `spreadX * 0.38` bzw. `spreadY * 0.34` ausschwingen. Der Freiraum berücksichtigt zusätzlich halbe Kartenbreite/-höhe, sodass die Kamera keine Karte durchquert.

16 Dämpfungsrunden:

1. **Überlappung in X/Y:** Für jedes Paar (i, j) mit Z-Abstand `dz < spacing * 1.05` (im Tunnel zyklisch: `dz = min(|zi − zj|, period − |zi − zj|)`) gilt ein Mindestabstand `(0.8 + 0.45 * dz/spacing) * (radius_i + radius_j)` mit `radius = 0.95 * scale`. Liegen zwei Karten zu nah, werden beide um die Hälfte der Differenz auseinandergeschoben. Bei exakt gleicher Position kommt eine deterministische Richtung aus `hashSeed(seed, i, j, runde, 0xd1ce)` zum Einsatz.
2. **Kamera-Freiraum:** Liegt ein Kartenmittelpunkt innerhalb der Ellipse (`x²/clearanceX² + y²/clearanceY² < 1`), wird er vom Ursprung weg projiziert.

Die Schleife endet früh, wenn sich nichts mehr bewegt. Das Ergebnis ist rein deterministisch und wird in Unit-Tests (Determinismus, Freiraum, Überlappung, 0/1/250 Karten) geprüft.

## 5. Kamera (`cameraRig.ts`)

Die Bahn wird in **geschlossener Form** ausgewertet (kein Spline, keine Bogenlängen-Tabelle): `getPose(t)` rechnet Position, Blickrichtung und Roll direkt aus `u(t)`. Dadurch ist die Vorwärtsgeschwindigkeit exakt konstant und jede Ableitung stetig. (Früher lief die Bahn über eine `CatmullRomCurve3` mit Bogenlängen-Parametrisierung und zwei überlagerten Harmonischen; das erzeugte ein unruhiges Gieren von bis zu ±13,6° mit ca. 20°/s und eine um ±2 % schwankende Vorwärtsgeschwindigkeit – das „ruckelige“ Schwingen.)

Für beide Modi gilt (`θ = 2π · u`, eine Schwingung pro Durchlauf):

- `x(u) = swayX · sin(θ + phaseX)`, `y(u) = swayY · sin(θ + phaseY)` – eine Ellipse, `swayX = spreadX · 0,38 · sway`, `swayY = spreadY · 0,34 · sway`. Die Phasen stammen aus `mulberry32(hashSeed(seed, 0xca3e1a))`.
- `z(u) = zStart − zSlope · u` → Vorwärtsgeschwindigkeit `zSlope / duration` = `speed`.
- Blickrichtung: `dir = normalize( (swayX · cos(θ + phaseX) · 0,25, swayY · cos(θ + phaseY) · 0,25, −zSlope / 2π) )`. Der Faktor `SWAY_LEAN = 0,25` koppelt nur ein Viertel der Querbewegung an die Blickrichtung: Die Kamera gleitet seitlich, statt zu schwenken (bei Standardwerten ±2,8° Gieren, max. 1,2°/s, zwei Richtungswechsel pro Loop).

### Tunnel

- `zStart = 0`, `zSlope = P` (Periode), `speed = P / duration`, `u(time) = mod(time / duration, 1)`.
- Eine Welle pro Loop: Position, Geschwindigkeit und Beschleunigung sind bei `u = 0` und `u = 1` gleich – der Loop schließt ohne Sprung.
- Ohne Karten (Periode 0): gerade Röhre nach `−Z`, `swayX = swayY = 0`, `zSlope = 1`.

### Shot

- `zStart = spacing · 1.25`, `zEnd = −spacing · max(0, n − 0.5) − spacing · 1.25`, `zSlope = travel = zStart − zEnd = spacing · (n + 2)`, `speed = travel / duration`.
- Gleiche Ellipsen-Schwingung wie im Tunnel (eine Welle über die gesamte Fahrt), `u(time) = clamp(time / duration, 0, 1)`.

### Blick, Rollen, Fade

- Blickziel: `position + dir · lookAhead` (Standard 4,5 Einheiten).
- Rollen: `roll = rollGrad · sin(2π · wellen · u + rollPhase)`, `wellen = 2` im Tunnel (nahtlos), `1,5` im Shot.
- Fade: `fadeEnd = max(6, spacing · (2 + 12 · fadeStrength))`, `fadeStart = 0.55 · fadeEnd`. Ohne Fade sind beide unendlich.

Die Kamera-Geschwindigkeit ergibt sich als Strecke / Flugdauer mit `Flugdauer = flightDuration(camera) = camera.duration / camera.speed` (im Panel unter „Raumverteilung“ angezeigt, inkl. „Tempo ×“). Der Tempo-Faktor (`camera.speed`, 0,25–3) fliegt denselben Weg schneller oder langsamer: `CameraRig`, Zeitachse, Wiedergabe, `planForSettings()` (Videolänge und Frames) und `travelSpeed()` benutzen alle `flightDuration()`; der Loop bleibt für jeden Faktor nahtlos, weil eine volle Runde (Periode, Schwingung, Rollen) nach `duration / speed` Sekunden abgeschlossen ist.

## 6. Polaroid-Rahmen (`frameGenerator.ts`)

### Texturgröße

`longSideForCount(n) = clamp(round(√(44 000 000 / (0,9 · n)) / 4) · 4, 384, 1024)` – die längere Fotokante in Pixeln. Ergebnis: 1024 px bei bis zu ~48 Fotos, 476 px bei 217 Fotos, 384 px ab ~350 Fotos. So bleiben 400 Fotos im GPU-Speicherbudget.

### Karte

- **Rahmen aus:** randlose Karte, Foto skaliert auf `longSide`, Seitenverhältnis unverändert.
- **Rahmen an:** `side = max(10, round(longSide · 0,055 · randstärke))`, `bottom = side · 3,0` mit Beschriftung bzw. `· 2,55` ohne. Karte `W = pw + 2·side`, `H = ph + side + bottom`. Das Foto wird mit `pw = round(bw · s)`, `ph = round(bh · s)`, `s = longSide / max(bw, bh)` gezeichnet – das Seitenverhältnis des Fotos bleibt exakt erhalten.
- Zeichnung in Reihenfolge: abgerundeter Papiergrund (Radius `clamp(side · 0,42, 3, 26)`, außerhalb transparent → im 3D-Material per `alphaTest: 0.45` weggeschnitten), deterministische Papierstruktur (Sprengel und Fasern aus `mulberry32(hashSeed(index+1, 0x9a9e))`), Randabdunklung, weicher Innenschatten unter dem Foto, Foto, dünne dunkle Kante, Glanzverlauf (abhängig von `gloss`), Beschriftung (`#01` mit führenden Nullen, Dateiname oder leer; zu langer Text wird mit „…“ gekürzt).
- **Cache-Schlüssel:** `photoId | index | Rahmen an/aus | Randstärke | Papierfarbe | Beschriftung | Glanz | longSide | Beschriftungstext`. Nur geänderte Karten werden neu gezeichnet.

### Atlas (`atlas.ts`)

`computeAtlasLayout(sizes, maxSize = 4096, padding = 2)` ist rein (ohne Canvas) und wird in Unit-Tests geprüft. Karten werden nach Höhe (dann Breite) absteigend sortiert und in Regalbauweise platziert: `cursorX + rw > maxSize` beginnt ein neues Regal, `cursorY + rh > maxSize` eine neue Seite. Seiten sind höchstens 4096 px groß, Vielfache von 256 px. `packFrames()` kopiert die Karten auf Seiten-Canvas und liefert UV-Rechtecke (Texture `flipY = true`, deshalb `v = 1 − y/H`). 217 Fotos ergeben in der Praxis 4 Texturseiten.

## 7. Szene (`sceneManager.ts`)

### Renderer und Licht

- `WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: true, powerPreference: 'high-performance' })`, klare Farbe `(0,0,0,0)`, `outputColorSpace = SRGBColorSpace`, Tone Mapping ACES Filmic (abschaltbar), Belichtung 0,6…1,4.
- `scene.background = null` – ohne Hintergrundbild ist die Szene wirklich transparent.
- Lichter: Hemisphere (`0xffffff` / `0xa8a29a`, Intensität 2,8), Key-Light von der Kameraseite (1,9), schwaches warmes Rim-Light von hinten (0,5).

### Karten

- Ein Mesh je logischer Karte: `PlaneGeometry(CARD_HEIGHT · aspect, CARD_HEIGHT)`, UVs auf das Atlas-Rechteck umgeschrieben.
- Material: `MeshStandardMaterial` mit Atlas-Textur, `transparent: true`, `alphaTest: 0.45`, `roughness = 0.92 − 0.42 · gloss`, `metalness: 0`.
- **Loop-Kopien:** Im Tunnel existiert jede Karte zusätzlich bei `z − period` (gleiche Geometrie, eigenes Material für die Ausblendung). So ist am Loop-Ende schon die nächste Runde sichtbar; im Shot gibt es keine Kopien. Anzahl Meshes = Karten (Shot) bzw. 2 · Karten (Tunnel).
- `setCards()` gibt alte Texturen, Materialien und Geometrien frei, bevor es neue aufbaut; `getStats()` zählt `cardsBuilt`, `texturesDisposed`, `materialsDisposed`, `geometriesDisposed`.
- `setLayout()` setzt nur Position/Rotation/Skalierung; nur wenn sich der Loop-Modus ändert (Tunnel ↔ Shot), werden die Meshes neu gebaut.

### Backdrop

- Ein `MeshBasicMaterial` (ohne Tone Mapping, `depthTest: false`, `renderOrder = −100`) auf einer 1×1-Ebene, **als Kind der Kamera**. Dadurch folgt die Fläche Neigung und Rollen exakt und deckt immer das ganze Bild.
- **Aufrecht:** Die Textur entsteht aus einem `ImageBitmap`; WebGL ignoriert für `ImageBitmap` das Flag `UNPACK_FLIP_Y`, deshalb lädt Three.js sie ohne Spiegelung hoch (Zeile 0 oben). `texture.flipY = false` und gespiegelte V-Koordinaten der Ebene (`v → 1 − v`) drehen das Bild zurück – oben ist oben (Test „Hintergrundbild steht aufrecht“).
- Entfernung 80 Einheiten. Größe in `updateBackdrop()`: `halfH = tan(fov/2) · 80 · margin` mit `margin = 1.12 + 0,06 · parallax`, `halfW = halfH · aspect`. Cover-Fit: überstehende Achse wird vergrößert (`imgAspect > baseW/baseH → Höhe = baseH, Breite = baseH · imgAspect`, sonst umgekehrt), sodass das Bild formatfüllend ist und nie verzerrt oder gerahmt wird.
- **Parallax:** Verschiebung entgegen der seitlichen Kamerabewegung, als Anteil der sichtbaren Sicht: `nx = clamp(camPos.x / rangeX, −1, 1)` mit `rangeX = max(0,25, spreadX · 0,38 · sway)` (analog `ny`, `rangeY`), `offX = −nx · parallax · halfW · 0,10`, `offY = −ny · parallax · halfH · 0,08`. Bei Parallax 1 sind das bis zu ≈ 12 % (X) bzw. ≈ 9 % (Y) der halben Sichtweite – sichtbar, und die Rand-Reserve (`margin`) wächst mit. Ohne seitliche Bewegung (`sway = 0` oder keine Karten) gibt es keine Verschiebung. (Vorher: Verschiebung in Welteinheiten an der Ebene bei Entfernung 80 – effektiv < 1 % der Sicht, also unsichtbar.)

### Rendern und Fade

`renderAt(time, matteColor = null)`:

1. Pose von der `CameraRig` holen, Kamera setzen (`lookAt`, optional Rollen um die Z-Achse), FOV anwenden.
2. Für jede Karte die Entfernung zur Kamera bestimmen: `opacity = 1 − smoothstep(fadeStart, fadeEnd, d)`; Karten mit `opacity ≤ 0,004` werden unsichtbar geschaltet. Der Fade nutzt echte Transparenz (kein Nebel-Farbschleier), damit Alpha-Exporte sauber bleiben.
3. Backdrop aktualisieren.
4. Klare Farbe: `matteColor` (opak) oder `(0,0,0,0)` (transparent).
5. `renderer.render(scene, camera)`.

## 8. Rahmen-Pipeline in `AppController`

`regenerateFrames()`:

1. `token = ++frameToken`, Fotos und Optionen einfrieren, `longSideForCount(total)` bestimmen.
2. Cache-Schlüssel aller Fotos bilden; nicht mehr passende Einträge löschen; vorhandene Einträge wiederverwenden.
3. Fehlende Karten nacheinander zeichnen. Alle 4 Karten wird an den Main-Thread abgegeben (`yieldToMain`), jede 24. zusätzlich ein Paint abgewartet (`yieldForPaint`, max. 34 ms). Nach jedem Yield Abbruch, falls `token` veraltet ist.
4. Ergebnis in den Cache schreiben, `frames` setzen, `busyFrames = false`, `scene.setCards(frames, layout, frameSettings)`, einen Frame rendern, Ansicht aktualisieren.

## 9. Export

Details zu Profilen, Alpha, Bitrate und Verifikation: [EXPORT.md](EXPORT.md). Die Kurzfassung:

- `detectCapabilities(resolution, fps, force)` prüft je Profil `canEncodeVideo(codec, { width, height, frameRate, quality, alpha })` (Ergebnis pro Auflösung/FPS gecacht) und ob MediaRecorder verfügbar ist.
- `resolveExportPlan(exportSettings, caps, hasBackground, duration)` wählt das Profil („Auto“ mit fester Reihenfolge), entscheidet Alpha/Opak, legt die Matte-Farbe fest und erzeugt alle Texte (`summary`, `quickSummary`, `hint`, `hintLevel`, `warnings`, `blockingReason`). Die Ansicht zeigt diese Texte nur an.
- `exportVideo()` stellt den Renderer auf Zielgröße mit `dpr = 1`, rendert jeden Frame mit `t = i / fps` und gibt ihn an `mediabunny` (`CanvasSource`, `Output`, `WebMOutputFormat`/`Mp4OutputFormat`). Nach Abschluss oder Abbruch wird die Vorschaugröße wiederhergestellt.
- Fortschritt läuft über `onProgress` (Phasen: `prepare`, `encode`, `finalize`, `done`) an die Ansicht; Abbruch über `AbortSignal` löst `ExportCancelledError` aus, der Muxer wird aufgeräumt.

## 10. Oberfläche (`ui.ts`)

- **Bindings:** `[data-setting]`-Elemente werden beim Start einmal registriert (Slider und Farbwähler auf `input`, sonst `change`). `output[data-output]` zeigt formatierte Zahlen (Tabelle `OUTPUT_FORMATTERS`).
- **Export-Steuerelemente:** stehen einmal im `<template id="tpl-export-controls">` und werden in Panel und Dialog geklont; beide sind über denselben Einstellungspfad synchron.
- **Fotoliste:** Wird bei jeder Änderung neu aufgebaut (Miniatur, Nummer, Name, ↑/↓/✕). Sortieren per HTML5-Drag & Drop; Datei-Drops von außen landen über den `window`-Listener bei `addPhotoFiles`.
- **Dialog:** `<dialog>` mit `showModal()`; Schließen per ✕, „Schließen“, Klick auf den Hintergrund oder Escape (während eines Exports gesperrt).
- **Lizenzdialog:** eigene Datei `licenseDialog.ts`, Inhalt aus `licensing.ts`; geöffnet über alle Elemente mit `[data-open-license]`.
- **Tastatur:** `ownsKeyboard()` hält Formularfelder, Links und Buttons aus den globalen Kürzeln heraus. Offene Dialoge (`dialog[open]`) sperren alle Kürzel.
- **Export-Status:** `renderPanelQuick()` hält die Panel-Zeile unter „Export“ synchron: Plan (inkl. geschätzter Dateigröße), während des Exports `Export läuft: … % · Frame … · ETA …` (aus `onExportProgress`), danach `Zuletzt exportiert: …` (aus `controller.lastExport`; wird bei Planänderungen und beim Öffnen des Dialogs zurückgesetzt). Der Controller hält den laufenden Plan in `activePlan`; Export-Einstellungen in Panel und Dialog sind während des Exports deaktiviert. `updateTabHint()` reagiert auf `visibilitychange` und `onExportProgress`: bei `document.hidden` zeigt `#export-tab-hint` (fest zwischen Dialog-Body und Fußzeile) einen Hinweis – WebCodecs „läuft weiter“, MediaRecorder als Warnung. Das erste Fortschrittsereignis scrollt den Fortschrittsblock ins Sichtfeld.
- **Responsives Panel:** `setupResponsivePanel()` beobachtet `matchMedia('(max-width: 920px)')` und klappt das Panel auf schmalen Bildschirmen ein (Zustandsklasse `panel-collapsed` an `#app`). Der ☰-Button öffnet/schließt die Schublade; `#panel-backdrop` (nur mobil sichtbar) schließt sie per Tipp/Klick. Die Klasse `ready` wird erst nach dem ersten Zustand gesetzt, damit die Breiten-Transition beim Laden nicht sichtbar abläuft. Drag-Sortieren bleibt Maus-Nutzern vorbehalten; ↑/↓ sind der Touch-Weg.

## 11. Speicherverwaltung

| Ressource | Lebensdauer | Freigabe |
| --- | --- | --- |
| `ImageBitmap` je Foto | bis zum Entfernen/Leeren | `bitmap.close()` in `removePhoto`, `clearPhotos`, `dispose` |
| `ImageBitmap` Hintergrund | bis zum Entfernen/Ersetzen | `old.close()` bzw. `clearBackground` |
| Rahmen-Canvas | im `frameCache`, solange der Schlüssel passt | bei neuer Rahmengeneration, `clearPhotos`, `dispose` |
| Atlas-Texturen, Materialien, Geometrien | bis zum nächsten `setCards` | `disposeCards()` inkl. Zähler |
| Backdrop-Textur und -Material | bis zum Entfernen | `disposeBackdrop()` vor `bitmap.close()` |
| Export-Blob | bis zum Download | Objekt-URL wird nach 60 s freigegeben |
| Titel-/Fotolisten-DOM | Neuaufbau bei `photos` | alte Knoten werden ersetzt |

Beim Wechsel von 217 auf 5 Fotos bleiben laut Test keine Texturen oder Meshes zurück (`getStats()`, `getAtlasTextureCount()`).

## 12. Testbarkeit

- `window.__polaroidApp = { controller, ui }` (nur lesend für Tests gedacht): Tests lesen `settings`, `layout`, `scene.getCardCount()`, `scene.getMeshCount()`, `scene.getAtlasTextureCount()`, `scene.getStats()`, `getPlan()`, `frames`.
- Sichtbare Zustände sind über feste IDs erreichbar (`#export-dialog`, `#license-dialog`, `#export-plan-summary`, `#export-alpha-hint`, `#export-result`, `#btn-panel`, …).
- Determinismus: gleicher Seed, gleiche Fotos und gleiche Einstellungen ergeben dasselbe Layout und dieselben Frames (Canvas-Zeichnung ohne Zufall außer dem seedbasierten Papierkorn).

## 13. Bekannte Entwurfsschulden

Siehe [REVIEW.md](REVIEW.md), Abschnitt 2: `AppController` und `AppUi` sind groß, `SceneManager` hält eine kleine Kopie der letzten Frames, die Einstellungspfade sind Zeichenketten. Diese Punkte sind bewusst für einen späteren Umbau notiert.

# Benutzerhandbuch

Alles, was du zum Bedienen von Polaroid Flythrough v0.2.0 brauchst: Start, Oberfläche, alle Einstellungen, Export, Tastatur, Rezepte und Problemlösungen.

## 1. Was die App macht

Du lädst Fotos. Die App zeichnet daraus Polaroids (Papierrahmen mit Beschriftung, umschaltbar) und verteilt sie seedbar in einem 3D-Raum: entweder als endlosen Tunnel, durch den die Kamera in einer Schleife fliegt, oder als endlichen Shot für einen einmaligen Durchflug. Alles ist live einstellbar. Das Ergebnis exportierst du als Video in HD, Full HD oder 4K – mit durchsichtigem Hintergrund (Alpha), mit deinem Hintergrundbild oder mit einer wählbaren Ersatzfarbe.

Die App läuft vollständig in deinem Browser. Fotos werden nicht hochgeladen. Es werden keine externen Dateien geladen.

## 2. Starten

**Voraussetzungen:** Node.js ab Version 20 und ein aktueller Browser (empfohlen: Chrome oder Edge).

### Aus der Release-Zip

1. `release/Polaroid-Flythrough-0.2.zip` entpacken.
2. `Polaroid-Flythrough.cmd` doppelklicken.
3. Der Browser öffnet `http://127.0.0.1:5173/`. Ist der Port belegt, nimmt der Server den nächsten freien Port und zeigt ihn im Fenster an.

Der fertige Build ist in der Zip enthalten. `npm install` ist für den Start nicht nötig.

### Im Projektordner

| Datei | Wirkung |
| --- | --- |
| `Polaroid-Flythrough.cmd` | prüft und installiert bei Bedarf, baut bei Bedarf, startet dann den Server und öffnet den Browser |
| `Handy.cmd` | wie oben, aber der Server startet im LAN-Modus (für Handys im gleichen WLAN, siehe Kapitel 8) |
| `Install.cmd` | installiert Abhängigkeiten und baut neu (`--force` erzwingt Neuinstallation, `--rebuild` erzwingt Neubau) |
| `Start.cmd` | startet nur den Server |
| `npm run serve -- --port=5180 --no-open` | Server von Hand starten (`--port`, `--dir`, `--no-open`, `--lan`, `--host=<adresse>`) |
| `npm run serve:lan` | Server im LAN-Modus starten, ohne Browser zu öffnen |

Der Server hört standardmäßig nur auf `127.0.0.1` (nicht im Netzwerk erreichbar). Mit `Handy.cmd` oder `--lan` ist er im lokalen Netzwerk erreichbar (Kapitel 8). Beenden mit `Strg+C` im Fenster.

### Browser

Geprüft ist **Chrome 159** (auch headless). Edge nutzt dieselbe Engine und sollte gleich funktionieren. Firefox und Safari sind nicht geprüft; der Export-Dialog zeigt aber für jeden Browser an, welche Codecs verfügbar sind, und fällt notfalls auf MediaRecorder zurück.

## 3. Die Oberfläche

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Kopfzeile:  Polaroid Flythrough v0.2.0   [Fotos hinzufügen] [Video exportieren] [☰] │
├───────────────────────────────────────────────┬─────────────────────────┤
│                                               │  Panel (Einstellungen)  │
│  Bühne: 3D-Vorschau (Canvas)                  │  Fotos / Hintergrund    │
│  · leerer Zustand mit „Fotos auswählen“       │  Polaroid-Rahmen        │
│  · Schachbrett = transparent (ohne Hintergrund)│  Raumverteilung         │
│  · Status-Pille „Rahmen werden erzeugt …“     │  Kamera / Darstellung   │
│  · Szenen-Info (unten links)                  │  Export                 │
│  · Transportleiste unten: ▶ ──Zeitachse── Loop │  Footer mit Lizenz      │
└───────────────────────────────────────────────┴─────────────────────────┘
```

- **☰** klappt das Panel ein und aus. Die Bühne wird dadurch größer; die Vorschau passt sich automatisch an.
- **Schachbrett** in der Bühne bedeutet: kein Hintergrundbild, die Szene ist transparent. Das ist der gewünschte Zustand für Alpha-Exporte.
- **Status-Pille** erscheint, solange Polaroid-Rahmen gezeichnet werden (bei vielen Fotos ein paar Sekunden).
- **Szenen-Info** zeigt z. B. „7 Fotos · 7 Karten · Endlos-Tunnel · 1 Atlas-Textur · Hintergrund: transparent“.
- **Toasts** erscheinen unten mittig und melden Hinzufügen, übersprungene Dateien oder Fehler.

## 4. Arbeitsschritte

### 4.1 Fotos hinzufügen

- Ziehe Bilddateien mit der Maus auf das Fenster. Ein Overlay „Fotos hier ablegen“ erscheint.
- Oder klicke „Fotos hinzufügen“ (Kopfzeile), „Hinzufügen“ (Panel) oder „Fotos auswählen“ (leerer Zustand).
- **Am Handy:** „Fotos auswählen“ antippen; der Browser öffnet Galerie oder Kamera. Ziehen aufs Fenster gibt es am Handy nicht.

**Unterstützte Formate:** JPEG, PNG, WebP, AVIF. Andere Dateien und nicht lesbare Bilder werden übersprungen; der Toast nennt die Anzahl. Pro Foto wird ein Objekt im Arbeitsspeicher angelegt; beim Entfernen wird es freigegeben.

**Grenze:** 400 Fotos. Weitere Dateien werden mit Hinweis übersprungen. Für 200+ Fotos verkleinert die App die Rahmen automatisch (siehe `ARCHITEKTUR.md`, Abschnitt 6), damit der Speicher reicht.

**Fotoliste:** Jede Zeile zeigt Miniatur, laufende Nummer, Dateinamen und drei Knöpfe: ↑ (nach oben), ↓ (nach unten), ✕ (entfernen). Die Zeile lässt sich außerdem am Griff `⋮⋮` oder an der Miniatur packen und an eine andere Stelle ziehen (nur mit Maus; am Handy die Knöpfe ↑/↓ verwenden). „Mischen“ würfelt die Reihenfolge, „Umkehren“ dreht sie um, „Leeren“ entfernt alle Fotos.

Die Reihenfolge bestimmt die Nummer `#01`, `#02`, … und (bei Beschriftung „Dateiname“) den Text auf dem Polaroid.

### 4.2 Hintergrundbild (optional)

- „Bild wählen“ setzt ein Hintergrundbild. Es wird aufrecht (oben = oben) als formatfüllende Fläche (Cover-Fit, kein Verzerren, kein Rahmen) hinter die Polaroids gelegt und folgt der Kamera, auch beim Rollen und Neigen.
- „Parallax“ (0 bis 1) verschiebt das Bild entgegen der seitlichen Kamerabewegung: 0 = fest, 1 = deutlich (bis ca. 12 % der halben Sichtbreite hin und her). Der Effekt braucht eine seitliche Bewegung der Kamera – mit „Sanftes Schwingen“ über 0 gleitet das Bild also entgegengesetzt mit. Bei Schwingen 0 steht die Kamera still in der Mitte, dann bewegt sich auch der Hintergrund nicht.
- „Entfernen“ löscht das Bild; die Szene ist wieder transparent.

Mit Hintergrundbild ist der Export immer opak. Für Transparenz das Hintergrundbild entfernen.

### 4.3 Polaroid-Rahmen

Der Schalter **„Rahmen an“** (auch Taste `F`) schaltet den Rahmen ein und aus.

- **An:** Jedes Foto sitzt in einem Papierrahmen: seitlich und oben gleich breite Ränder, unten ein breiterer Rand für die Beschriftung. Das Foto behält sein Seitenverhältnis – Hoch- und Querformat ergeben unterschiedlich geformte Karten.
- **Aus:** Jedes Foto wird zur randlosen Karte mit Original-Seitenverhältnis. Die Rahmen-Regler sind ausgegraut und werden nicht angewendet.

| Regler | Bereich | Standard | Wirkung |
| --- | --- | --- | --- |
| Rahmen an | Ein/Aus | Ein | Rahmen oder randlose Karte |
| Randstärke | 0,3 – 2,5 | 1,00 | Breite der Papierränder (und damit indirekt die Schriftgröße der Beschriftung) |
| Papierfarbe | Farbwähler | `#f6f3ec` | Farbe des Papiers (helles Creme) |
| Beschriftung | Aus / Nummer (#01) / Dateiname | Nummer | Text im unteren Rand; zu langer Text wird gekürzt |
| Glanz | 0 – 1 | 0,35 | Heller Glanzverlauf auf dem Papier; senkt zusätzlich die Rauheit des Materials (glänzenderes Licht) |

Papierkorn (feine Sprenkel und Fasern) und eine leichte Randabdunklung sind immer eingebaut; sie sind pro Karte fest, flackern also nicht beim Neuzeichnen.

### 4.4 Raumverteilung

| Regler | Bereich | Standard | Wirkung |
| --- | --- | --- | --- |
| Seed | 0 – 999 999 | 4711 | Startwert für die Verteilung. Gleicher Seed + gleiche Fotos = gleiches Layout. „Neu würfeln“ wählt einen Zufallswert. |
| Modus | Endloser Tunnel / Endlicher Shot | Tunnel | Tunnel: Layout wiederholt sich nahtlos, die Kamera kann in einer Schleife fliegen. Shot: einmaliger Durchflug durch eine endliche Strecke. |
| Streuung X | 1,2 – 6 | 3,20 | Breite des Korridors (X-Richtung) |
| Streuung Y | 0,8 – 4,5 | 2,10 | Höhe des Korridors (Y-Richtung) |
| Tiefenabstand | 1,8 – 8 | 3,40 | Abstand der Karten in Flugrichtung (Z) |
| Neigung / Tilt | 0 – 45° | 14° | Maximale Drehung der Karten um alle Achsen |
| Skalierung min / max | 0,4 – 1 / 0,6 – 1,6 | 0,72 / 1,08 | Größe der Karten; jede Karte bekommt einen Wert dazwischen |

Unter dem Abschnitt steht eine Infozeile, z. B. „7 Karten im Tunnel (Periode 23,8 E) · Kamera: 1.70 E/s bei 14.0 s (Tempo 1.00×).“ „E“ sind Welteinheiten; die Dauer ist die tatsächliche Flug- und Videolänge (Dauer ÷ Geschwindigkeit).

Die App schiebt Karten mit gleicher Tiefe auseinander und hält um die Kameraachse einen Freiraum frei, damit die Kamera keine Karte durchquert und sich nichts auffällig überlappt. Der Wechsel zwischen Tunnel und Shot baut die Szene kurz neu auf.

### 4.5 Kamera

| Regler | Bereich | Standard | Wirkung |
| --- | --- | --- | --- |
| Dauer | 4 – 60 s | 14,0 s | Länge der Fahrt bei Tempo 1×. Die tatsächliche Videolänge ist Dauer ÷ Geschwindigkeit. Die Strecke bleibt gleich. |
| Geschwindigkeit | 0,25 – 3,00× | 1,00× | Tempo der Kamera. Der Flugweg (Tunnel-Runde oder Shot) bleibt gleich und wird nur schneller oder langsamer geflogen: 2× = halbe Videolänge, 0,5× = doppelte Videolänge. Die Export-Standardwerte (Frames, Dauer, geschätzte Größe) und die Zeitachse folgen automatisch. Der Tunnel-Loop bleibt bei jedem Tempo nahtlos. |
| Blickwinkel (FOV) | 30 – 85° | 50° | Weitwinkel zeigt mehr Karten, Tele (kleiner Wert) drängt sie zusammen. |
| Sanftes Schwingen | 0 – 1 | 0,60 | Ruhiges seitliches Gleiten der Kamera: eine weiche Ellipse pro Durchlauf (im Tunnel nahtlos), konstante Vorwärtsgeschwindigkeit. Die Kamera schaut fast gerade den Korridor entlang und neigt sich nur leicht in die Bewegungsrichtung – sie schwenkt nicht. In der Vorschau nie so stark, dass die Kamera eine Karte durchquert. |
| Rollen | 0 – 12° | 4,0° | Sanftes Kippen der Kamera um die Blickachse |
| Blick voraus | 1 – 10 | 4,5 | Wie weit die Kamera in Flugrichtung schaut; beeinflusst den Blick auf die Karten |
| Ferne sanft ausblenden (Fade) | Ein/Aus | Ein | Weit entfernte Karten blenden weich in Transparenz aus |
| Fade-Stärke | 0,15 – 1 | 0,50 | Wie weit die Sichtweite reicht: Ende ≈ Tiefenabstand · (2 + 12 · Stärke) |

Tunnel: Position und Blickrichtung passen an Loop-Anfang und -Ende exakt zusammen. Shot: die Kamera startet vor der ersten Karte und endet hinter der letzten.

### 4.6 Darstellung

| Regler | Bereich | Standard | Wirkung |
| --- | --- | --- | --- |
| ACES-Tonemapping | Ein/Aus | Ein | Filmischer Kontrast. Für farbverbindliche Ausgaben ausschalten. |
| Belichtung | 0,6 – 1,4 | 1,00 | Helligkeit der Polaroids |

Das Hintergrundbild ist von Tonemapping und Belichtung nicht betroffen.

### 4.7 Transport und Wiedergabe

Die Transportleiste erscheint, sobald mindestens ein Foto geladen ist:

- **▶ / ❚❚**: Wiedergabe starten oder anhalten.
- **Zeitachse**: Regler von 0 bis zur Dauer; Ziehen springt an die Stelle (funktioniert auch bei Pause).
- **Loop**: Am Ende wieder von vorn (im Tunnel nahtlos, im Shot von vorn). Ohne Loop stoppt die Wiedergabe am Ende.
- **Zeitlabel**: `0:03.4 / 0:14.0`.

Während eines Exports ist die Wiedergabe pausiert.

### 4.8 Tastatur

Gilt nur mit Tastatur (Rechner); am Handy nicht verfügbar.

| Taste | Wirkung |
| --- | --- |
| `Leertaste` | Wiedergabe an/aus – **nur**, wenn kein Bedienelement den Fokus hat |
| `←` / `→` | 0,25 s zurück / vor (auch gedrückt halten) |
| `L` | Loop an/aus |
| `F` | Rahmen an/aus |

Regeln:

- Ist ein Eingabefeld, eine Auswahlliste, ein Schieberegler oder ein Button fokussiert, wirken die Tasten nur auf dieses Element. `Leertaste` oder `Enter` lösen dann den Button aus (barrierefrei).
- Ist ein Dialog offen (Export oder Lizenz), sind alle Kürzel ausgeschaltet. `Escape` schließt den Dialog (der Export-Dialog bleibt während eines laufenden Exports offen).
- `Strg`, `Alt` und `⌘` heben alle Kürzel auf.

### 4.9 Lizenz & Danksagung

Im Panel-Footer und im Startbildschirm steht die Zeile „© 2026 Polaroid Flythrough · MIT-Lizenz · Dritte: three.js (MIT), mediabunny (MPL-2.0)“ mit dem Link **„Lizenz & Danksagung“**. Der Dialog zeigt:

- die MIT-Lizenz der App,
- die zwei mitgelieferten Bibliotheken (three.js, mediabunny) mit Version, Lizenz, Beschreibung und Links auf Projektseite, Lizenztext und Quelltext,
- die Werkzeuge für Entwicklung und Test (nicht im Build),
- Links auf die mitgelieferten Lizenztexte unter `./licenses/`.

Mit `Escape`, „Schließen“ oder einem Klick neben den Dialog schließt du ihn. Mehr dazu: [LIZENZEN.md](LIZENZEN.md).

## 5. Video exportieren

### 5.1 Dialog öffnen

„Video exportieren“ (Kopfzeile) oder „Export-Dialog öffnen …“ (Panel). Der Dialog zeigt oben die Export-Steuerelemente (Resolution, FPS, Codec/Container, Alpha-Modus, Ersatz-Hintergrund) – dieselben wie im Panel, sie bleiben synchron.

Darunter:

1. **Export-Plan** – eine Zeile mit Allem: Auflösung, FPS, Frames (und Dauer), Profilbezeichnung, Alpha-Status, Bitrate und **geschätzter Dateigröße** (z. B. „Dateigröße ≈ 2,11 MB (geschätzt)“). Der Wert ist ein Richtwert aus Bitrate × Dauer; je nach Bildinhalt und Alpha kann die fertige Datei kleiner oder größer sein.
2. **Hinweisbox** – farbig: neutral („Transparenz aktiv …“), blau (Info), gelb (Warnung), rot (Fehler/blockiert).
3. **Warnungen** – zusätzliche Punkte, z. B. Echtzeit bei MediaRecorder.
4. **Codec-Prüfung in diesem Browser** – Liste aller sechs Profile mit ✓/✗ und „Alpha“/„ohne Alpha“.
5. Fortschrittsbalken, Prozent, Phase, Frame-Zähler, ETA und Meldung (während des Exports).
6. Ergebniszeile mit Dateiname, Größe, Exportzeit in Sekunden und Frameanzahl.

### 5.2 Einstellungen

| Einstellung | Auswahl | Standard | Hinweis |
| --- | --- | --- | --- |
| Auflösung | HD 1280×720 · Full HD 1920×1080 · 4K 3840×2160 | Full HD | 4K braucht mehr Zeit und Speicher |
| FPS | 24 · 30 · 60 | 30 | Frames = Dauer · FPS (gerundet, mindestens 1) |
| Codec / Container | Automatisch · WebM VP9 · WebM VP8 · WebM AV1 · MP4 H.264 · MP4 AV1 · MediaRecorder | Automatisch | Details unten |
| Alpha-Modus | Automatisch (transparent, wenn kein Hintergrundbild) · Opak mit Ersatz-Hintergrund | Automatisch | „Opak“ erzwingt die Ersatzfarbe |
| Ersatz-Hintergrund (opak) | Farbwähler | `#101014` | nur wirksam, wenn opak ohne Hintergrundbild |

Dauer und Frames folgen der Kamera-Dauer (4 bis 60 s). Beispiel: 14 s bei 30 fps = 420 Frames.

### 5.3 Welches Profil?

| Ziel | Empfehlung | Grund |
| --- | --- | --- |
| Overlay für Schnittprogramme, Präsentationen, Web (Transparenz) | **Automatisch** (wählt WebM VP9 mit Alpha) oder **WebM · VP9** | echtes Alpha, deterministische Frames, gute Kompression |
| Video mit Hintergrundbild | **Automatisch** (wählt MP4 H.264) | läuft überall, kleine Datei |
| Video mit schwarzer/farbiger Fläche ohne Transparenz | **MP4 · H.264** + „Opak“ | kompatibelstes Format |
| Browser ohne WebCodecs | **Automatisch** oder MediaRecorder | einzige Möglichkeit; Echtzeit, opak |
| Kleine Datei bei gleicher Qualität | WebM VP9 oder AV1 | AV1 braucht mehr Rechenzeit beim Abspielen |

**Alpha-Regeln in Kurzform:**

- Kein Hintergrundbild + Alpha-Modus „Automatisch“ + Profil kann Alpha (WebM VP9/VP8 mit WebCodecs) → **transparent**, Dateiname endet auf `_alpha.webm`.
- Kein Hintergrundbild + Profil kann kein Alpha (z. B. MP4 H.264, AV1, MediaRecorder) → **opak mit Ersatzfarbe**, deutliche Warnung. Es wird nie stillschweigend Schwarz gerendert.
- Mit Hintergrundbild → **opak**, das Bild ist Teil des Films.
- MediaRecorder ist **immer opak** (Ersatzfarbe), auch wenn der Dateiname oder Chromium etwas anderes nahelegen könnte.

### 5.4 Export starten, beobachten, abbrechen

- „Export starten“ rendert die Frames und startet am Ende automatisch den Download. Der Dialog bleibt offen und zeigt das Ergebnis.
- „Export abbrechen“ bricht sofort ab; die Meldung „Export abgebrochen.“ erscheint, die Vorschau wird wiederhergestellt. Es wird keine Datei erzeugt.
- Während des Exports sind die Einstellungen im Dialog gesperrt. Die Vorschau kann kurz auf die Zielgröße wechseln; danach kehrt sie zur Bühne zurück.
- Bei 4K bleibt die Oberfläche bedienbar; Fortschritt und ETA aktualisieren sich weiter.

### 5.5 Lange Exporte, Hintergrund-Tab und Panel

- **Panel bleibt synchron:** Unter „Export“ im Panel steht derselbe Stand wie im Dialog: vor dem Start der Plan mit geschätzter Größe, während des Exports `Export läuft: 42 % · Frame 178 / 420 · ETA 0:05`, danach `Zuletzt exportiert: Dateiname · Größe · Zeit`. Sobald du Dauer, Export-Einstellungen oder das Hintergrundbild änderst, zeigt die Zeile wieder den aktuellen Plan.
- **Einstellungen gesperrt:** Solange ein Export läuft, sind die Export-Einstellungen im Panel und im Dialog gesperrt. So kann der angezeigte Plan nicht vom laufenden Export abweichen. Kamera- und Layout-Regler (z. B. Dauer, Seed) darfst du weiter bewegen; sie wirken auf die Vorschau nach dem Export.
- **Tab im Hintergrund (WebCodecs):** Wechselst du während des Exports in einen anderen Tab oder in ein anderes Fenster, erscheint im Dialog der Hinweis „Der Tab ist im Hintergrund. Der Export läuft weiter (WebCodecs) – du musst nichts tun. Lass das Fenster nur offen, bis der Download startet.“ Der Export läuft weiter und der Download startet, sobald er fertig ist. Kommst du zurück, verschwindet der Hinweis.
- **Tab im Hintergrund (MediaRecorder):** Bei der Echtzeitaufnahme erscheint stattdessen ein gelber Warnhinweis: Die Aufnahme kann stocken oder Frames verlieren. Hol den Tab wieder in den Vordergrund oder brich den Export ab und starte ihn neu.
- **Fenster nicht schließen:** Tab, Fenster oder Browser während des Exports nicht schließen – der Export läuft im Tab und ist danach verloren.

### 5.6 Dateiname

```
polaroid-flythrough_<Breite>x<Höhe>_<FPS>fps_<Profil>[_alpha].<webm|mp4>
```

Beispiele:

- `polaroid-flythrough_1280x720_30fps_webm-vp9_alpha.webm`
- `polaroid-flythrough_1920x1080_30fps_mp4-avc.mp4`
- `polaroid-flythrough_3840x2160_24fps_webm-vp9.webm`
- `polaroid-flythrough_1280x720_24fps_mediarecorder.webm`

## 6. Rezepte

**Overlay für ein Schnittprogramm (Premiere, DaVinci, CapCut …)**
1. Fotos hinzufügen, Rahmen und Kamera einstellen (Vorschau ansehen).
2. Kein Hintergrundbild setzen (Bühne zeigt Schachbrett).
3. „Video exportieren“ → „Automatisch“ → Hinweis muss „Transparenz aktiv“ sein.
4. Export starten. Die `.webm`-Datei mit Alpha in die Timeline legen und über das Videomaterial legen.

**Diashow mit eigenem Hintergrund**
1. Fotos und Hintergrundbild wählen.
2. Darstellung → ACES nach Wunsch.
3. Export „Full HD, 30 fps, Automatisch“ → MP4 H.264. Ergebnis: opak, Hintergrund formatfüllend.

**Endloser Tunnel mit Loop**
1. Modus „Endloser Tunnel“ (Standard).
2. Loop in der Transportleiste an.
3. Dauer z. B. 14 s. Weil die Periode exakt in die Dauer passt, schließt das Video beim Wiederholen nahtlos (besonders wichtig für Alpha-Overlays und Social-Media-Loops).

**Einmaliger „Shot“ für einen Abspann**
1. Modus „Endlicher Shot“, Loop aus.
2. Kamera-Dauer = gewünschte Filmlänge. Ohne Loop bleibt das letzte Bild stehen.

**Einzelnes Foto als Postkarte**
1. Ein Foto hinzufügen, „Endlicher Shot“ oder Tunnel.
2. Rahmen an, Beschriftung „Dateiname“ oder „Nummer“.
3. Kurze Dauer (4 s), 4K, Alpha oder Matte – je nach Verwendung.

## 7. Probleme und Lösungen

| Problem | Ursache / Lösung |
| --- | --- |
| Browser öffnet sich nicht nach dem Doppelklick auf die `.cmd` | Die URL im Fenster nachschauen und von Hand in den Browser tippen. Der Server läuft, sobald `URL: http://127.0.0.1:…` erscheint. |
| „Der Port ist belegt“ | Der Server sucht selbst den nächsten freien Port ab 5173. Einfach die angezeigte URL nutzen. |
| „Node.js … fehlt“ | Node.js ab Version 20 installieren. Der Installer prüft die Node-Version und schreibt Meldungen in `logs/install.log`. |
| „Export starten“ ist ausgegraut | Kein Foto geladen, Rahmen werden noch erzeugt, Codec-Prüfung läuft noch, oder das gewählte Profil wird nicht unterstützt (roter Hinweis). |
| Die Schaltfläche „Export starten“ führt zu einer Fehlermeldung | Meldung im Ergebnis-Kasten lesen (z. B. Encoder nicht verfügbar). Anderes Profil wählen oder „Automatisch“. |
| „Der Tab ist im Hintergrund“ – was passiert? | Bei WebCodecs läuft der Export weiter (du musst nichts tun, nur das Fenster offen lassen). Bei MediaRecorder (Echtzeit) kann die Aufnahme stocken oder Frames verlieren; dann den Tab wieder nach vorn holen oder abbrechen und neu starten. |
| Geschätzte Dateigröße weicht von der fertigen Datei ab | Der Wert vor dem Start ist Bitrate × Dauer, also ein Richtwert. Die tatsächliche Größe hängt vom Bildinhalt ab (im Test: 2,11 MB geschätzt, 1,57 MB tatsächlich). Nach dem Export steht die echte Größe im Ergebnis. |
| Export ist opak, obwohl ich Alpha wollte | Profil kann kein Alpha (MP4, AV1, MediaRecorder) oder ein Hintergrundbild ist gesetzt. „WebM · VP9“ wählen und Hintergrundbild entfernen; die Hinweisbox muss „Transparenz aktiv“ zeigen. |
| Datei heißt `…_mediarecorder.webm` und ist opak | Der Browser hat kein WebCodecs. MediaRecorder nimmt in Echtzeit auf und liefert kein garantiertes Alpha. Für echte Transparenz Chrome/Edge verwenden. |
| Video hat in manchen Playern keine Dauer | Das ist bei MediaRecorder-WebM üblich (kein Duration-Header). Nach dem Abspielen oder in einem Schnittprogramm wird die Dauer berechnet. |
| 4K-Export dauert lange oder ruckelt | Normal ohne GPU-Beschleunigung. „Tab sichtbar halten“, Medien-Export in Chrome/Edge laufen lassen. Alternativ Full HD nutzen. |
| 4K-Export mit Alpha | Funktioniert, ist aber langsamer (zwei Encoder). In der Oberfläche bleibt der Fortschritt sichtbar. |
| Ein Foto wird nicht übernommen | Format nicht unterstützt (erlaubt: JPEG, PNG, WebP, AVIF) oder Datei ist beschädigt. Der Toast nennt die Datei. AVIF braucht einen Browser mit AVIF-Decoder (Chrome/Edge). |
| Nur Teile der Fotos sind zu sehen | 400-Foto-Grenze oder `Fade`/`Fade-Stärke` blendet weit entfernte Karten aus. Fade-Stärke erhöhen oder Fade ausschalten. |
| Nach dem Entfernen eines Fotos ändert sich das Layout der anderen | Der Seed bleibt, aber die Anzahl ändert sich (Periode im Tunnel, Strecke im Shot). Bei gleicher Anzahl und gleichem Seed ist das Layout identisch. Vorhandene Fotos behalten ihre Zufallsströme; die Überlappungsdämpfung verteilt neu. |
| Leertaste schaltet die Wiedergabe nicht | Ein Bedienelement hat den Fokus (z. B. zuletzt geklickter Schieberegler). Auf die Bühne klicken oder `Tab` drücken, bis nichts fokussiert ist. |
| `F`, `L`, `←`, `→` wirken nicht | Ein Dialog ist offen oder ein Eingabefeld hat den Fokus. |
| „Rahmen werden erzeugt …“ bleibt lange | Bei 200+ Fotos werden alle Karten gezeichnet und in Texte gelegt (einige Sekunden). Bei erneuten kleinen Änderungen greift der Cache. |
| Mausrad / Ziehen in der Bühne | Die Bühne ist eine Vorschau ohne freie Kamerasteuerung; Kamera und Szene werden über das Panel gesteuert. |
| Server startet nicht: „Build nicht gefunden“ | `Install.cmd` ausführen oder `npm run build` im Projektordner. |
| Änderungen am Quelltext erscheinen nicht | Nach `npm run build` neu bauen und die Seite neu laden. Der Server liefert `dist/` aus und cacht Dateien 1 Stunde (`index.html` ohne Cache). |
| Lizenzlink führt ins Leere | Nur bei manuell kopiertem `dist/` ohne den Ordner `licenses/`. Immer das ganze `dist/` (oder die Zip) ausliefern. |
| Handy zeigt „Seite nicht erreichbar“ | Gleiches WLAN? Gäste-WLAN oder AP-Isolation trennt Geräte. Windows-Firewall-Freigabe für Node.js erlauben (Dialog beim ersten Start von `Handy.cmd` → „Zulassen“, private Netzwerke). Die richtige Adresse aus dem Fenster nehmen (`Handy: http://…`), nicht `127.0.0.1`. |
| Falsche/mehrere Handy-Adressen im Fenster | VPN-, VMware- oder Tailscale-Adapter erscheinen mit. Die Adresse nehmen, die zum WLAN passt (meist `192.168.x.x`, `10.x.x.x` oder `172.16–31.x.x`). Der Server probiert alle aus. |
| Am Handy fehlt WebCodecs / Export ist opak | Über `http://<LAN-IP>` ist die Seite kein sicherer Kontext. Der Export fällt auf MediaRecorder zurück (Echtzeit, opak mit Ersatzfarbe). Echter Alpha-Export nur auf dem Rechner selbst (`127.0.0.1`) oder über HTTPS. |
| Export am Handy bricht ab oder ist sehr langsam | Echtzeitaufnahme braucht den aktiven Bildschirm und den Vordergrund-Tab. 4K ist am Handy zu viel – HD oder Full HD wählen. |
| Ziehen in der Fotoliste geht am Handy nicht | Drag & Drop ist für Maus gedacht. Die ↑/↓-Knöpfe jeder Zeile verschieben das Foto. |

## 8. Am Handy

Die App läuft im Browser des Handys, solange Handy und Rechner im gleichen WLAN sind. Auf dem Rechner läuft der kleine Server, der die App ausliefert; auf dem Handy wird nichts installiert.

### 8.1 Starten

1. Auf dem Rechner **`Handy.cmd`** doppelklicken (oder `npm run serve:lan`).
2. Im Fenster erscheint z. B.:
   ```
   URL:    http://127.0.0.1:5173/
   Handy:  http://192.168.1.23:5173/   (im gleichen WLAN öffnen)
   ```
3. Windows fragt beim ersten Start evtl. nach einer **Firewall-Freigabe** → „Zulassen“ (private Netzwerke).
4. Die Adresse `Handy: http://…` im Browser des Handys eintippen und öffnen.
5. Fertig. Der Browser lädt die App; Fotos bleiben auf dem Handy und werden nur im Browser verarbeitet.

**Voraussetzungen:** Handy und Rechner im gleichen WLAN; Node.js ≥ 20 auf dem Rechner (nur für den Server); ein aktueller Browser am Handy (Chrome/Edge/Safari). Der Rechner muss laufen und das Serverfenster offen bleiben.

**Wenn die Seite nicht lädt:**

- Sind beide Geräte wirklich im gleichen WLAN (nicht Gäste-WLAN)?
- Firewall: Node.js erlauben oder `Handy.cmd` erneut starten und den Dialog bestätigen.
- Adresse prüfen: Es müssen mehrere `Handy:`-Zeilen erscheinen, falls VPN/VMware/Tailscale aktiv sind. Die richtige ist die des WLANs (z. B. `192.168.1.x`).
- Router-Einstellung „AP-Isolation“ / „Client-Isolation“ verhindert die Verbindung zwischen Geräten.
- Das Netzwerkprofil des Rechners in Windows sollte „Privat“ sein (bei „Öffentlich“ blockt die Firewall strenger).

### 8.2 Bedienung mit dem Finger

- **Panel:** Beim Start ist das Panel eingeklappt, damit die Bühne den ganzen Bildschirm hat. ☰ oben rechts öffnet die Einstellungen als **Schublade**; Tippen auf den dunklen Bereich links daneben schließt sie wieder.
- **Schaltflächen und Regler** sind für Finger vergrößert; Schieberegler lassen sich mit dem Daumen ziehen.
- **Fotos:** „Fotos auswählen“ antippen → Galerie oder Kamera. Mehrfachauswahl ist möglich, solange der Browser sie anbietet.
- **Reihenfolge:** In der Fotoliste (Panel) mit ↑ und ↓ verschieben – Ziehen per Finger ist nicht vorgesehen. „Mischen“ und „Umkehren“ funktionieren per Tipp.
- **Rahmen an/aus:** In der Fotoliste erledigt ✕ das Entfernen; den Rahmen schaltest du im Abschnitt „Polaroid-Rahmen“ mit dem Kästchen **„Rahmen an“** um.
- **Wiedergabe:** Play/Pause, Zeitachse und Loop liegen in der Leiste am unteren Rand.
- **Dialoge** (Export, Lizenz) sind bildschirmfüllend und lassen sich durch „Schließen“ oder ✕ verlassen.
- **Tastaturkürzel** (Kapitel 4.8) gelten nur am Rechner.

### 8.3 Export am Handy

Der Export-Dialog ist derselbe wie am Rechner. Es gibt aber einen wichtigen Unterschied:

| Verbindung | WebCodecs verfügbar? | Export |
| --- | --- | --- |
| `http://<LAN-IP>:5173/` (Handy über WLAN) | **nein** (kein sicherer Kontext) | MediaRecorder-Fallback: **Echtzeit**, **opak** mit Ersatzfarbe, Dateiname endet auf `_mediarecorder.webm` |
| `http://127.0.0.1:5173/` oder `http://localhost:5173/` (auf dem Rechner selbst) | ja | WebCodecs-Export, inkl. echtem Alpha (WebM VP9/VP8) |
| HTTPS (z. B. hinter einem eigenen Webserver) | ja, wenn der Browser es unterstützt | WebCodecs-Export, inkl. Alpha |

Die Codec-Prüfung im Dialog zeigt am Handy an, dass die WebCodecs-Profile nicht verfügbar sind und MediaRecorder als Fallback bereitsteht.

**Tipps für den Export am Handy:**

- **Bildschirm an lassen** und die App im Vordergrund halten – die Aufnahme läuft in Echtzeit, ein gesperrter Bildschirm oder ein Tab-Wechsel bricht sie ab.
- **HD oder Full HD** wählen; 4K ist am Handy langsam und speicherhungrig.
- Es wird ein Download angeboten; wo die Datei landet, hängt vom Browser ab (meist „Downloads“, am iPhone in „Dateien“).
- Für ein **Alpha-Overlay** den Export am Rechner machen (dort läuft der WebCodecs-Export mit Transparenz).

### 8.4 Zum Startbildschirm (optional)

Die App bringt ein Manifest und Icons mit:

- **Chrome/Android:** ⋮ → „Zum Startbildschirm hinzufügen“ / „App installieren“.
- **Safari/iOS:** Teilen → „Zum Home-Bildschirm“.

Danach startet die App im Vollbild ohne Browserleisten. Sie braucht weiterhin den laufenden Server im WLAN – ein Offline-Betrieb ist nicht eingebaut (kein Service Worker).

## 9. Datenschutz

- Fotos und Videos bleiben auf dem Rechner. Es gibt keinen Upload, kein Konto, keine Analyse.
- Der Browser-Test prüft bei jedem Lauf, dass keine Anfrage an eine fremde Adresse geht.
- Externe Links im Lizenzdialog öffnen sich nur auf Klick.
- Der Server ist standardmäßig nur über `127.0.0.1` erreichbar. Im LAN-Modus (`Handy.cmd`) kann ihn jedes Gerät im gleichen WLAN lesen (nur GET/HEAD, nur Dateien aus `dist/`), solange das Fenster offen ist. Es werden keine Daten an Dritte gesendet, und Fotos werden nicht auf den Server hochgeladen.

## 10. Weiterlesen

- [README.md](../README.md) – Kurzüberblick und Schnellstart
- [ARCHITEKTUR.md](ARCHITEKTUR.md) – Aufbau und Algorithmen
- [EXPORT.md](EXPORT.md) – Export im Detail
- [ENTWICKLUNG.md](ENTWICKLUNG.md) – Bauen, testen, erweitern
- [LIZENZEN.md](LIZENZEN.md) – Lizenzen und Drittenhinweise
- [TESTBERICHT.md](TESTBERICHT.md) – alle Testergebnisse
- [REVIEW.md](REVIEW.md) – Prüfbericht und Maßnahmen

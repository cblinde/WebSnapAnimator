# Dokumentation – Polaroid Flythrough v0.2.0

Hier liegt die ausführliche Dokumentation. Jede Seite beantwortet eine andere Frage.

| Dokument | Für wen | Beantwortet |
| --- | --- | --- |
| [README.md](../README.md) | alle | Was ist die App, was kann sie, wie starte ich sie in 2 Minuten? |
| [BENUTZERHANDBUCH.md](BENUTZERHANDBUCH.md) | Anwender | Oberfläche, jeder Regler mit Bereich und Standardwert, Export, Tastatur, Rezepte, Problemlösungen |
| [ARCHITEKTUR.md](ARCHITEKTUR.md) | Entwickler | Module, Datenfluss, Zustand, Algorithmen (Layout, Kamera, Rahmen, Atlas, Szene), Speicherverwaltung, Erweiterungspunkte |
| [EXPORT.md](EXPORT.md) | Anwender & Entwickler | Export-Engines, Profile, Alpha-Entscheidung, Codec-Prüfung, Bitrate, Fortschritt/Abbruch, Browser-Kompatibilität, geprüfte Ergebnisse |
| [ENTWICKLUNG.md](ENTWICKLUNG.md) | Entwickler | Voraussetzungen, Skripte, Konventionen, Änderungsablauf, Tests, Debuggen, Release-Zip, Server |
| [LIZENZEN.md](LIZENZEN.md) | alle | Lizenzen der App und der Bibliotheken, Pflichten und ihre Erfüllung, wo alles hinterlegt ist, Lizenz ändern |
| [REVIEW.md](REVIEW.md) | Projektverantwortliche | Ergebnis der unabhängigen Prüfung, behobene Befunde, offene Entwurfsschulden |
| [TESTBERICHT.md](TESTBERICHT.md) | alle | Umgebung, alle Unit- und Browser-Tests, ffprobe-Messwerte, Lastfall 217 Fotos, Zip-Prüfung, Grenzen |

## Auf einen Blick

- Version 0.2.0 (Release-Datei `release/Polaroid-Flythrough-0.2.zip`)
- Lizenz: MIT; Laufzeit-Bibliotheken: three.js (MIT), mediabunny (MPL-2.0) – siehe [LIZENZEN.md](LIZENZEN.md)
- Voraussetzungen: Node.js ≥ 20, aktueller Browser (getestet: Chrome 159)
- Start: `Polaroid-Flythrough.cmd` doppelklicken (baut nur, wenn nötig) → `http://127.0.0.1:5173/`
- Handy: `Handy.cmd` doppelklicken → `Handy: http://<IP>:5173/` im gleichen WLAN öffnen ([Handbuch, Kapitel 8](BENUTZERHANDBUCH.md#8-am-handy))
- Tests: 53/53 Unit-Tests, 37/37 Browser-Tests (inkl. LAN-Modus, Handy-Kontext 390×844, Langexport/Tab-Hinweis, Geschwindigkeit, Hintergrund/Parallax)
- Alles läuft lokal im Browser: keine Uploads, keine externen Dateien zur Laufzeit

## Wo finde ich was im Projekt?

| Ich möchte … | Datei / Ort |
| --- | --- |
| die App starten | `Polaroid-Flythrough.cmd`, `Start.cmd` |
| die App am Handy öffnen | `Handy.cmd`, [BENUTZERHANDBUCH.md](BENUTZERHANDBUCH.md), Kapitel 8 |
| neu installieren oder bauen | `Install.cmd`, `npm run build` |
| einen Regler erklären | [BENUTZERHANDBUCH.md](BENUTZERHANDBUCH.md), Abschnitt 4 |
| wissen, warum ein Export opak ist | [EXPORT.md](EXPORT.md), Abschnitt 4 |
| den Code verstehen | [ARCHITEKTUR.md](ARCHITEKTUR.md), `src/` |
| etwas ändern und testen | [ENTWICKLUNG.md](ENTWICKLUNG.md), Abschnitte 5–8 |
| die Lizenzen prüfen | `LICENSE`, `THIRD_PARTY_NOTICES.md`, `licenses/`, [LIZENZEN.md](LIZENZEN.md) |
| Testergebnisse sehen | [TESTBERICHT.md](TESTBERICHT.md), `tests/e2e/artifacts/report.json` |
| eine neue Release-Zip bauen | `npm run release` |

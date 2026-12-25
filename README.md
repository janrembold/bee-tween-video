# Bee Tween – Lyric Video Studio

Lokales Studio für ruhige, cineastische Lyric Videos. Läuft komplett auf deinem Mac und braucht kein Konto, keine Cloud, keine Datenbank, kein Docker und keine bezahlten APIs. Nach der Einrichtung (und dem einmaligen Laden der Modelle) arbeitet es offline.

- **Next.js 16** Studio-Oberfläche auf `http://127.0.0.1:3210` (nur localhost)
- **Remotion 4** für Vorschau (Player) und Render (VideoToolbox auf macOS)
- **Worker** als eigener Prozess: Render-Warteschlange, Audioanalyse, Transkription, Batch
- **Python (optional, über uv)**: mlx-whisper, Gesangstrennung (audio-separator), Beats (librosa)

Das Original-Audio wird nie verändert, nicht normalisiert und landet bitgenau bzw. einmalig verlustfrei/hochwertig kodiert im Video. Liedtexte werden nie still verändert: Mode A übernimmt deinen Text exakt und nutzt die Spracherkennung nur für Zeiten.

---

## Voraussetzungen

| | Version | Installation (macOS) |
|---|---|---|
| macOS auf Apple Silicon | empfohlen (Intel/Linux funktionieren ohne MLX) | |
| Node.js | 22 oder neuer | `brew install node` |
| pnpm | 10 | `corepack enable` |
| FFmpeg + ffprobe | aktuell | `brew install ffmpeg` |
| uv (für Python-Analyse, empfohlen auf Apple Silicon) | aktuell | `brew install uv` |
| CMake (nur ohne uv bzw. auf Intel/Linux, für whisper.cpp) | aktuell | `brew install cmake` |

## Installation

```bash
pnpm setup                   # Abhängigkeiten, Fonts, Remotion-Browser, Python-Analyse (falls uv vorhanden)
pnpm setup -- --separation   # zusätzlich Gesangstrennung (lädt PyTorch, ca. 1–2 GB)
pnpm setup -- --skip-python  # ohne Python
pnpm setup:python            # Python-Teil später nachholen
```

`pnpm setup` lädt den Remotion-Browser (Chrome Headless Shell) einmalig herunter. Wer schon einen Chrome hat, kann stattdessen `BEE_BROWSER_EXECUTABLE=/Pfad/zu/chrome` setzen.

## Starten

```bash
pnpm dev      # Entwicklung: Studio + Worker mit Neustart bei Änderungen
pnpm build    # Studio für den Produktivbetrieb bauen
pnpm start    # Studio + Worker starten (baut bei Bedarf)
```

Dann `http://127.0.0.1:3210` öffnen. Studio und Worker sind getrennte Prozesse: Renders und Analysen laufen weiter, wenn der Browser zu ist.

### Weitere Befehle

| Befehl | Zweck |
|---|---|
| `pnpm test` | Unit- und Integrationstests (Vitest), inkl. echtem Render auf synthetischen Medien |
| `pnpm test:python` | Tests der Python-Analyse |
| `pnpm e2e` | Playwright-Smoke-Test der gebauten App (`PLAYWRIGHT_CHROME=/Pfad/zu/chrome` nutzt einen vorhandenen Chrome) |
| `pnpm lint` / `pnpm typecheck` | ESLint / TypeScript |
| `pnpm render <slug> [--profile youtube-4k] [--from 30 --to 60] [--preview]` | Render ohne Oberfläche |
| `pnpm worker` | nur den Worker starten |
| `pnpm studio` | Remotion Studio mit Demo-Daten (zum Entwickeln der Vorlagen) |

## Arbeitsablauf

1. **Quick Create**: Song (WAV, FLAC, MP3, M4A, AAC, AIFF), Coverbild und optional `lyrics.txt` auf die Startseite ziehen. Titel, Künstler, Album und eingebettetes Cover kommen aus den Tags. Die Audioanalyse (Wellenform, Lautheit, Gesangsbereiche, BPM) startet automatisch, bei vorhandenem Text auch die Synchronisation.
2. **Lyrics**: Text einfügen (Abschnitte mit `[Verse]`, `[Chorus]` …) oder SRT/LRC/VTT/JSON importieren.
3. **Synchronisieren**
   - **Mode A – Automatisch synchronisieren**: Dein Text ist die Wahrheit. Whisper erkennt lokal Wörter mit Zeitstempeln, ein Sequenzabgleich (Needleman-Wunsch mit Ähnlichkeit aus Schreibweise und Lautung) überträgt die Zeiten auf deine Wörter. Nicht gefundene Wörter werden interpoliert und markiert, unsichere Zeilen landen in „prüfen“. Als „geprüft“ markierte Zeilen bleiben unangetastet.
   - **Mode B – Transkribieren**: wenn es keinen Text gibt. Ersetzt die Zeilen (mit Bestätigung, Rückgängig bleibt möglich).
   - **Tap-Sync**: Song abspielen und bei jedem Zeilenanfang Enter drücken.
   - **Gesangstrennung** (optional): nur für die Analyse; hilft vor allem, Gesangsbereiche zu finden.
4. **Feinschliff** in der Timeline: Zeilen verschieben, Anfang/Ende ziehen, Wortgrenzen ziehen, Einrasten an Playhead oder Beats, Loop über Auswahl.
5. **Design**: Vorlage wählen, im Inspector anpassen, als Preset sichern. Mit **Vergleich** (Symbol neben dem Loop-Knopf unter der Vorschau) läuft eine zweite Vorlage oder ein Preset synchron neben dem aktuellen Design; „Übernehmen“ setzt es mit einem Klick (Rückgängig mit ⌘Z).
6. **Export**: Profile wählen, Prüfung ansehen (Fehler blockieren, Hinweise nicht), rendern. Videos landen in `<Projekt>/exports/`.

### Für YouTube

- **Thumbnail**: Im Export-Dialog „YouTube-Thumbnail 1280×720“: großer Titel in der Schrift der Vorlage, Künstlername darüber, auf dem Hintergrund an einem frei wählbaren Zeitpunkt. Als JPG unter `exports/thumbnails/`.
- **Untertitel und Kapitel**: Das YouTube-Paket im Export-Dialog zeigt Kapitel aus den Abschnitten ([Verse], [Chorus] …) nach YouTubes Regeln (erstes Kapitel bei 0:00, mindestens drei, jedes mindestens 10 s), kopiert eine fertige Beschreibung und lädt eine .srt, die genau zum Video passt (inkl. globalem Offset). Bei jedem vollständigen Render liegen `.srt` und `- YouTube.txt` zusätzlich neben dem Video.
- **Lautheits-Check**: Die Audioanalyse misst die integrierte Lautheit (EBU R128) und den True Peak. Liegt der Song über −14 LUFS, warnt die Prüfung, um wie viel YouTube ihn leiser abspielt. Es wird nur gemessen, das Audio bleibt unverändert.

### Timeline und Bewegung

- **Lautheitskurve**: über der Waveform (Knopf „Lautheit“). Laute Stellen wie der Refrain sind auf einen Blick erkennbar, gut zum Setzen von Abschnitts-Hintergründen.
- **An Musik koppeln** (Inspector → Hintergrund, bei neuen Projekten an): Ken-Burns-Weg skaliert leicht mit dem Tempo, Refrains ([Chorus], [Hook]) bekommen etwas mehr Weite (sanftes Heranfahren, hellere Vignette), Überblendungen dauern ganze Beats. Alles wird aus der Zeit berechnet, Vorschau und Render sind identisch. Ohne erkanntes Tempo wird mit 120 BPM gerechnet.

### Tastenkürzel

| Taste | Funktion |
|---|---|
| Space | Play/Pause |
| ← / → (Shift) | 100 ms (1 s) springen |
| Alt+← / Alt+→ (Shift) | Auswahl um 10 ms (100 ms) verschieben |
| ↑ / ↓ | vorherige/nächste Zeile auswählen |
| Enter | Start der ausgewählten bzw. nächsten ungetimten Zeile auf den Playhead setzen |
| S | Zeile am Playhead teilen |
| M | Auswahl mit nächster Zeile zusammenführen |
| L | Loop über Auswahl |
| + / − | Timeline zoomen |
| Esc | Auswahl aufheben |
| ⌘S | Speichern mit Versionsstand |
| ⌘Z / ⇧⌘Z | Rückgängig / Wiederholen |
| Tap-Sync: Enter, ⌫, Esc | Zeile beginnt, letzten Tap zurück, fertig |

Shift+Ziehen im Zeitlineal setzt einen Loop-Bereich. In Textfeldern gelten die normalen Tasten des Feldes.

## Vorlagen

| Vorlage | Charakter |
|---|---|
| **Cinematic Soul** (Standard) | Atmosphärisches Bild, langsamer Ken Burns, Cormorant Garamond in Warmweiß, weiche Schatten, Filmkorn |
| Modern Neo Soul | Editoriales Layout, DM Sans, warme Akzentlinie, seitliche Bewegung |
| Minimal Poetry | Große kursive Playfair Display, entsättigt, kaum Bewegung |
| Word Highlight | Ganze Zeile, das gesungene Wort wird dezent hervorgehoben (braucht Wortzeiten) |
| Still Cover | Cover, unscharfer Hintergrund, Titel/Künstler, optionaler Visualizer |
| Stream Lounge | Look wie ein Musik-Livestream: Bild formatfüllend, links Songtitel, Lyrics und schmales Frequenzband, weiche Abdunklung dahinter, optional Schnee. In langen Pausen steht statt der Lyrics der Künstlername |

Alle Animationen sind rein bildbasiert (aus der Framenummer berechnet) und damit deterministisch. Zufall (Korn, Partikel) nutzt feste Seeds.

## Render-Profile

| Profil | Format | Video | Audio |
|---|---|---|---|
| YouTube Full HD | 1920×1080, 30 fps, H.264 | 12 Mbit/s | Original |
| YouTube 4K | 3840×2160, 30 fps, H.264 | 45 Mbit/s | Original |
| Vertical | 1080×1920 (Shorts/Reels/TikTok) | 12 Mbit/s | Original |
| Square | 1080×1080 | 10 Mbit/s | Original |
| ProRes Master | 1920×1080 ProRes 422 HQ | – | PCM 24 bit |

Audio: Remotion rendert stumm, danach legt FFmpeg das Original-Audio an. AAC-Quellen werden unverändert kopiert (bei ganzen Songs), alles andere wird genau einmal als AAC 320 kbit/s, 48 kHz kodiert, für ProRes als PCM. Keine Normalisierung, keine Lautheitsanpassung.

Auf macOS nutzt der Render VideoToolbox (Hardware-Encoder), falls möglich, und fällt sonst auf Software zurück. Dateinamen: `Bee Tween - <Titel> (Official Lyric Video).mp4`, mit `[4K]`, `[Vertical]`, `[Square]` usw.

## Batch-Modus

Ordnerstruktur im Datenordner:

```
~/BeeTween/input/
  Ten Days To Live/
    song.wav
    cover.jpg
    lyrics.txt        (optional)
```

„Batch starten“ auf der Startseite verarbeitet jeden neuen Unterordner: Projekt anlegen, Analyse, Synchronisation (Mode A mit Text, sonst Mode B), letztes Design bzw. Preset, Vorschau-Render, Prüfung. Bearbeitete Ordner bekommen eine Markierungsdatei und werden nicht doppelt importiert. Finale Renders und Veröffentlichung bleiben deine Entscheidung; es wird nichts automatisch hochgeladen.

## Daten und Speicher

Datenordner: `~/BeeTween` (änderbar mit `BEE_DATA_DIR`).

```
~/BeeTween/
  projects/<slug>/
    project.json          aktueller Stand (atomar geschrieben)
    assets/audio|images|video|fonts/   Originale, unverändert
    lyrics/               aligned.json, lyrics.srt/.lrc/.vtt (automatisch aktuell)
    analysis/             Wellenform, Gesangsbereiche, Beats, Transkript
    cache/                Vorschau-Renders, Arbeitskopien (löschbar)
    exports/              fertige Videos und Thumbnails
    .history/             Versionsstände (⌘S)
  jobs/                   Warteschlange (eine JSON-Datei pro Auftrag)
  presets/                Design-Presets
  cache/                  Modelle (whisper.cpp), Gesangsspuren, Remotion-Bundle
  input/                  Batch-Eingang
```

Autosave speichert 1,2 s nach der letzten Änderung. Jeder Schreibvorgang geht über eine temporäre Datei mit fsync und Umbenennen, damit ein Absturz nie eine halbe `project.json` hinterlässt.

Ungefährer Platzbedarf:

| | Größe |
|---|---|
| App mit Abhängigkeiten | ca. 1,5 GB |
| Remotion-Browser | ca. 100–150 MB |
| Whisper large-v3-turbo (MLX oder whisper.cpp) | ca. 1,6 GB |
| Gesangstrennung (PyTorch + Modell) | ca. 1,5–2,5 GB |
| 4-Minuten-Video: Full HD / 4K / ProRes | ca. 360 MB / 1,4 GB / 4–5 GB |

Modelle werden beim ersten Gebrauch geladen (mlx-whisper von Hugging Face, whisper.cpp-Modelle über `@remotion/install-whisper-cpp`, Trennmodell über audio-separator) und danach offline genutzt.

## Lyrics-Formate

| Format | Import | Export | Was verloren geht |
|---|---|---|---|
| JSON (`bee-tween-lyrics`) | ✓ | ✓ | nichts (Wortzeiten, Abschnitte, Status) |
| Enhanced LRC | ✓ | ✓ | Zeilenende, Abschnitte, Prüfstatus |
| LRC | ✓ | ✓ | Wortzeiten, Zeilenende, Abschnitte |
| SRT / WebVTT | ✓ | ✓ | Wortzeiten, Abschnitte |
| TXT | ✓ | ✓ | alle Zeiten |

## Fehlerbehebung

- **„FFmpeg fehlt“**: `brew install ffmpeg`, oder `FFMPEG_PATH` / `FFPROBE_PATH` setzen.
- **Render startet nicht / Browser fehlt**: `pnpm setup` erneut ausführen oder `BEE_BROWSER_EXECUTABLE` setzen.
- **Aufträge bleiben auf „wartet“**: Läuft der Worker? `pnpm start` bzw. `pnpm dev` startet ihn mit; einzeln mit `pnpm worker`.
- **Transkription schlägt fehl**: Beim ersten Mal wird ein Modell geladen, das braucht Internet. Auf Intel-Macs, Linux und ohne eingerichtete Python-Analyse wird whisper.cpp genutzt (kompiliert beim ersten Gebrauch, braucht git, CMake und Xcode Command Line Tools bzw. einen C-Compiler). Fehlt etwas davon, nennt der Auftrag es; eine abgebrochene Installation wird beim nächsten Versuch repariert.
- **Gesangstrennung nicht verfügbar**: `pnpm setup:python -- --separation`.
- **Text passt nicht ins Bild**: Die Prüfung im Export-Dialog meldet Zeilen, die verkleinert wurden oder überlaufen. Mindestgröße, maximale Breite oder Zeilenzahl im Inspector anpassen oder die Zeile teilen (S).
- **Lyrics wirken zu früh/spät**: Globaler Offset und Vorlauf unter Inspector → Layout → Timing. Ändert nur das Rendern, nicht die gespeicherten Zeiten.
- **Projekt aus älterer Version**: wird beim Öffnen migriert; die alte Datei bleibt als `project.json.v<N>.bak` liegen.
- **Speicher knapp**: Medien → „Cache leeren“ entfernt Vorschauen und Arbeitskopien eines Projekts.

## Lizenzen

- **Remotion** hat eine eigene Lizenz: kostenlos für Einzelpersonen und Firmen mit bis zu drei Personen, darüber ist eine Company License nötig. Siehe remotion.dev/license.
- **Fonts**: Cormorant Garamond, Literata, Playfair Display, Lora, Bodoni Moda, Inter, Manrope, DM Sans, Montserrat, Outfit, alle unter der SIL Open Font License 1.1 (Lizenztext liegt neben jeder Schrift). Eigene Fonts nur verwenden, wenn ihre Lizenz Videos erlaubt.
- **Whisper-Modelle** (OpenAI): MIT. **mlx-whisper**, **whisper.cpp**: MIT.
- **audio-separator**: MIT. Die einzelnen Trennmodelle haben eigene Bedingungen, bitte vor kommerzieller Nutzung prüfen. MMS-Modelle (CC-BY-NC) werden bewusst nicht verwendet.
- **librosa**: ISC.

## Architektur

```
apps/web          Next.js Studio (App Router, API-Routen, nur 127.0.0.1)
apps/worker       Job-Worker: Render, Thumbnail, Audioanalyse, Transkription/Abgleich, Batch
packages/core     Schema (Zod), Zeiten, Formate, Abgleich, Prüfung, Vorlagen-Standards
packages/layout   Zeilenumbruch und Schriftgrößen (gleicher Code in Vorschau und Render)
packages/compositions  Remotion-Komposition und Vorlagen
packages/server   Dateisystem, Projekte, Jobs, Medienanalyse (FFmpeg)
analysis/         Python-CLI (uv): beats, transcribe, separate
```

Die Kommunikation zwischen Studio und Worker läuft nur über Dateien im Datenordner (Jobs als JSON, Abbruch über eine Markierungsdatei). Fortschritt kommt per Server-Sent Events in die Oberfläche.

# Bee Tween Lyric Videos

Macht aus einem Song, einem Bild und den Lyrics ein Video in Full HD. Läuft komplett auf deinem Mac, ohne Konto und ohne Cloud.

Das Video zeigt immer dasselbe: das Bild formatfüllend, oben links Songtitel, Artist und Frequenzband, unten in der Mitte die gesungene Zeile, darüber und darunter halb transparent die vorige und die nächste. Schrift ist Lora, sie kommt als Paket über pnpm mit. Es gibt nichts einzustellen.

## Einrichten

```bash
brew install node ffmpeg uv
corepack enable
pnpm setup
```

## Starten

```bash
pnpm start
```

Dann http://127.0.0.1:3210 öffnen. Nach einem `git pull` reicht ebenfalls `pnpm start`, Pakete und App werden dabei von selbst aktualisiert.

## Benutzen

1. Song (WAV, FLAC, MP3, M4A, AAC, AIFF) und Bild auf die Startseite ziehen.
2. Lyrics einfügen und „Lyrics synchronisieren“ drücken. Beim ersten Mal wird das Whisper-Modell geladen (ca. 1,6 GB). Ohne Text schreibt die App mit, was sie hört. Dateien mit Zeiten (`.lrc`, `.srt`, `.vtt`) werden direkt übernommen.
3. „Video erstellen“. Das fertige Video lässt sich dort herunterladen und liegt in `~/BeeTween/projects/<Song>/exports/`.

Kommt eine Zeile zu früh oder zu spät: abspielen und „Jetzt“ neben der Zeile drücken, wenn sie gesungen wird. Titel und Artist lassen sich direkt auf der Seite ändern.

Quadratische Bilder werden oben und unten beschnitten, weil das Bild das ganze Video füllt. Am besten passt ein Bild im Format 16:9 ohne Schrift.

## Daten

Alles liegt in `~/BeeTween` (änderbar mit `BEE_DATA_DIR`). Songs aus der alten Studio-Version werden beim Öffnen übernommen, die alte Datei bleibt als `project.json.v1.bak` daneben liegen. Gelöschte Songs landen in `projects/.trash`.

## Entwickeln

| Ordner | Inhalt |
|---|---|
| `packages/core` | Song-Format, Lyrics lesen, Zeiten zuordnen, Bewegung der Zeilen |
| `packages/compositions` | das Video (Remotion) |
| `packages/server` | Songs, Dateien und Aufträge auf der Festplatte |
| `apps/web` | Oberfläche (Next.js) |
| `apps/worker` | Synchronisierung und Export |
| `analysis` | Spracherkennung mit mlx-whisper (Python, nur Apple-Chip) |

`pnpm dev`, `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm e2e`

**Zeiten der Lyrics:** Whisper lässt das erste Wort nach einer Pause schon am Ende des vorigen Worts beginnen, oft zwei Sekunden zu früh. Das Wortende stimmt dagegen. Deshalb rechnet `wordOnset` in `packages/core/src/align.ts` den Anfang vom Ende her zurück.

## Lizenzen

Remotion ist für Einzelpersonen und Firmen bis drei Personen kostenlos (remotion.dev/license). Lora: SIL Open Font License 1.1. Whisper und mlx-whisper: MIT.

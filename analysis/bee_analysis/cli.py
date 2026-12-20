"""Command line entry point for the Node worker.

Every command prints JSON lines to stdout:
  {"progress": 0.4, "message": "..."}   progress between 0 and 1
  {"log": "..."}                        free text for the job log
  {"result": {...}}                     exactly once, at the end

The original audio file is only ever read. Outputs go to the paths given on the command line.
Run with `python -I cli.py ...` (isolated mode), so the script directory is added explicitly below.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from bee_analysis.emit import emit, log, progress  # noqa: E402


def cmd_beats(args: argparse.Namespace) -> None:
    from bee_analysis.beats import detect_beats

    progress(0.05, "Audio laden")
    result = detect_beats(args.audio, on_progress=progress)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(out.suffix + ".tmp")
    tmp.write_text(json.dumps(result))
    os.replace(tmp, out)
    emit({"result": {"bpm": result["bpm"], "beats": len(result["beatsMs"]), "path": str(out)}})


def cmd_transcribe(args: argparse.Namespace) -> None:
    from bee_analysis.transcribe import transcribe_mlx

    words = transcribe_mlx(args.audio, model=args.model, language=args.language, on_progress=progress, on_log=log)
    emit({"result": {"words": words}})


def cmd_separate(args: argparse.Namespace) -> None:
    from bee_analysis.separate import separate_vocals

    paths = separate_vocals(args.audio, args.out_dir, model=args.model, model_dir=args.model_dir, on_progress=progress, on_log=log)
    emit({"result": paths})


def cmd_check(_args: argparse.Namespace) -> None:
    """Reports which optional features are installed."""
    import importlib.util

    features = {name: importlib.util.find_spec(mod) is not None for name, mod in [("librosa", "librosa"), ("mlx_whisper", "mlx_whisper"), ("audio_separator", "audio_separator")]}
    emit({"result": {"python": sys.version.split()[0], **features}})


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="bee-analysis")
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("beats", help="Tempo and beat positions (librosa)")
    p.add_argument("--audio", required=True)
    p.add_argument("--out", required=True)
    p.set_defaults(func=cmd_beats)

    p = sub.add_parser("transcribe", help="Word-level transcription with mlx-whisper (Apple Silicon)")
    p.add_argument("--audio", required=True)
    p.add_argument("--model", default="large-v3-turbo")
    p.add_argument("--language", default="en")
    p.set_defaults(func=cmd_transcribe)

    p = sub.add_parser("separate", help="Vocal separation with audio-separator")
    p.add_argument("--audio", required=True)
    p.add_argument("--out-dir", required=True)
    p.add_argument("--model", default=None)
    p.add_argument("--model-dir", default=None)
    p.set_defaults(func=cmd_separate)

    p = sub.add_parser("check", help="List installed optional features")
    p.set_defaults(func=cmd_check)

    args = parser.parse_args(argv)
    try:
        args.func(args)
    except Exception as exc:  # reported to the worker, which fails the job with this message
        print(f"{type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

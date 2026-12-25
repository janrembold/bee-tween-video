"""Word times from mlx-whisper (runs locally on Apple Silicon).

Usage: python -I transcribe.py AUDIO.wav OUT.json MODEL LANGUAGE|auto
"""

import json
import sys

import mlx_whisper


def main(audio: str, out: str, model: str, language: str) -> None:
    result = mlx_whisper.transcribe(
        audio,
        path_or_hf_repo=f"mlx-community/whisper-{model}",
        word_timestamps=True,
        language=None if language == "auto" else language,
        # Lyrics repeat a lot; conditioning on previous text makes whisper loop on choruses.
        condition_on_previous_text=False,
    )
    words = [
        {"text": w["word"].strip(), "startMs": round(float(w["start"]) * 1000), "endMs": round(float(w["end"]) * 1000)}
        for segment in result["segments"]
        for w in segment.get("words", [])
        if w["word"].strip()
    ]
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"words": words}, f, ensure_ascii=False)


if __name__ == "__main__":
    main(*sys.argv[1:])

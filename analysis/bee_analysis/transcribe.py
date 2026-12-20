"""Word-level transcription with mlx-whisper (runs locally on Apple Silicon).

The transcript is only used to find timing. Lyric words are never replaced by recognised words.
"""

from __future__ import annotations

from typing import Callable

# Short model names used in the app -> pre-converted MLX models on Hugging Face (downloaded once, then cached).
MLX_MODELS = {
    "tiny": "mlx-community/whisper-tiny",
    "base": "mlx-community/whisper-base-mlx",
    "small": "mlx-community/whisper-small-mlx",
    "medium": "mlx-community/whisper-medium-mlx",
    "large-v3": "mlx-community/whisper-large-v3-mlx",
    "large-v3-turbo": "mlx-community/whisper-large-v3-turbo",
}


def words_from_result(result: dict) -> list[dict]:
    """Flattens mlx-whisper segments into {text, startMs, endMs, probability} words."""
    words: list[dict] = []
    for seg in result.get("segments", []):
        for w in seg.get("words", []) or []:
            text = str(w.get("word", "")).strip()
            if not text:
                continue
            start = float(w.get("start", 0.0))
            end = float(w.get("end", start))
            item = {"text": text, "startMs": int(round(start * 1000)), "endMs": int(round(max(end, start) * 1000))}
            if w.get("probability") is not None:
                item["probability"] = round(float(w["probability"]), 4)
            words.append(item)
    return words


def transcribe_mlx(
    audio_path: str,
    model: str = "large-v3-turbo",
    language: str | None = "en",
    on_progress: Callable[[float, str | None], None] | None = None,
    on_log: Callable[[str], None] | None = None,
) -> list[dict]:
    try:
        import mlx_whisper
    except ImportError as exc:  # pragma: no cover - depends on platform
        raise RuntimeError("mlx-whisper ist nicht installiert (nur Apple Silicon). Setup: pnpm setup:python") from exc

    repo = MLX_MODELS.get(model, model)
    if on_log:
        on_log(f"mlx-whisper Modell: {repo}")
    if on_progress:
        on_progress(0.05, "Modell laden / transkribieren")
    result = mlx_whisper.transcribe(
        audio_path,
        path_or_hf_repo=repo,
        word_timestamps=True,
        language=language or None,
        # Lyrics repeat a lot; conditioning on previous text makes whisper loop on choruses.
        condition_on_previous_text=False,
        verbose=None,
    )
    if on_progress:
        on_progress(0.98, "Transkription fertig")
    return words_from_result(result)

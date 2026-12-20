"""Tempo and beat grid with librosa. Used for snapping in the timeline, never to change timing on its own."""

from __future__ import annotations

from typing import Callable

import numpy as np


def detect_beats(audio_path: str, on_progress: Callable[[float, str | None], None] | None = None) -> dict:
    import librosa

    y, sr = librosa.load(audio_path, sr=22050, mono=True)
    if on_progress:
        on_progress(0.4, "Beats erkennen")
    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr)
    beat_times = librosa.frames_to_time(beat_frames, sr=sr)
    bpm = float(np.atleast_1d(tempo)[0])
    if on_progress:
        on_progress(0.95, "Fertig")
    return {"bpm": round(bpm, 2), "beatsMs": [int(round(t * 1000)) for t in beat_times]}

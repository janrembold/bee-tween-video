"""Vocal separation with python-audio-separator. Output is used for analysis only."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Callable

DEFAULT_MODEL = "model_bs_roformer_ep_317_sdr_12.9755.ckpt"


def separate_vocals(
    audio_path: str,
    out_dir: str,
    model: str | None = None,
    model_dir: str | None = None,
    on_progress: Callable[[float, str | None], None] | None = None,
    on_log: Callable[[str], None] | None = None,
) -> dict:
    try:
        from audio_separator.separator import Separator
    except ImportError as exc:
        raise RuntimeError("audio-separator ist nicht installiert. Setup: pnpm setup:python -- --separation") from exc

    out = Path(out_dir)
    tmp = out.with_name(out.name + ".partial")
    tmp.mkdir(parents=True, exist_ok=True)
    kwargs = {"output_dir": str(tmp), "output_format": "WAV"}
    if model_dir:
        kwargs["model_file_dir"] = model_dir
    separator = Separator(**kwargs)
    name = model or DEFAULT_MODEL
    if on_log:
        on_log(f"Trennmodell: {name}")
    if on_progress:
        on_progress(0.05, "Trennmodell laden")
    separator.load_model(model_filename=name)
    if on_progress:
        on_progress(0.2, "Gesang wird getrennt")
    separator.separate(audio_path, {"Vocals": "vocals", "Instrumental": "instrumental"})
    vocals = tmp / "vocals.wav"
    if not vocals.exists():
        raise RuntimeError("Trennung lieferte keine Gesangsspur")
    # Publish the finished stems atomically so a cancelled run never leaves a half-written cache.
    if out.exists():
        for f in out.iterdir():
            f.unlink()
        out.rmdir()
    os.replace(tmp, out)
    if on_progress:
        on_progress(1.0, "Trennung fertig")
    return {"vocals": str(out / "vocals.wav"), "instrumental": str(out / "instrumental.wav")}

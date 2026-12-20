from __future__ import annotations

import json
import sys
from typing import Any


def emit(obj: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def progress(value: float, message: str | None = None) -> None:
    emit({"progress": max(0.0, min(1.0, float(value))), **({"message": message} if message else {})})


def log(text: str) -> None:
    emit({"log": text})

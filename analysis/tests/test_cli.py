import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from bee_analysis.transcribe import words_from_result  # noqa: E402


def run_cli(*args: str) -> list[dict]:
    out = subprocess.run([sys.executable, "-I", str(ROOT / "bee_analysis" / "cli.py"), *args], capture_output=True, text=True, check=True)
    return [json.loads(line) for line in out.stdout.splitlines() if line.strip()]


def test_words_from_result_flattens_segments():
    result = {"segments": [{"words": [{"word": " Hello", "start": 1.0, "end": 1.4, "probability": 0.9}, {"word": " ", "start": 1.4, "end": 1.5}]}]}
    assert words_from_result(result) == [{"text": "Hello", "startMs": 1000, "endMs": 1400, "probability": 0.9}]


def test_beats_on_click_track(tmp_path: Path):
    sr = 22050
    y = np.zeros(sr * 8, dtype=np.float32)
    for i in range(16):  # 120 BPM clicks
        s = int(i * 0.5 * sr)
        y[s : s + 200] = 0.8
    wav = tmp_path / "clicks.wav"
    sf.write(wav, y, sr)
    lines = run_cli("beats", "--audio", str(wav), "--out", str(tmp_path / "beats.json"))
    result = next(l["result"] for l in lines if "result" in l)
    assert 110 <= result["bpm"] <= 130
    data = json.loads((tmp_path / "beats.json").read_text())
    assert len(data["beatsMs"]) >= 10


def test_check_reports_features():
    lines = run_cli("check")
    result = next(l["result"] for l in lines if "result" in l)
    assert result["librosa"] is True

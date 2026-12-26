"""Speech to text on this computer with faster-whisper. No API key, audio stays local."""
import os
import threading

import numpy as np
from faster_whisper import WhisperModel

_model = None
_lock = threading.Lock()


def load():
    global _model
    if _model is None:  # first run downloads the model
        _model = WhisperModel(os.environ.get("WHISPER_MODEL", "base.en"), device="cpu", compute_type="int8")
    return _model


def transcribe(pcm: bytes) -> str:
    """pcm: 16 kHz, 16-bit, mono, little-endian."""
    audio = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0
    peak = float(np.abs(audio).max()) if audio.size else 0.0
    print(f"audio: {audio.size / 16000:.1f}s, peak level {peak:.2f}")
    if peak < 0.005:
        return ""
    audio = audio * min(0.9 / peak, 20.0)  # bring quiet recordings up
    with _lock:
        segments, _ = load().transcribe(audio, language="en", vad_filter=True)
        return " ".join(segment.text.strip() for segment in segments).strip()

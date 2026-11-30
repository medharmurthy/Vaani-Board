"""Loopback-only ASR service for the AI4Bharat IndicConformer model."""

from __future__ import annotations

import io
import os
import threading
import wave

import numpy as np
import torch
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from transformers import AutoModel

MODEL_ID = os.environ.get("INDIC_ASR_MODEL", "ai4bharat/indic-conformer-600m-multilingual")
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
SAMPLE_RATE = 16_000
MAX_SECONDS = 120
MAX_BYTES = 12_000_000
LANGUAGES = {"as", "bn", "brx", "doi", "gu", "hi", "kn", "kok", "ks", "mai", "ml", "mni", "mr", "ne", "or", "pa", "sa", "sat", "sd", "ta", "te", "ur"}

torch.set_num_threads(int(os.environ.get("INDIC_ASR_THREADS", min(8, os.cpu_count() or 4))))
model = AutoModel.from_pretrained(MODEL_ID, trust_remote_code=True).to(DEVICE)
model.eval()
inference_lock = threading.Lock()

app = FastAPI(title="Vaani Board IndicConformer ASR")


@app.get("/health")
def health() -> dict[str, object]:
    return {"ready": True, "model": MODEL_ID, "device": DEVICE, "languages": sorted(LANGUAGES)}


@app.post("/transcribe")
def transcribe(file: UploadFile = File(...), language: str = Form(...)) -> dict[str, str]:
    if language not in LANGUAGES:
        raise HTTPException(status_code=400, detail="Unsupported IndicConformer language code.")

    audio_bytes = file.file.read(MAX_BYTES + 1)
    if not audio_bytes or len(audio_bytes) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Audio file is empty or exceeds 12 MB.")

    try:
        with wave.open(io.BytesIO(audio_bytes), "rb") as wav:
            if wav.getnchannels() != 1 or wav.getsampwidth() != 2 or wav.getframerate() != SAMPLE_RATE:
                raise HTTPException(status_code=400, detail="Expected 16 kHz mono 16-bit PCM WAV audio.")
            frames = wav.getnframes()
            if frames / SAMPLE_RATE > MAX_SECONDS:
                raise HTTPException(status_code=413, detail="Audio must be at most two minutes.")
            samples = np.frombuffer(wav.readframes(frames), dtype="<i2").astype(np.float32) / 32768.0
    except (wave.Error, EOFError) as error:
        raise HTTPException(status_code=400, detail="Audio is not a valid PCM WAV file.") from error

    if samples.size < int(0.4 * SAMPLE_RATE):
        return {"text": "", "language": language}

    waveform = torch.from_numpy(samples.copy()).unsqueeze(0).to(DEVICE)
    try:
        with inference_lock, torch.inference_mode():
            result = model(waveform, language, "ctc")
    except Exception as error:
        raise HTTPException(status_code=500, detail="IndicConformer inference failed. Check the ASR server log.") from error

    if isinstance(result, (tuple, list)):
        result = result[0] if result else ""
    text = str(result).strip()
    return {"text": text, "language": language}

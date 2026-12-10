#!/usr/bin/env python3
"""OpenVoice v2 HTTP TTS & zero-shot voice cloning server (CPU-compatible)."""

import os
import re
import subprocess
import sys
import tempfile
import threading
import types
from pathlib import Path

import torch
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from huggingface_hub import snapshot_download
from melo.api import TTS as MeloTTS
from openvoice.api import ToneColorConverter
from pydantic import BaseModel

DATA_DIR = Path(os.environ.get("OPENVOICE_DATA_DIR", "/data"))
VOICES_DIR = DATA_DIR / "voices"
CKPT_DIR = DATA_DIR / "checkpoints_v2"
SAFE_NAME_RE = re.compile(r"^[a-zA-Z0-9_-]{1,40}$")

app = FastAPI(title="OpenVoice v2 Service")
_init_lock = threading.Lock()
_infer_lock = threading.Lock()
_converter: ToneColorConverter | None = None
_melo_tts: MeloTTS | None = None
_source_se: torch.Tensor | None = None
_speaker_id: int = 0


def ensure_models() -> tuple[ToneColorConverter, MeloTTS, torch.Tensor, int]:
    global _converter, _melo_tts, _source_se, _speaker_id
    if _converter is not None and _melo_tts is not None and _source_se is not None:
        return _converter, _melo_tts, _source_se, _speaker_id

    with _init_lock:
        if _converter is not None and _melo_tts is not None and _source_se is not None:
            return _converter, _melo_tts, _source_se, _speaker_id

        VOICES_DIR.mkdir(parents=True, exist_ok=True)
        CKPT_DIR.mkdir(parents=True, exist_ok=True)

        converter_ckpt = CKPT_DIR / "converter"
        if not (converter_ckpt / "checkpoint.pth").exists():
            print("Downloading OpenVoice v2 checkpoints from HuggingFace...", flush=True)
            snapshot_download(
                repo_id="myshell-ai/OpenVoiceV2",
                local_dir=str(CKPT_DIR),
            )

        converter = ToneColorConverter(str(converter_ckpt / "config.json"), device="cpu")
        converter.load_ckpt(str(converter_ckpt / "checkpoint.pth"))

        melo = MeloTTS(language="EN", device="cpu")
        speaker_ids = melo.hps.data.spk2id
        speaker_key = "EN-Default" if "EN-Default" in speaker_ids else next(iter(speaker_ids.keys()))
        speaker_id = speaker_ids[speaker_key]

        base_se_key = speaker_key.lower().replace("_", "-")
        ses_path = CKPT_DIR / "base_speakers" / "ses" / f"{base_se_key}.pth"
        if not ses_path.exists():
            ses_path = next((CKPT_DIR / "base_speakers" / "ses").glob("en*.pth"))
        source_se = torch.load(str(ses_path), map_location="cpu")

        _converter = converter
        _melo_tts = melo
        _source_se = source_se
        _speaker_id = speaker_id
        return _converter, _melo_tts, _source_se, _speaker_id


class SynthesizeRequest(BaseModel):
    text: str
    voice: str = ""
    speed: float = 1.0


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/voices")
def list_voices() -> list[str]:
    VOICES_DIR.mkdir(parents=True, exist_ok=True)
    return sorted(p.stem for p in VOICES_DIR.glob("*.pth"))


@app.post("/voices")
async def upload_voice(name: str = Form(...), file: UploadFile = File(...)) -> dict[str, str]:
    clean_name = re.sub(r"[^a-zA-Z0-9_-]", "_", name.strip())
    if not SAFE_NAME_RE.match(clean_name):
        raise HTTPException(status_code=400, detail="Invalid voice name")

    converter, _, _, _ = ensure_models()
    VOICES_DIR.mkdir(parents=True, exist_ok=True)

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Empty audio file")

    with tempfile.NamedTemporaryFile(suffix=".input", delete=False) as raw_tmp:
        raw_tmp.write(raw_bytes)
        raw_path = raw_tmp.name

    wav_path = VOICES_DIR / f"{clean_name}.wav"
    se_path = VOICES_DIR / f"{clean_name}.pth"

    try:
        subprocess.run(
            ["ffmpeg", "-y", "-i", raw_path, "-ac", "1", "-ar", "22050", str(wav_path)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        with _infer_lock:
            target_se = converter.extract_se([str(wav_path)])
            torch.save(target_se, str(se_path))
    except Exception as exc:
        wav_path.unlink(missing_ok=True)
        se_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=f"Could not extract voice embedding: {exc}") from exc
    finally:
        Path(raw_path).unlink(missing_ok=True)

    return {"name": clean_name, "status": "ready"}


@app.delete("/voices/{name}")
def delete_voice(name: str) -> dict[str, str]:
    if not SAFE_NAME_RE.match(name):
        raise HTTPException(status_code=400, detail="Invalid voice name")
    (VOICES_DIR / f"{name}.wav").unlink(missing_ok=True)
    (VOICES_DIR / f"{name}.pth").unlink(missing_ok=True)
    return {"deleted": name}


@app.post("/")
def synthesize(req: SynthesizeRequest) -> Response:
    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Missing 'text'")

    converter, melo, source_se, speaker_id = ensure_models()
    speed = max(0.5, min(2.0, req.speed or 1.0))

    se_path = VOICES_DIR / f"{req.voice.strip()}.pth" if req.voice else None
    if req.voice and (se_path is None or not se_path.exists()):
        raise HTTPException(status_code=404, detail=f"Custom voice '{req.voice}' not found")

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as base_tmp:
        base_path = base_tmp.name
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as out_tmp:
        out_path = out_tmp.name

    try:
        with _infer_lock:
            melo.tts_to_file(text, speaker_id, base_path, speed=speed)
            if se_path and se_path.exists():
                target_se = torch.load(str(se_path), map_location="cpu")
                converter.convert(
                    audio_src_path=base_path,
                    src_se=source_se,
                    tgt_se=target_se,
                    output_path=out_path,
                )
                wav_bytes = Path(out_path).read_bytes()
            else:
                wav_bytes = Path(base_path).read_bytes()

        return Response(content=wav_bytes, media_type="audio/wav")
    finally:
        Path(base_path).unlink(missing_ok=True)
        Path(out_path).unlink(missing_ok=True)

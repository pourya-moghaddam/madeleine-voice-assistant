#!/usr/bin/env python3
"""
Lightweight local wake-word listener using speech-band (300-3400Hz) adaptive VAD + whisper.cpp HTTP inference.
Emits JSON lines to stdout when the wake phrase (e.g. "yo madeleine") is detected.
"""

import argparse
import collections
import io
import json
import os
import re
import signal
import sys
import time
import wave

import numpy as np
import requests
import sounddevice as sd

SAMPLE_RATE = 16000
BLOCK_SAMPLES = 1600  # 100ms chunks
PRE_ROLL_BLOCKS = 6   # 600ms pre-roll buffer
CALIBRATION_BLOCKS = 5
MIN_START_RMS = 0.004
MIN_STOP_RMS = 0.003
START_MULTIPLIER = 1.6
STOP_MULTIPLIER = 1.25
SILENCE_TIMEOUT_SEC = 0.50
MIN_UTTERANCE_SEC = 0.30
MAX_UTTERANCE_SEC = 4.0
COOLDOWN_SEC = 2.5

# Precompute 300Hz-3400Hz speech-band mask for 1600-sample @ 16kHz rFFT
_FREQS = np.fft.rfftfreq(BLOCK_SAMPLES, d=1.0 / SAMPLE_RATE)
_SPEECH_MASK = (_FREQS >= 300.0) & (_FREQS <= 3400.0)


def _handle_term(_signum, _frame):
    os._exit(0)


signal.signal(signal.SIGTERM, _handle_term)
signal.signal(signal.SIGINT, _handle_term)


def speech_band_rms(block: np.ndarray) -> float:
    mono = block[:, 0] if block.ndim > 1 else block
    spec = np.fft.rfft(mono)
    band_power = np.sum(np.abs(spec[_SPEECH_MASK]) ** 2) * 2.0 / (len(mono) ** 2)
    return float(np.sqrt(max(0.0, band_power)))


def encode_wav(frames: list[np.ndarray]) -> bytes:
    audio = np.concatenate(frames, axis=0)
    pcm16 = (np.clip(audio, -1.0, 1.0) * 32767).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(pcm16.tobytes())
    return buf.getvalue()


def normalize(text: str) -> str:
    return re.sub(r"[^\w\s]", "", text.lower(), flags=re.UNICODE).replace("_", " ").strip()


def extract_wake_command(transcript: str, wake_phrase: str) -> tuple[bool, str]:
    norm_text = normalize(transcript)
    norm_phrase = normalize(wake_phrase)
    if not norm_phrase:
        return False, ""

    variants = {norm_phrase}
    if "madeleine" in norm_phrase:
        variants.add(norm_phrase.replace("madeleine", "madeline"))
        variants.add(norm_phrase.replace("madeleine", "madelyn"))

    for variant in variants:
        idx = norm_text.find(variant)
        if idx != -1:
            trailing = norm_text[idx + len(variant) :].strip()
            return True, trailing
    return False, ""


def transcribe(whisper_url: str, wav_bytes: bytes) -> str:
    resp = requests.post(
        whisper_url,
        files={"file": ("wake.wav", wav_bytes, "audio/wav")},
        data={"response_format": "json"},
        timeout=15,
    )
    resp.raise_for_status()
    return (resp.json().get("text") or "").strip()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--phrase", default="yo madeleine")
    parser.add_argument("--whisper-url", default="http://localhost:8081/inference")
    args = parser.parse_args()

    pre_roll: collections.deque[np.ndarray] = collections.deque(maxlen=PRE_ROLL_BLOCKS)
    utterance: list[np.ndarray] = []
    calibration_rms: list[float] = []
    noise_floor = 0.004
    calibrated = False
    in_speech = False
    last_voice_ts = 0.0
    speech_start_ts = 0.0
    cooldown_until = 0.0

    print(json.dumps({"event": "ready", "phrase": args.phrase}), flush=True)

    with sd.InputStream(samplerate=SAMPLE_RATE, channels=1, dtype="float32", blocksize=BLOCK_SAMPLES) as stream:
        while True:
            block, _ = stream.read(BLOCK_SAMPLES)
            now = time.monotonic()
            rms = speech_band_rms(block)

            if not calibrated:
                calibration_rms.append(rms)
                pre_roll.append(block.copy())
                if len(calibration_rms) >= CALIBRATION_BLOCKS:
                    noise_floor = max(0.001, min(0.04, float(np.median(calibration_rms))))
                    calibrated = True
                    print(
                        f"listening phrase={args.phrase!r} band_floor={noise_floor:.5f} "
                        f"start_thresh={max(MIN_START_RMS, noise_floor * START_MULTIPLIER):.5f}",
                        file=sys.stderr,
                        flush=True,
                    )
                continue

            if now < cooldown_until:
                pre_roll.clear()
                utterance.clear()
                in_speech = False
                continue

            start_thresh = max(MIN_START_RMS, noise_floor * START_MULTIPLIER)
            stop_thresh = max(MIN_STOP_RMS, noise_floor * STOP_MULTIPLIER)

            if not in_speech:
                if rms >= start_thresh:
                    in_speech = True
                    speech_start_ts = now
                    last_voice_ts = now
                    utterance = list(pre_roll)
                    utterance.append(block.copy())
                else:
                    noise_floor = max(0.001, min(0.04, 0.94 * noise_floor + 0.06 * rms))
                    pre_roll.append(block.copy())
            else:
                utterance.append(block.copy())
                if rms >= stop_thresh:
                    last_voice_ts = now
                if (now - last_voice_ts) >= SILENCE_TIMEOUT_SEC or (now - speech_start_ts) >= MAX_UTTERANCE_SEC:
                    in_speech = False
                    duration = len(utterance) * (BLOCK_SAMPLES / SAMPLE_RATE)
                    if duration >= MIN_UTTERANCE_SEC:
                        try:
                            wav_bytes = encode_wav(utterance)
                            transcript = transcribe(args.whisper_url, wav_bytes)
                            print(
                                f"heard={transcript!r} dur={duration:.2f}s floor={noise_floor:.5f}",
                                file=sys.stderr,
                                flush=True,
                            )
                            matched, command = extract_wake_command(transcript, args.phrase)
                            if matched:
                                print(
                                    json.dumps({"event": "wake", "transcript": transcript, "command": command}),
                                    flush=True,
                                )
                                cooldown_until = time.monotonic() + COOLDOWN_SEC
                        except Exception as exc:
                            print(f"wake transcribe error: {exc}", file=sys.stderr, flush=True)
                    utterance.clear()


if __name__ == "__main__":
    raise SystemExit(main())

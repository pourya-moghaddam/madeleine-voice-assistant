#!/usr/bin/env python3
"""
Lightweight Linux push-to-talk / hotkey voice client.
Records 16 kHz mono WAV audio, sends it to POST /api/voice, and plays Piper TTS audio.
"""

import argparse
import base64
import io
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import wave

import numpy as np
import requests
import sounddevice as sd


SAMPLE_RATE = 16000
CHANNELS = 1


def find_audio_player() -> list[str] | None:
    for cmd in ("pw-play", "paplay", "aplay"):
        path = shutil.which(cmd)
        if path:
            return [path]
    return None


def play_wav_bytes(wav_bytes: bytes) -> None:
    player = find_audio_player()
    if not player:
        print("[warn] No Linux audio player found (pw-play, paplay, aplay).", file=sys.stderr)
        return

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        tmp.write(wav_bytes)
        tmp_path = tmp.name

    try:
        subprocess.run([*player, tmp_path], check=False)
    finally:
        try:
            os.remove(tmp_path)
        except OSError:
            pass


def encode_wav(frames: list[np.ndarray], sample_rate: int = SAMPLE_RATE) -> bytes:
    audio = np.concatenate(frames, axis=0) if frames else np.zeros((0, CHANNELS), dtype=np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(CHANNELS)
        wf.setsampwidth(2)  # 16-bit PCM
        wf.setframerate(sample_rate)
        wf.writeframes(audio.tobytes())
    return buf.getvalue()


def record_until_enter() -> bytes:
    frames: list[np.ndarray] = []
    stop_event = threading.Event()

    def callback(indata, _frame_count, _time_info, status):
        if status:
            print(f"[audio] {status}", file=sys.stderr)
        if not stop_event.is_set():
            frames.append(indata.copy())

    with sd.InputStream(samplerate=SAMPLE_RATE, channels=CHANNELS, dtype="int16", callback=callback):
        input("Recording... press [Enter] to stop.")
        stop_event.set()

    return encode_wav(frames)


def record_fixed(seconds: float) -> bytes:
    print(f"Recording for {seconds:.1f}s...")
    audio = sd.rec(int(seconds * SAMPLE_RATE), samplerate=SAMPLE_RATE, channels=CHANNELS, dtype="int16")
    sd.wait()
    return encode_wav([audio])


def send_voice(server_url: str, wav_bytes: bytes, confirm_token: str | None = None) -> dict:
    url = f"{server_url.rstrip('/')}/api/voice"
    files = {"file": ("voice.wav", wav_bytes, "audio/wav")}
    data = {"confirmToken": confirm_token} if confirm_token else {}
    resp = requests.post(url, files=files, data=data, timeout=60)
    resp.raise_for_status()
    return resp.json()


def run_turn(server_url: str, seconds: float | None, confirm_token: str | None = None) -> str | None:
    wav_bytes = record_fixed(seconds) if seconds else record_until_enter()
    if len(wav_bytes) <= 44:
        print("No audio captured.")
        return None

    result = send_voice(server_url, wav_bytes, confirm_token=confirm_token)
    print(f"\nYou:       {result.get('transcript', '')}")
    if result.get("matchedRoutine"):
        print(f"Routine:   {result['matchedRoutine']} ({result.get('status')})")
    print(f"Assistant: {result.get('reply', '')}\n")

    audio_b64 = result.get("audioBase64")
    if audio_b64:
        play_wav_bytes(base64.b64decode(audio_b64))

    if result.get("requiresConfirmation") and result.get("confirmToken"):
        return result["confirmToken"]
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description="Linux Voice Assistant push-to-talk client")
    parser.add_argument("--server", default=os.environ.get("ASSISTANT_URL", "http://localhost:8080"))
    parser.add_argument("--seconds", type=float, default=None, help="Fixed recording duration (useful for global hotkeys)")
    parser.add_argument("--once", action="store_true", help="Record one turn and exit")
    args = parser.parse_args()

    confirm_token: str | None = None
    try:
        while True:
            if args.seconds is None and not args.once:
                input("Press [Enter] to start recording (Ctrl+C to quit)...")
            confirm_token = run_turn(args.server, args.seconds, confirm_token=confirm_token)
            if args.once and not confirm_token:
                break
    except KeyboardInterrupt:
        print("\nBye.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

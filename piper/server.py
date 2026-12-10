#!/usr/bin/env python3
"""HTTP wrapper around Piper TTS supporting dynamic voices and speech rate."""

import json
import os
import re
import subprocess
import tempfile
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DATA_DIR = os.environ.get("PIPER_DATA_DIR", "/data")
DEFAULT_VOICE = os.environ.get("PIPER_VOICE", "en_US-lessac-medium")
VOICE_PATTERN = re.compile(r"^([a-z]{2})_([A-Z]{2})-([a-zA-Z0-9_]+)-([a-z]+)$")
DOWNLOAD_LOCK = threading.Lock()


def resolve_voice_urls(voice: str) -> tuple[str, str]:
    match = VOICE_PATTERN.match(voice)
    if not match:
        raise ValueError(f"Invalid Piper voice format: {voice}")
    lang, region, speaker, quality = match.groups()
    base = f"https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/{lang}/{lang}_{region}/{speaker}/{quality}"
    return f"{base}/{voice}.onnx", f"{base}/{voice}.onnx.json"


def ensure_model(voice: str) -> str:
    os.makedirs(DATA_DIR, exist_ok=True)
    model_path = os.path.join(DATA_DIR, f"{voice}.onnx")
    config_path = os.path.join(DATA_DIR, f"{voice}.onnx.json")

    with DOWNLOAD_LOCK:
        onnx_url, json_url = resolve_voice_urls(voice)
        if not os.path.exists(model_path):
            print(f"Downloading {voice}.onnx...", flush=True)
            urllib.request.urlretrieve(onnx_url, model_path)
        if not os.path.exists(config_path):
            print(f"Downloading {voice}.onnx.json...", flush=True)
            urllib.request.urlretrieve(json_url, config_path)
    return model_path


def read_chunked_body(rfile) -> bytes:
    chunks = []
    while True:
        size_line = rfile.readline().strip()
        if not size_line:
            break
        chunk_size = int(size_line.split(b";", 1)[0], 16)
        if chunk_size == 0:
            rfile.readline()
            break
        chunks.append(rfile.read(chunk_size))
        rfile.read(2)
    return b"".join(chunks)


class PiperHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _read_body(self) -> bytes:
        transfer_encoding = (self.headers.get("Transfer-Encoding") or "").lower()
        if "chunked" in transfer_encoding:
            return read_chunked_body(self.rfile)
        length = int(self.headers.get("Content-Length", "0"))
        return self.rfile.read(length) if length > 0 else b""

    def do_POST(self) -> None:
        raw = self._read_body()
        try:
            payload = json.loads(raw.decode("utf-8")) if raw else {}
        except Exception:
            self.send_error(400, "Invalid JSON")
            return

        text = (payload.get("text") or "").strip()
        if not text:
            self.send_error(400, "Missing 'text'")
            return

        voice = (payload.get("voice") or DEFAULT_VOICE).strip()
        try:
            length_scale = float(payload.get("lengthScale", 1.0))
        except (TypeError, ValueError):
            length_scale = 1.0
        length_scale = max(0.5, min(2.0, length_scale))

        try:
            model_path = ensure_model(voice)
        except Exception as exc:
            self.send_error(400, f"Could not load voice '{voice}': {exc}")
            return

        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
            wav_path = tmp.name

        try:
            subprocess.run(
                [
                    "piper",
                    "--model",
                    model_path,
                    "--length_scale",
                    f"{length_scale:.2f}",
                    "--output_file",
                    wav_path,
                ],
                input=text.encode("utf-8"),
                check=True,
            )
            with open(wav_path, "rb") as f:
                wav_bytes = f.read()

            self.send_response(200)
            self.send_header("Content-Type", "audio/wav")
            self.send_header("Content-Length", str(len(wav_bytes)))
            self.end_headers()
            self.wfile.write(wav_bytes)
        except Exception as exc:
            self.send_error(500, f"Piper synthesis failed: {exc}")
        finally:
            try:
                os.remove(wav_path)
            except OSError:
                pass

    def do_GET(self) -> None:
        body = b'{"status":"ok"}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    ensure_model(DEFAULT_VOICE)
    port = int(os.environ.get("PORT", "5000"))
    print(f"Piper HTTP server listening on 0.0.0.0:{port}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", port), PiperHandler).serve_forever()

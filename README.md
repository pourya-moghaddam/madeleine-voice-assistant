# Madeleine — Modular Linux Voice Assistant

A modular, self-hosted Linux voice assistant and desktop companion powered by **Spring Boot 3.4 (Java 21)**, **MongoDB**, **React + Vite**, **Electron**, **whisper.cpp** (STT), **Piper** (fast local TTS), and **OpenVoice v2** (zero-shot voice cloning).

## Architecture

```text
[Electron Desktop / Floating Companion / Web UI / Linux Client]
   ──► POST /api/voice (.wav) or POST /api/chat/stream (SSE)
[Spring Boot Backend (:8080)]
   ├──► [whisper.cpp HTTP Server (:8081)] (Multilingual Audio → Text + Language)
   ├──► [AssistantBrainService]
   │       ├──► [LLM Providers] (Gemini, Ollama, Groq, OpenRouter, OpenCode Zen)
   │       ├──► [MongoDB (:27017)] (Routines, ChatSessions, ExecutionLogs 30d TTL, Settings)
   │       └──► [RoutineExecutorService] (SHELL, OPEN_URL, WAIT, SPEAK, HTTP, HOST_ACTION)
   └──► [Piper (:5000) / OpenVoice v2 (:5001)] (Sentence-by-Sentence Streaming TTS)
   ──► Audio + JSON / SSE Stream ──► [Real-Time Lip-Synced Avatar + Speakers]
```

## Key Features

- **5 Configurable LLM Providers**:
  - **Gemini (BYOK)**: Google AI Studio with structured JSON + SSE streaming.
  - **Ollama (Local Offline)**: 100% local inference on your Linux GPU/CPU.
  - **Groq (BYOK Fast Cloud)**: Ultra-fast OpenAI-compatible inference with permanent free tier.
  - **OpenRouter (BYOK Multi-Model)**: Access `openrouter/free` auto-router or any `:free` / paid model.
  - **OpenCode Zen (BYOK Cloud)**: Hosted gateway with rotating free models (e.g., `big-pickle`).
- **Streaming LLM + Sentence-by-Sentence TTS**: Replies stream token-by-token while the first sentence is synthesized and played immediately.
- **Multilingual Auto-Detect**: Powered by `whisper.cpp` (`ggml-small.bin` with `-l auto`) and language-aware Piper voice fallback, with an optional manual language override in **Settings**.
- **Character Studio & Voice Cloning**:
  - Choose from built-in characters or create custom personas with portrait upload, visual **mouth-position calibration**, custom system prompts, and **Character Pack (`.json`) Export/Import**.
  - Record a 5–10 second sample directly in the browser (or upload a WAV/audio clip) to clone any voice via **OpenVoice v2**.
- **Floating Desktop Companion (Electron)**:
  - Draggable, always-on-top frosted-glass **Mini Companion** overlay in the corner of your screen with live lip-sync, captioning, pin toggle, and auto-hide.
  - Background wake-word listener (`wake_listener.py`) with TTS echo guard, system tray controls, and global hotkeys (**`Ctrl + Shift + Space`** / **`Super + Space`**).
- **Polymorphic Routines & Execution Logs**:
  - Create routines with `SHELL`, `OPEN_URL`, `WAIT`, `SPEAK`, `HTTP`, and `HOST_ACTION` steps, named parameter extraction, and a confirmation gate for sensitive commands.
  - Infinite-scroll **Execution Logs** (`GET /api/logs/paged`) with metrics strip, search, status filters, and step-level stdout/stderr inspection.

## Quick Start (Docker Compose)

1. **Copy environment template**:
   ```bash
   cp .env.example .env
   ```
   Optionally add API keys in `.env`, or leave them blank and configure any provider in the **Settings → LLM & Provider** tab.

2. **Start the stack**:
   ```bash
   docker compose up -d --build
   ```

3. **Open the Web UI**:
   Visit [http://localhost:3000](http://localhost:3000) (or `http://localhost:8080`) to:
   - Talk or type in **Chat & Voice** (press `/` or `Ctrl + /` to focus the composer, `↑`/`↓` for command history)
   - Build and toggle routines in **Routines**
   - Browse infinite-scroll **Logs**
   - Configure characters, voice cloning, language, and LLM providers in **Settings**

## Local Development

Run the Spring Boot backend locally:
```bash
cd backend
mvn spring-boot:run
```

Run the React frontend dev server (proxies `/api` to `localhost:8080`):
```bash
cd frontend
npm install
npm run dev
```

Build frontend and sync static assets to backend + Electron desktop:
```bash
cd frontend
npm run build
rm -rf ../backend/src/main/resources/static/* ../desktop/renderer/*
cp -r dist/* ../backend/src/main/resources/static/
cp -r dist/* ../desktop/renderer/
```

Run backend tests:
```bash
cd backend
mvn test
```

## Electron Desktop App & Wake Word (`systemd --user`)

The Electron app in `desktop/` bundles the React UI, minimizes to the Linux system tray, listens in the background for your wake phrase (default: **`yo madeleine`**) via local `whisper.cpp`, and opens the **Floating Mini Companion** (or full window) automatically when triggered.

Install & enable as a `systemd --user` service (starts automatically on login):
```bash
cd desktop
chmod +x install-service.sh
./install-service.sh
```

Manage the background service:
```bash
systemctl --user status madeleine-assistant.service
systemctl --user restart madeleine-assistant.service
systemctl --user disable --now madeleine-assistant.service
journalctl --user -u madeleine-assistant.service -f
```

Global shortcuts: **`Ctrl + Shift + Space`** or **`Super + Space`** summons the companion and starts listening at any time.

## Rebuild & Restart After Changes

```bash
docker compose up -d --build backend frontend
systemctl --user restart madeleine-assistant.service
```

## Linux CLI Voice Client

```bash
cd client
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Interactive mode (press Enter to start/stop recording)
python voice_client.py

# Single-shot mode for WM hotkey bindings
/path/to/client/.venv/bin/python /path/to/client/voice_client.py --once --seconds 5
```

## Safety Model

- **Routine-Based Tool Calling**: The LLM only selects from user-defined routines stored in MongoDB and extracts named arguments—it never invents arbitrary shell commands.
- **Shell Sanitization**: `{{var}}` placeholders in `SHELL` steps are POSIX single-quote escaped before execution.
- **Confirmation Gate**: Routines with `requiresConfirmation: true` require explicit `yes` confirmation before executing.

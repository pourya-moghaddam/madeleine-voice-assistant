FROM python:3.10-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    ffmpeg \
    pkg-config \
    libsndfile1 \
    libavformat-dev \
    libavcodec-dev \
    libavdevice-dev \
    libavutil-dev \
    libswscale-dev \
    libswresample-dev \
    libavfilter-dev \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# Upgrade pip and install CPU-only PyTorch using --extra-index-url so PyPI deps resolve
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir --extra-index-url https://download.pytorch.org/whl/cpu \
    torch==2.3.1 torchaudio==2.3.1

RUN GIT_TERMINAL_PROMPT=0 pip install --no-cache-dir \
    fastapi==0.115.6 \
    uvicorn==0.34.0 \
    python-multipart==0.0.20 \
    huggingface-hub==0.27.1 \
    librosa==0.9.1 \
    pydub==0.25.1 \
    wavmark==0.0.3 \
    eng_to_ipa==0.0.2 \
    inflect==7.0.0 \
    unidecode==1.3.7 \
    pypinyin==0.50.0 \
    cn2an==0.5.22 \
    jieba==0.42.1 \
    langid==1.1.6 \
    "git+https://github.com/myshell-ai/MeloTTS.git" && \
    GIT_TERMINAL_PROMPT=0 pip install --no-cache-dir --no-deps \
    "git+https://github.com/myshell-ai/OpenVoice.git"

RUN python -m unidic download

COPY server.py .

EXPOSE 5001
ENTRYPOINT ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "5001"]

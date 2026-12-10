FROM python:3.11-slim
WORKDIR /app
RUN pip install --no-cache-dir piper-tts
COPY server.py .
EXPOSE 5000
ENTRYPOINT ["python", "/app/server.py"]

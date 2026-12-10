const TARGET_SAMPLE_RATE = 16000;
const SPEECH_RMS_THRESHOLD = 0.022;
const SILENCE_DURATION_MS = 1150;
const MIN_SPEECH_MS = 350;

export interface WavRecordingOptions {
  onLevel?: (level: number) => void;
  onAutoStop?: () => void;
}

export interface WavRecordingSession {
  stop: () => Promise<Blob>;
  cancel: () => void;
}

function downsampleBuffer(buffer: Float32Array, inputRate: number, outputRate: number): Float32Array {
  if (inputRate === outputRate) {
    return buffer;
  }
  const ratio = inputRate / outputRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Starts capturing microphone audio via Web Audio API, encodes as 16 kHz mono WAV,
 * and triggers onAutoStop after speech ends followed by brief silence.
 */
export async function startWavRecording(options: WavRecordingOptions = {}): Promise<WavRecordingSession> {
  const { onLevel, onAutoStop } = options;

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
    },
  });

  const audioContext = new AudioContext();
  const source = audioContext.createMediaStreamSource(stream);
  const processor = audioContext.createScriptProcessor(4096, 1, 1);
  const chunks: Float32Array[] = [];
  let closed = false;
  let heardSpeech = false;
  let speechStartAt = 0;
  let lastSpeechAt = 0;
  let autoStopFired = false;

  processor.onaudioprocess = (event) => {
    if (closed) return;
    const input = event.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(input));

    let sum = 0;
    for (let i = 0; i < input.length; i++) {
      sum += input[i] * input[i];
    }
    const rms = Math.sqrt(sum / input.length);
    if (onLevel) {
      onLevel(Math.min(1, rms * 5));
    }

    const now = performance.now();
    if (rms >= SPEECH_RMS_THRESHOLD) {
      if (!heardSpeech) {
        heardSpeech = true;
        speechStartAt = now;
      }
      lastSpeechAt = now;
    } else if (
      onAutoStop &&
      heardSpeech &&
      !autoStopFired &&
      now - speechStartAt >= MIN_SPEECH_MS &&
      now - lastSpeechAt >= SILENCE_DURATION_MS
    ) {
      autoStopFired = true;
      onAutoStop();
    }
  };

  source.connect(processor);
  processor.connect(audioContext.destination);

  const cleanup = () => {
    if (closed) return;
    closed = true;
    processor.disconnect();
    source.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    if (audioContext.state !== 'closed') {
      void audioContext.close();
    }
  };

  return {
    async stop(): Promise<Blob> {
      const inputRate = audioContext.sampleRate;
      cleanup();
      const totalLength = chunks.reduce((acc, c) => acc + c.length, 0);
      const merged = new Float32Array(totalLength);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }
      const downsampled = downsampleBuffer(merged, inputRate, TARGET_SAMPLE_RATE);
      return encodeWav(downsampled, TARGET_SAMPLE_RATE);
    },
    cancel() {
      void cleanup();
    },
  };
}

import { useEffect, useRef } from 'react';

interface RecordingWaveformProps {
  levelRef: React.MutableRefObject<number>;
}

/**
 * Silky-smooth 60fps Telegram-style audio visualizer rendered on canvas using the active theme's accent color.
 * Reads `levelRef.current` inside requestAnimationFrame so parent components never re-render on audio frames.
 */
export function RecordingWaveform({ levelRef }: RecordingWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const barCount = 44;
    const history = new Array<number>(barCount).fill(0.08);
    let smoothLevel = 0.08;
    let phase = 0;
    let rafId = 0;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const raw = Math.max(0.05, Math.min(1, levelRef.current));
      smoothLevel += (raw - smoothLevel) * 0.28;
      phase += 0.14 + smoothLevel * 0.18;

      // Shift smoothly every 2 frames
      if (Math.floor(phase * 10) % 2 === 0) {
        history.shift();
        history.push(smoothLevel);
      }

      const accent =
        getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ffffff';
      const step = width / barCount;
      const barWidth = Math.max(2.2, Math.min(3.4, step * 0.48));
      const midY = height / 2;

      for (let i = 0; i < barCount; i++) {
        // Blend recorded history with a subtle live harmonic ripple so bars feel fluid
        const ripple = 0.85 + 0.15 * Math.sin(phase + i * 0.45);
        const amp = Math.min(1, history[i] * ripple);
        const barH = Math.max(3, amp * (height - 4));
        const x = i * step + (step - barWidth) / 2;
        const y = midY - barH / 2;

        // Tapered fade at both edges for a polished capsule look
        const leftFade = i < 5 ? (i + 1) / 6 : 1;
        const rightFade = i > barCount - 5 ? (barCount - i) / 5 : 1;
        ctx.globalAlpha = (0.3 + amp * 0.7) * Math.min(leftFade, rightFade);
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, barWidth / 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [levelRef]);

  return <canvas ref={canvasRef} className="rec-wave-canvas" aria-hidden="true" />;
}

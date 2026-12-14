import { useEffect, useRef } from 'react';

interface LiveWaveformProps {
  analyser: AnalyserNode | null;
  isRecording: boolean;
  isPaused: boolean;
  isDark?: boolean;
}

export function LiveWaveform({
  analyser,
  isRecording,
  isPaused,
  isDark = false,
}: LiveWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    const dataArray = analyser ? new Uint8Array(analyser.frequencyBinCount) : new Uint8Array(48);

    const drawFrame = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const targetWidth = Math.max(1, Math.floor(rect.width * dpr));
      const targetHeight = Math.max(1, Math.floor(rect.height * dpr));

      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const barCount = Math.min(44, Math.max(24, Math.floor(rect.width / 10)));
      const gap = 4 * dpr;
      const totalGap = gap * (barCount - 1);
      const barWidth = Math.max(2 * dpr, (canvas.width - totalGap) / barCount);
      const centerY = canvas.height / 2;

      if (analyser && isRecording && !isPaused) {
        analyser.getByteFrequencyData(dataArray);
      }

      for (let i = 0; i < barCount; i++) {
        let normalized = 0.08;
        if (isRecording && !isPaused && analyser && !prefersReducedMotion) {
          const binIndex = Math.min(
            dataArray.length - 1,
            Math.floor((i / barCount) * (dataArray.length * 0.65)),
          );
          const raw = dataArray[binIndex] / 255;
          normalized = Math.max(0.08, Math.min(1, raw * 1.15));
        } else if (isRecording && isPaused) {
          normalized = 0.14;
        } else {
          const wave = Math.sin((i / barCount) * Math.PI);
          normalized = 0.07 + wave * 0.06;
        }

        const barHeight = Math.max(4 * dpr, normalized * (canvas.height * 0.84));
        const x = i * (barWidth + gap);
        const y = centerY - barHeight / 2;

        ctx.fillStyle =
          isRecording && !isPaused
            ? '#e11d48'
            : isPaused
              ? '#64748b'
              : isDark
                ? '#334155'
                : '#cbd5e1';
        ctx.beginPath();
        const radius = Math.min(barWidth / 2, 3 * dpr);
        ctx.roundRect(x, y, barWidth, barHeight, radius);
        ctx.fill();
      }

      if (isRecording && !isPaused && !prefersReducedMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [analyser, isDark, isPaused, isRecording]);

  return (
    <div className="w-full h-24 sm:h-28 flex items-center justify-center">
      <canvas
        ref={canvasRef}
        className="w-full h-full"
        aria-label="Audio waveform"
      />
    </div>
  );
}

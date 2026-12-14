import { useEffect, useRef } from 'react';

const BAR_COUNT = 33;

export function AudioVisual({ active, analyser }: { active: boolean; analyser: () => AnalyserNode | undefined }) {
  const element = useRef<HTMLDivElement>(null);
  const analyserRef = useRef(analyser);
  analyserRef.current = analyser;

  useEffect(() => {
    const container = element.current;
    if (!container) return;
    const bars = [...container.children] as HTMLElement[];
    const levels = new Float32Array(bars.length).fill(0.18);
    const bins = new Uint8Array(128);
    const center = (bars.length - 1) / 2;
    const reducedMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const applyStatic = () => {
      bars.forEach((bar, index) => {
        const dist = Math.abs(index - center) / center;
        const level = 0.16 + Math.pow(1 - dist, 1.8) * (active ? 0.56 : 0.28);
        bar.style.setProperty('--sa-bar', level.toFixed(3));
        bar.style.setProperty('--sa-bar-opacity', (0.45 + level * 0.55).toFixed(3));
      });
    };

    if (reducedMotion) {
      applyStatic();
      return;
    }

    let frame = 0;
    const tick = (now: number) => {
      if (!document.hidden) {
        const source = active ? analyserRef.current() : undefined;
        if (source) source.getByteFrequencyData(bins);
        const t = now * 0.001;

        bars.forEach((bar, index) => {
          const dist = Math.abs(index - center) / center;
          const envelope = Math.pow(1 - dist * 0.82, 1.45);
          let target: number;

          if (active && source) {
            const binIndex = Math.min(95, Math.floor(dist * 72));
            const raw = bins[binIndex] / 255;
            const ambientFloor = 0.14 + 0.09 * Math.sin(t * 4.2 - dist * 5.2) * envelope;
            target = Math.min(1, Math.max(0.12, raw * 0.92 * (0.45 + 0.55 * envelope) + ambientFloor));
          } else if (active) {
            const wave = 0.5 + 0.5 * Math.sin(t * 5.4 - dist * 6.5);
            target = 0.16 + envelope * (0.28 + wave * 0.42);
          } else {
            const waveA = Math.sin(t * 1.9 - dist * 4.6);
            const waveB = Math.sin(t * 3.1 + index * 0.42) * 0.35;
            const pulse = 0.5 + 0.5 * Math.tanh(waveA + waveB);
            target = 0.14 + envelope * (0.12 + pulse * 0.36);
          }

          const rate = target > levels[index] ? 0.32 : 0.13;
          levels[index] += (target - levels[index]) * rate;
          bar.style.setProperty('--sa-bar', levels[index].toFixed(3));
          bar.style.setProperty('--sa-bar-opacity', (0.36 + levels[index] * 0.64).toFixed(3));
        });
      }
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active]);

  return (
    <div className="sa-waveform" ref={element} aria-hidden="true">
      {Array.from({ length: BAR_COUNT }, (_, index) => <span key={index} />)}
    </div>
  );
}

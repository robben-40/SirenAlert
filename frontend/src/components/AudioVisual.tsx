import { useEffect, useRef } from 'react';

export function AudioVisual({ active, analyser }: { active: boolean; analyser: () => AnalyserNode | undefined }) {
  const element = useRef<HTMLDivElement>(null);
  const analyserRef = useRef(analyser);
  analyserRef.current = analyser;
  useEffect(() => {
    let frame = 0, previous = 0;
    const bins = new Uint8Array(128);
    const bars = [...element.current!.children] as HTMLElement[];
    const tick = (now: number) => {
      if (now - previous > 80) {
        const source = analyserRef.current();
        if (active && source) source.getByteFrequencyData(bins);
        bars.forEach((bar, index) => {
          const value = active ? bins[Math.floor(index * 96 / bars.length)] / 255 : 0;
          bar.style.setProperty('--sa-bar', `${5 + value * 39}px`);
        });
        previous = now;
      }
      frame = requestAnimationFrame(tick);
    };
    if (active) frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active]);
  return <div className="sa-waveform" ref={element} aria-hidden="true">{Array.from({ length: 33 }, (_, index) => <span key={index} />)}</div>;
}

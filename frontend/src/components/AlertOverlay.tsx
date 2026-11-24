import { useEffect, useRef } from 'react';
import { Ambulance, Siren, Truck } from 'lucide-react';
import type { SirenLabel } from '../lib/contracts';
import type { Preferences } from '../hooks/useSettings';

export function AlertOverlay({ label, test, preferences, onDismiss }: {
  label: SirenLabel; test: boolean; preferences: Preferences; onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    if (preferences.vibrate && typeof navigator.vibrate === 'function') navigator.vibrate([300, 200, 300, 200, 500]);
    return () => { element?.close(); if (typeof navigator.vibrate === 'function') navigator.vibrate(0); };
  }, [preferences.vibrate]);
  const Icon = label === 'ambulance' ? Ambulance : Truck;
  return (
    <dialog ref={dialog} className={`alert-dialog ${preferences.flash && !reducedMotion ? 'has-flash' : ''}`}
      aria-labelledby="alert-title" aria-describedby="alert-description" onCancel={event => { event.preventDefault(); onDismiss(); }}>
      <div className="alert-body">
        <p className="alert-eyebrow"><Siren aria-hidden="true" />{test ? 'Uji peringatan' : 'Sirene terdeteksi'}</p>
        <div className="alert-center">
          <div className="alert-emblem"><Icon aria-hidden="true" /></div>
          <h1 id="alert-title">{test ? 'Contoh peringatan' : label === 'ambulance' ? 'Sirene ambulans' : 'Sirene pemadam'}</h1>
          <p id="alert-description">{test ? 'Ini adalah uji tampilan dan getaran, bukan hasil deteksi.' : 'Perhatikan sekitar dan beri jalan jika aman.'}</p>
        </div>
        <button className="sa-primary cursor-interaction" onClick={onDismiss} autoFocus>Saya mengerti</button>
        <p className="sa-footnote">{test ? 'Tutup untuk kembali.' : 'Pemantauan tetap aktif.'}</p>
      </div>
    </dialog>
  );
}

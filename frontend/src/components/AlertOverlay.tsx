import { useEffect, useRef } from 'react';
import { Ambulance, Siren, Truck } from 'lucide-react';
import type { SirenLabel } from '../lib/contracts';
import { MESSAGES } from '../lib/i18n';
import type { Preferences } from '../hooks/useSettings';

export function AlertOverlay({ label, preferences, onDismiss }: {
  label: SirenLabel; preferences: Preferences; onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const copy = MESSAGES[preferences.language].alert;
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
        <p className="alert-eyebrow"><Siren aria-hidden="true" />{copy.eyebrow}</p>
        <div className="alert-center">
          <div className="alert-beacon" aria-hidden="true"><span /><span /></div>
          <div className="alert-emblem"><Icon aria-hidden="true" /></div>
          <h1 id="alert-title">{label === 'ambulance' ? copy.ambulance : copy.firetruck}</h1>
          <p id="alert-description">{copy.description}</p>
        </div>
        <button className="sa-primary cursor-interaction" onClick={onDismiss} autoFocus>{copy.dismiss}</button>
        <p className="sa-footnote">{copy.footnote}</p>
      </div>
    </dialog>
  );
}

import { useEffect, useState } from 'react';

export interface Preferences { flash: boolean; vibrate: boolean; contrast: boolean; theme: 'auto' | 'light' | 'dark'; textSize: number }
const defaults: Preferences = { flash: true, vibrate: true, contrast: false, theme: 'auto', textSize: 18 };

function load(): Preferences {
  try {
    const value = JSON.parse(localStorage.getItem('sirenalert-preferences') || '{}');
    return {
      ...defaults,
      ...Object.fromEntries(['flash', 'vibrate', 'contrast'].filter(key => typeof value[key] === 'boolean').map(key => [key, value[key]])),
      theme: ['auto', 'light', 'dark'].includes(value.theme) ? value.theme : 'auto',
      textSize: [18, 20, 22].includes(value.textSize) ? value.textSize : 18,
    };
  } catch { return defaults; }
}

export function useSettings() {
  const [settings, setSettings] = useState<Preferences>(load);
  const vibrationSupported = typeof navigator.vibrate === 'function';
  useEffect(() => {
    try { localStorage.setItem('sirenalert-preferences', JSON.stringify(settings)); } catch { /* Private storage may be unavailable. */ }
    document.documentElement.style.colorScheme = settings.theme === 'auto' ? 'light dark' : settings.theme;
  }, [settings]);
  return { settings, setSettings, vibrationSupported };
}

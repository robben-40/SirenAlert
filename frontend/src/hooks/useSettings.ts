import { useEffect, useState } from 'react';
import type { Language } from '../lib/i18n';

export interface Preferences { flash: boolean; vibrate: boolean; theme: 'auto' | 'light' | 'dark'; textSize: number; language: Language }
const defaults: Preferences = { flash: true, vibrate: true, theme: 'auto', textSize: 18, language: 'id' };

function load(): Preferences {
  try {
    const value = JSON.parse(localStorage.getItem('sirenalert-preferences') || '{}');
    return {
      ...defaults,
      ...Object.fromEntries(['flash', 'vibrate'].filter(key => typeof value[key] === 'boolean').map(key => [key, value[key]])),
      theme: ['auto', 'light', 'dark'].includes(value.theme) ? value.theme : 'auto',
      textSize: [18, 20, 22].includes(value.textSize) ? value.textSize : 18,
      language: ['id', 'en'].includes(value.language) ? value.language : 'id',
    };
  } catch { return defaults; }
}

export function useSettings() {
  const [settings, setSettings] = useState<Preferences>(load);
  const vibrationSupported = typeof navigator.vibrate === 'function';
  useEffect(() => {
    try { localStorage.setItem('sirenalert-preferences', JSON.stringify(settings)); } catch { /* Private storage may be unavailable. */ }
    document.documentElement.style.colorScheme = settings.theme === 'auto' ? 'light dark' : settings.theme;
    document.documentElement.lang = settings.language;
  }, [settings]);
  return { settings, setSettings, vibrationSupported };
}

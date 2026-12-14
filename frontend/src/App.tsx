import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowLeft, AudioLines, Download, Languages, LoaderCircle, Mic, Monitor, Moon, Play, RefreshCw, Scan, Settings as SettingsIcon, Square, Sun, Vibrate } from 'lucide-react';
import { AlertOverlay } from './components/AlertOverlay';
import { AudioVisual } from './components/AudioVisual';
import { PreferenceSelect, type PreferenceOption } from './components/PreferenceSelect';
import { useMonitor } from './hooks/useMonitor';
import { usePwa } from './hooks/usePwa';
import { useSettings, type Preferences } from './hooks/useSettings';
import type { SirenLabel } from './lib/contracts';
import { MESSAGES, type Language } from './lib/i18n';

type Page = 'monitor' | 'settings';

export default function App() {
  const [page, setPage] = useState<Page>('monitor');
  const [alert, setAlert] = useState<SirenLabel | null>(null);
  const { settings, setSettings, vibrationSupported } = useSettings();
  const onAlert = useCallback((label: SirenLabel) => setAlert(previous => previous ?? label), []);
  const monitor = useMonitor(onAlert, settings.language);
  const pwa = usePwa();
  const back = useRef<HTMLButtonElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const copy = MESSAGES[settings.language];

  const themeOptions: readonly PreferenceOption<Preferences['theme']>[] = [
    { value: 'auto', label: copy.settings.themes.auto.label, description: copy.settings.themes.auto.description, icon: Monitor },
    { value: 'light', label: copy.settings.themes.light.label, description: copy.settings.themes.light.description, icon: Sun },
    { value: 'dark', label: copy.settings.themes.dark.label, description: copy.settings.themes.dark.description, icon: Moon },
  ];
  const textOptions: readonly PreferenceOption<number>[] = [
    { value: 18, label: copy.settings.textSizes[18], previewSize: 18 },
    { value: 20, label: copy.settings.textSizes[20], previewSize: 20 },
    { value: 22, label: copy.settings.textSizes[22], previewSize: 22 },
  ];
  const languageOptions: readonly PreferenceOption<Language>[] = [
    { value: 'id', label: copy.settings.languages.id.label, description: copy.settings.languages.id.description, icon: Languages },
    { value: 'en', label: copy.settings.languages.en.label, description: copy.settings.languages.en.description, icon: Languages },
  ];

  useEffect(() => {
    const network = () => setOnline(navigator.onLine);
    const visibility = () => { if (document.hidden) setAlert(null); };
    window.addEventListener('online', network); window.addEventListener('offline', network);
    document.addEventListener('visibilitychange', visibility);
    return () => { window.removeEventListener('online', network); window.removeEventListener('offline', network); document.removeEventListener('visibilitychange', visibility); };
  }, []);

  const navigate = (next: Page) => {
    setPage(next);
    requestAnimationFrame(() => { if (next === 'monitor') settingsButton.current?.focus(); else back.current?.focus(); });
  };
  const change = (key: 'flash' | 'vibrate', checked: boolean) => setSettings(previous => ({ ...previous, [key]: checked }));
  const ready = monitor.modelState.kind === 'ready';
  const busy = monitor.active || monitor.starting;
  const title = monitor.starting
    ? copy.status.startingTitle
    : monitor.candidate
      ? copy.status.candidateTitle
      : monitor.active
        ? copy.status.activeTitle
        : ready
          ? copy.status.readyTitle
          : monitor.modelState.kind === 'loading'
            ? copy.status.loadingTitle
            : copy.status.errorTitle;
  const description = monitor.candidate
    ? copy.status.candidateDesc
    : monitor.warmingUp
      ? copy.status.warmingDesc
      : monitor.active
        ? copy.status.activeDesc
        : copy.status.idleDesc;
  const trackSpot = (event: ReactPointerEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    event.currentTarget.style.setProperty('--mx', `${(((event.clientX - rect.left) / rect.width) * 100).toFixed(1)}%`);
    event.currentTarget.style.setProperty('--my', `${(((event.clientY - rect.top) / rect.height) * 100).toFixed(1)}%`);
  };
  const toggle = (name: 'flash' | 'vibrate', label: string, Icon: typeof Scan) => {
    const supported = name !== 'vibrate' || vibrationSupported;
    const enabled = settings[name] && supported;
    return <label className={`sa-quick cursor-interaction ${!supported ? 'is-disabled' : ''}`} data-enabled={enabled} onPointerMove={trackSpot}>
      <span className="sa-quick-heading"><Icon className="sa-icon" aria-hidden="true" /><span className="sa-quick-label" id={`${name}-label`}>{label}</span></span>
      <span className="sa-quick-meta"><span className="sa-quick-value" aria-hidden="true">{!supported ? copy.unsupported : enabled ? copy.active : copy.inactive}</span><input className="sa-toggle cursor-interaction" type="checkbox" role="switch" aria-labelledby={`${name}-label`} checked={enabled} disabled={!supported} onChange={event => change(name, event.target.checked)} /></span>
    </label>;
  };

  return <div className="app-stage">
    <div className="sa-app" data-theme={settings.theme} data-active={monitor.active} data-candidate={Boolean(monitor.candidate)} data-starting={monitor.starting} style={{ '--sa-size': `${settings.textSize}px` } as CSSProperties}>
      <header className="sa-header">
        {page === 'monitor' ? <span className="sa-brand-mark" aria-hidden="true"><AudioLines className="sa-icon" /></span> : <button ref={back} className="sa-icon-button sa-back-button cursor-interaction" aria-label={copy.backAria} onClick={() => navigate('monitor')}><ArrowLeft className="sa-icon" aria-hidden="true" /></button>}
        <p className="sa-name">{page === 'monitor' ? copy.appName : copy.settingsTitle}</p>
        {page === 'monitor' && <button ref={settingsButton} className="sa-icon-button sa-settings-button cursor-interaction" aria-label={copy.openSettingsAria} onClick={() => navigate('settings')}><SettingsIcon className="sa-icon" aria-hidden="true" /></button>}
      </header>

      <main className="sa-content">
        {page === 'monitor' && <section key="monitor" className="sa-monitor sa-view" aria-labelledby="monitor-title">
          <h1 className="sa-screen-title" id="monitor-title">{copy.monitorTitle}</h1>
          <div className="sa-state" onPointerMove={trackSpot}>
            <div className="sa-panel-top"><span>{copy.microphone}</span><span className="sa-status-pill" data-active={monitor.active} data-candidate={Boolean(monitor.candidate)}>{monitor.active ? copy.active : copy.inactive}</span></div>
            <div className="sa-signal" aria-hidden="true">
              <div className="sa-sonar" aria-hidden="true"><span className="sa-sonar-ring" /><span className="sa-sonar-ring" /><span className="sa-sonar-ring" /></div>
              <svg className="sa-orbital" viewBox="0 0 116 116" width="116" height="116" fill="none" aria-hidden="true">
                <circle className="sa-orbital-track" cx="58" cy="58" r="51" strokeWidth="1" strokeDasharray="3 5" />
                <circle className="sa-orbital-arc" cx="58" cy="58" r="51" pathLength="100" strokeWidth="2.2" strokeDasharray="24 76" strokeLinecap="round" />
              </svg>
              <AudioVisual active={monitor.active} analyser={monitor.analyser} />
              <div className="sa-state-symbol" data-active={monitor.active} data-candidate={Boolean(monitor.candidate)}>{monitor.modelState.kind === 'loading' || monitor.starting ? <LoaderCircle className="sa-icon spin" /> : monitor.active ? <AudioLines className="sa-icon" /> : <Mic className="sa-icon" />}</div>
            </div>
            <div role="status" aria-live="polite" aria-atomic="true"><h2>{title}</h2><p className="sa-status-description">{description}</p></div>
          </div>
          <div className="sa-quick-controls" aria-label={copy.quickAlertsAria}>{toggle('flash', copy.flash, Scan)}{toggle('vibrate', copy.vibrate, Vibrate)}</div>
          <button className="sa-primary cursor-interaction" data-stop={busy} disabled={!ready && !busy} onClick={() => busy ? monitor.stop() : void monitor.start()}>{busy ? <Square className="sa-icon" aria-hidden="true" /> : <Play className="sa-icon" aria-hidden="true" />}{monitor.starting ? copy.cancel : monitor.active ? copy.stop : copy.start}</button>
          {monitor.active && <p className="sa-footnote">{copy.keepOpen}</p>}
          {monitor.modelState.kind !== 'ready' && <div className={`notice ${monitor.modelState.kind === 'error' ? 'is-error' : ''}`} role="status"><p>{monitor.modelState.message}</p>{monitor.modelState.kind === 'error' && <button className="text-button cursor-interaction" onClick={monitor.reload}><RefreshCw size={18} aria-hidden="true" />{copy.reloadModel}</button>}</div>}
          {ready && (!online || monitor.modelState.cached) && <p className="notice" role="status">{!online ? copy.offlineNotice : copy.cachedNotice}</p>}
          {monitor.error && <p className="notice is-error" role="alert">{monitor.error}</p>}
        </section>}

        {page === 'settings' && <section key="settings" className="sa-view sa-settings-view" aria-label={copy.settings.sectionAria}>
          <div className="sa-setting-group"><h2>{copy.settings.alertsHeading}</h2>
            <label className="sa-setting"><span>{copy.flash}</span><input className="sa-toggle cursor-interaction" role="switch" type="checkbox" checked={settings.flash} onChange={event => change('flash', event.target.checked)} /></label>
            <label className="sa-setting"><span>{copy.vibrate}<small>{vibrationSupported ? copy.settings.vibrateSupported : copy.settings.vibrateUnsupported}</small></span><input className="sa-toggle cursor-interaction" role="switch" type="checkbox" checked={settings.vibrate && vibrationSupported} disabled={!vibrationSupported} onChange={event => change('vibrate', event.target.checked)} /></label>
            {!settings.flash && (!settings.vibrate || !vibrationSupported) && <p className="sa-warning">{copy.settings.alertFallbackWarning}</p>}
          </div>
          <div className="sa-setting-group"><h2>{copy.settings.displayHeading}</h2>
            <PreferenceSelect label={copy.settings.languageLabel} value={settings.language} options={languageOptions} onChange={language => setSettings(previous => ({ ...previous, language }))} />
            <PreferenceSelect label={copy.settings.themeLabel} value={settings.theme} options={themeOptions} onChange={theme => setSettings(previous => ({ ...previous, theme }))} />
            <PreferenceSelect label={copy.settings.textSizeLabel} value={settings.textSize} options={textOptions} onChange={textSize => setSettings(previous => ({ ...previous, textSize }))} />
          </div>
          <div className="sa-setting-group"><h2>{copy.settings.appHeading}</h2>
            {pwa.canInstall && <button className="secondary-button cursor-interaction" onClick={() => void pwa.install()}><Download size={20} aria-hidden="true" />{copy.settings.installApp}</button>}
            {!pwa.installed && !pwa.canInstall && <p className="setting-note">{copy.settings.installHint}</p>}
            {pwa.updateAvailable && <button className="secondary-button cursor-interaction" disabled={busy} onClick={pwa.update}>{copy.settings.updateApp}</button>}
            {pwa.updateAvailable && busy && <p className="setting-note">{copy.settings.updateBusyHint}</p>}
          </div>
        </section>}
      </main>
      {alert && <AlertOverlay label={alert} preferences={{ ...settings, vibrate: settings.vibrate && vibrationSupported }} onDismiss={() => setAlert(null)} />}
    </div>
  </div>;
}

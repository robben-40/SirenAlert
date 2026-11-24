import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, AudioLines, Download, LoaderCircle, Mic, Monitor, Moon, Play, RefreshCw, Scan, Settings as SettingsIcon, Square, Sun, Vibrate } from 'lucide-react';
import { AlertOverlay } from './components/AlertOverlay';
import { AudioVisual } from './components/AudioVisual';
import { PreferenceSelect, type PreferenceOption } from './components/PreferenceSelect';
import { useMonitor } from './hooks/useMonitor';
import { usePwa } from './hooks/usePwa';
import { useSettings, type Preferences } from './hooks/useSettings';
import type { SirenLabel } from './lib/contracts';

type Page = 'monitor' | 'settings';
const themeOptions: readonly PreferenceOption<Preferences['theme']>[] = [
  { value: 'auto', label: 'Ikuti perangkat', description: 'Sesuai pengaturan HP', icon: Monitor },
  { value: 'light', label: 'Terang', description: 'Latar terang', icon: Sun },
  { value: 'dark', label: 'Gelap', description: 'Latar gelap', icon: Moon },
];
const textOptions: readonly PreferenceOption<number>[] = [
  { value: 18, label: 'Besar', previewSize: 18 },
  { value: 20, label: 'Lebih besar', previewSize: 20 },
  { value: 22, label: 'Terbesar', previewSize: 22 },
];

export default function App() {
  const [page, setPage] = useState<Page>('monitor');
  const [alert, setAlert] = useState<SirenLabel | null>(null);
  const { settings, setSettings, vibrationSupported } = useSettings();
  const onAlert = useCallback((label: SirenLabel) => setAlert(previous => previous ?? label), []);
  const monitor = useMonitor(onAlert);
  const pwa = usePwa();
  const back = useRef<HTMLButtonElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const [online, setOnline] = useState(navigator.onLine);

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
  const title = monitor.starting ? 'Membuka mikrofon' : monitor.candidate ? 'Memeriksa sirene' : monitor.active ? 'Mendengarkan' : ready ? 'Siap memantau' : monitor.modelState.kind === 'loading' ? 'Menyiapkan model' : 'Model belum siap';
  const description = monitor.candidate ? 'Memastikan pola sirene sebelum memberi peringatan.' : monitor.warmingUp ? 'Mengumpulkan jendela audio pertama…' : monitor.active ? 'Belum ada sirene terkonfirmasi.' : 'Deteksi sirene ambulans dan pemadam di sekitarmu.';
  const toggle = (name: 'flash' | 'vibrate', label: string, Icon: typeof Scan) => {
    const supported = name !== 'vibrate' || vibrationSupported;
    const enabled = settings[name] && supported;
    return <label className={`sa-quick cursor-interaction ${!supported ? 'is-disabled' : ''}`} data-enabled={enabled}>
      <span className="sa-quick-heading"><Icon className="sa-icon" aria-hidden="true" /><span className="sa-quick-label" id={`${name}-label`}>{label}</span></span>
      <span className="sa-quick-meta"><span className="sa-quick-value" aria-hidden="true">{!supported ? 'Tidak didukung' : enabled ? 'Aktif' : 'Nonaktif'}</span><input className="sa-toggle cursor-interaction" type="checkbox" role="switch" aria-labelledby={`${name}-label`} checked={enabled} disabled={!supported} onChange={event => change(name, event.target.checked)} /></span>
    </label>;
  };

  return <div className="app-stage">
    <div className="sa-app" data-theme={settings.theme} data-active={monitor.active} style={{ '--sa-size': `${settings.textSize}px` } as CSSProperties}>
      <header className="sa-header">
        {page === 'monitor' ? <span className="sa-brand-mark" aria-hidden="true"><AudioLines className="sa-icon" /></span> : <button ref={back} className="sa-icon-button cursor-interaction" aria-label="Kembali" onClick={() => navigate('monitor')}><ArrowLeft className="sa-icon" aria-hidden="true" /></button>}
        <p className="sa-name">{page === 'monitor' ? 'SirenAlert' : 'Pengaturan'}</p>
        {page === 'monitor' && <button ref={settingsButton} className="sa-icon-button cursor-interaction" aria-label="Buka pengaturan" onClick={() => navigate('settings')}><SettingsIcon className="sa-icon" aria-hidden="true" /></button>}
      </header>

      <main className="sa-content">
        {page === 'monitor' && <section className="sa-monitor" aria-labelledby="monitor-title">
          <h1 className="sa-screen-title" id="monitor-title">Deteksi sirene</h1>
          <div className="sa-state">
            <div className="sa-panel-top"><span>Mikrofon</span><span className="sa-status-pill" data-active={monitor.active}>{monitor.active ? 'Aktif' : 'Nonaktif'}</span></div>
            <div className="sa-signal" aria-hidden="true"><AudioVisual active={monitor.active} analyser={monitor.analyser} /><div className="sa-state-symbol" data-active={monitor.active}>{monitor.modelState.kind === 'loading' || monitor.starting ? <LoaderCircle className="sa-icon spin" /> : monitor.active ? <AudioLines className="sa-icon" /> : <Mic className="sa-icon" />}</div></div>
            <div role="status" aria-live="polite" aria-atomic="true"><h2>{title}</h2><p className="sa-status-description">{description}</p></div>
          </div>
          <div className="sa-quick-controls" aria-label="Peringatan cepat">{toggle('flash', 'Kilatan layar', Scan)}{toggle('vibrate', 'Getaran', Vibrate)}</div>
          <button className="sa-primary cursor-interaction" data-stop={busy} disabled={!ready && !busy} onClick={() => busy ? monitor.stop() : void monitor.start()}>{busy ? <Square className="sa-icon" aria-hidden="true" /> : <Play className="sa-icon" aria-hidden="true" />}{monitor.starting ? 'Batal' : monitor.active ? 'Hentikan' : 'Mulai memantau'}</button>
          {monitor.active && <p className="sa-footnote">Biarkan aplikasi tetap terbuka.</p>}
          {monitor.modelState.kind !== 'ready' && <div className={`notice ${monitor.modelState.kind === 'error' ? 'is-error' : ''}`} role="status"><p>{monitor.modelState.message}</p>{monitor.modelState.kind === 'error' && <button className="text-button cursor-interaction" onClick={monitor.reload}><RefreshCw size={18} aria-hidden="true" />Muat ulang model</button>}</div>}
          {ready && (!online || monitor.modelState.cached) && <p className="notice" role="status">{!online ? 'Offline · model tersedia di perangkat.' : 'Menggunakan model tersimpan di perangkat.'}</p>}
          {monitor.error && <p className="notice is-error" role="alert">{monitor.error}</p>}
        </section>}

        {page === 'settings' && <section aria-label="Pengaturan aplikasi">
          <div className="sa-setting-group"><h2>Peringatan</h2>
            <label className="sa-setting"><span>Kilatan layar</span><input className="sa-toggle cursor-interaction" role="switch" type="checkbox" checked={settings.flash} onChange={event => change('flash', event.target.checked)} /></label>
            <label className="sa-setting"><span>Getaran<small>{vibrationSupported ? 'Jika didukung perangkat.' : 'Browser ini tidak mendukung getaran.'}</small></span><input className="sa-toggle cursor-interaction" role="switch" type="checkbox" checked={settings.vibrate && vibrationSupported} disabled={!vibrationSupported} onChange={event => change('vibrate', event.target.checked)} /></label>
            {!settings.flash && (!settings.vibrate || !vibrationSupported) && <p className="sa-warning">Peringatan tetap muncul di layar.</p>}
          </div>
          <div className="sa-setting-group"><h2>Tampilan</h2>
            <PreferenceSelect label="Tema" value={settings.theme} options={themeOptions} onChange={theme => setSettings(previous => ({ ...previous, theme }))} />
            <PreferenceSelect label="Ukuran tulisan" value={settings.textSize} options={textOptions} onChange={textSize => setSettings(previous => ({ ...previous, textSize }))} />
          </div>
          <div className="sa-setting-group"><h2>Aplikasi</h2>
            {pwa.canInstall && <button className="secondary-button cursor-interaction" onClick={() => void pwa.install()}><Download size={20} aria-hidden="true" />Pasang aplikasi</button>}
            {!pwa.installed && !pwa.canInstall && <p className="setting-note">Untuk memasang, gunakan menu browser “Tambahkan ke layar utama”.</p>}
            {pwa.updateAvailable && <button className="secondary-button cursor-interaction" disabled={busy} onClick={pwa.update}>Perbarui aplikasi</button>}
            {pwa.updateAvailable && busy && <p className="setting-note">Hentikan pemantauan sebelum memperbarui.</p>}
          </div>
        </section>}
      </main>
      {alert && <AlertOverlay label={alert} preferences={{ ...settings, vibrate: settings.vibrate && vibrationSupported }} onDismiss={() => setAlert(null)} />}
    </div>
  </div>;
}

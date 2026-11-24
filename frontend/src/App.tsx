import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, AudioLines, Download, LoaderCircle, Mic, Play, RefreshCw, Scan, Settings as SettingsIcon, ShieldCheck, Square, Upload, Vibrate } from 'lucide-react';
import { AlertOverlay } from './components/AlertOverlay';
import { AudioVisual } from './components/AudioVisual';
import { UploadPage } from './components/UploadPage';
import { useMonitor } from './hooks/useMonitor';
import { usePwa } from './hooks/usePwa';
import { useSettings } from './hooks/useSettings';
import type { SirenLabel } from './lib/contracts';

type Page = 'monitor' | 'settings' | 'upload';
type Alert = { label: SirenLabel; test: boolean };

export default function App() {
  const [page, setPage] = useState<Page>('monitor');
  const [alert, setAlert] = useState<Alert | null>(null);
  const { settings, setSettings, vibrationSupported } = useSettings();
  const onAlert = useCallback((label: SirenLabel) => setAlert(previous => previous ?? { label, test: false }), []);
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
    if (next === 'upload') monitor.stop();
    setPage(next);
    requestAnimationFrame(() => { if (next === 'monitor') settingsButton.current?.focus(); else back.current?.focus(); });
  };
  const change = (key: 'flash' | 'vibrate' | 'contrast', checked: boolean) => setSettings(previous => ({ ...previous, [key]: checked }));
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
    <div className="sa-app" data-theme={settings.theme} data-contrast={settings.contrast} data-active={monitor.active} style={{ '--sa-size': `${settings.textSize}px` } as CSSProperties}>
      <header className="sa-header">
        {page === 'monitor' ? <span className="sa-brand-mark" aria-hidden="true"><AudioLines className="sa-icon" /></span> : <button ref={back} className="sa-icon-button cursor-interaction" aria-label="Kembali" onClick={() => navigate(page === 'upload' ? 'settings' : 'monitor')}><ArrowLeft className="sa-icon" aria-hidden="true" /></button>}
        <p className="sa-name">{page === 'monitor' ? 'SirenAlert' : page === 'settings' ? 'Pengaturan' : 'Uji audio'}</p>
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
          <p className="sa-footnote">{monitor.active ? 'Biarkan aplikasi tetap terbuka.' : 'Audio diproses di perangkat.'}</p>
          {monitor.modelState.kind !== 'ready' && <div className={`notice ${monitor.modelState.kind === 'error' ? 'is-error' : ''}`} role="status"><p>{monitor.modelState.message}</p>{monitor.modelState.kind === 'error' && <button className="text-button cursor-interaction" onClick={monitor.reload}><RefreshCw size={18} aria-hidden="true" />Muat ulang model</button>}</div>}
          {ready && (!online || monitor.modelState.cached) && <p className="notice" role="status">{!online ? 'Offline · model tersedia di perangkat.' : 'Menggunakan model tersimpan di perangkat.'}</p>}
          {monitor.error && <p className="notice is-error" role="alert">{monitor.error}</p>}
        </section>}

        {page === 'settings' && <section aria-label="Pengaturan aplikasi">
          <div className="sa-setting-group"><h2>Peringatan</h2>
            <label className="sa-setting"><span>Kilatan layar</span><input className="sa-toggle cursor-interaction" role="switch" type="checkbox" checked={settings.flash} onChange={event => change('flash', event.target.checked)} /></label>
            <label className="sa-setting"><span>Getaran<small>{vibrationSupported ? 'Jika didukung perangkat.' : 'Browser ini tidak mendukung getaran.'}</small></span><input className="sa-toggle cursor-interaction" role="switch" type="checkbox" checked={settings.vibrate && vibrationSupported} disabled={!vibrationSupported} onChange={event => change('vibrate', event.target.checked)} /></label>
            {!settings.flash && (!settings.vibrate || !vibrationSupported) && <p className="sa-warning">Peringatan tetap muncul di layar.</p>}
            <button className="secondary-button cursor-interaction" onClick={() => setAlert({ label: 'ambulance', test: true })}>Uji peringatan</button>
          </div>
          <div className="sa-setting-group"><h2>Tampilan</h2>
            <label className="sa-setting"><span>Kontras tinggi</span><input className="sa-toggle cursor-interaction" role="switch" type="checkbox" checked={settings.contrast} onChange={event => change('contrast', event.target.checked)} /></label>
            <label className="sa-setting sa-theme-row"><span>Tema</span><select className="sa-select" value={settings.theme} onChange={event => setSettings(previous => ({ ...previous, theme: event.target.value as 'auto' | 'light' | 'dark' }))}><option value="auto">Ikuti perangkat</option><option value="light">Terang</option><option value="dark">Gelap</option></select></label>
            <label className="sa-setting sa-theme-row"><span>Ukuran tulisan</span><select className="sa-select" value={settings.textSize} onChange={event => setSettings(previous => ({ ...previous, textSize: Number(event.target.value) }))}><option value="18">Besar</option><option value="20">Lebih besar</option><option value="22">Terbesar</option></select></label>
          </div>
          <div className="sa-setting-group"><h2>Aplikasi</h2>
            <div className="privacy-note"><ShieldCheck size={22} aria-hidden="true" /><p>Audio mikrofon dianalisis di perangkat dan tidak dikirim ke server.</p></div>
            <button className="secondary-button cursor-interaction" onClick={() => navigate('upload')}><Upload size={20} aria-hidden="true" />Uji file audio</button>
            {pwa.canInstall && <button className="secondary-button cursor-interaction" onClick={() => void pwa.install()}><Download size={20} aria-hidden="true" />Pasang aplikasi</button>}
            {!pwa.installed && !pwa.canInstall && <p className="setting-note">Untuk memasang, gunakan menu browser “Tambahkan ke layar utama”.</p>}
            {pwa.updateAvailable && <button className="secondary-button cursor-interaction" disabled={busy} onClick={pwa.update}>Perbarui aplikasi</button>}
            {pwa.updateAvailable && busy && <p className="setting-note">Hentikan pemantauan sebelum memperbarui.</p>}
          </div>
        </section>}
        {page === 'upload' && <UploadPage />}
      </main>
      {alert && <AlertOverlay label={alert.label} test={alert.test} preferences={{ ...settings, vibrate: settings.vibrate && vibrationSupported }} onDismiss={() => setAlert(null)} />}
    </div>
  </div>;
}

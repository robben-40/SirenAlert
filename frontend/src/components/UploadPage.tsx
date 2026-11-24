import { useEffect, useRef, useState } from 'react';
import { FileAudio, LoaderCircle, Upload } from 'lucide-react';
import { uploadAudio } from '../lib/api';
import { labelText, type UploadResult } from '../lib/contracts';

export function UploadPage() {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const submit = async () => {
    if (!file) return;
    setError(''); setResult(null);
    if (!/\.wav$/i.test(file.name) || !file.size || file.size > 8 * 1024 * 1024) {
      setError('Pilih file WAV PCM 16-bit dengan ukuran maksimal 8 MB.'); return;
    }
    setLoading(true);
    const controller = new AbortController();
    pending.current = controller;
    const timeout = setTimeout(() => controller.abort(), 120000);
    try { setResult(await uploadAudio(file, controller.signal)); }
    catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Analisis gagal.');
      else setError('Analisis dibatalkan atau membutuhkan waktu terlalu lama.');
    } finally { clearTimeout(timeout); setLoading(false); }
  };
  const strongest = result?.predictions.reduce((best, item) => item.confidence > best.confidence ? item : best, result.predictions[0]);
  return <section aria-labelledby="upload-title" className="upload-page">
    <h1 className="sa-screen-title" id="upload-title">Uji file audio</h1>
    <p className="section-description">Jalur cadangan. File yang kamu pilih dikirim ke server untuk dianalisis, tanpa disimpan.</p>
    <label className="file-picker"><FileAudio aria-hidden="true" /><strong>Pilih file WAV</strong><span>PCM 16-bit · maksimal 30 detik / 8 MB</span>
      <input type="file" accept=".wav,audio/wav,audio/x-wav" disabled={loading} onChange={event => { setFile(event.target.files?.[0] ?? null); setResult(null); setError(''); }} />
    </label>
    {file && <p className="selected-file">{file.name}</p>}
    <button className="sa-primary cursor-interaction" disabled={!file || loading} onClick={() => void submit()}>{loading ? <LoaderCircle className="spin" aria-hidden="true" /> : <Upload aria-hidden="true" />}{loading ? 'Menganalisis…' : 'Analisis file'}</button>
    {error && <p className="notice is-error" role="alert">{error}</p>}
    {result && strongest && <section className="upload-result" aria-label="Hasil analisis" aria-live="polite">
      <h2>{result.siren_detected ? 'Sirene terkonfirmasi' : 'Belum ada sirene terkonfirmasi'}</h2>
      <p>Prediksi terkuat: <strong>{labelText[strongest.label]}</strong> ({Math.round(strongest.confidence * 100)}%).</p>
      {!result.siren_detected && <p>Prediksi belum memenuhi syarat beberapa jendela sirene berturut-turut.</p>}
      <details><summary>Detail {result.predictions.length} prediksi</summary><ol>{result.predictions.map(item => <li key={item.offset_seconds}>{item.offset_seconds}–{item.offset_seconds + 3} detik: {labelText[item.label]} ({Math.round(item.confidence * 100)}%)</li>)}</ol></details>
    </section>}
  </section>;
}

# Arsitektur SirenAlert

## Kesesuaian dengan proposal

| Rencana proposal | Implementasi |
| --- | --- |
| PWA melalui HTTPS | React + TypeScript + Vite, manifest, ikon instalasi, service worker |
| Window 3 detik, hop 1 detik | Ring buffer AudioWorklet; ukuran dihitung dari sample rate aktual |
| Audio mono 16 kHz | Web Audio meminta 16 kHz; resampling lokal jika perangkat memakai rate lain |
| Log-mel 64–128 bands; 224 × 224 | FFT/Hann, Slaney mel filters, power-to-dB, resize bilinear; seluruhnya di Web Worker |
| Inferensi di perangkat | ONNX Runtime Web CPU/WASM, satu thread agar tidak memerlukan cross-origin isolation |
| Ambulance, firetruck, traffic | Mapping eksplisit dari metadata, tidak mengasumsikan urutan kelas |
| Konfirmasi beberapa window | Default 3 prediksi kelas sirene yang sama, confidence ≥ 0.8, cooldown 10 detik |
| Peringatan visual dan getaran | Layar peringatan, kilatan terbatas, Vibration API bila didukung, toggle yang jelas |
| Unggah audio sebagai demo cadangan | Endpoint POST WAV FastAPI terpisah dari UI utama; Docker siap untuk Hugging Face Spaces |

Threshold, jumlah konfirmasi, dan cooldown adalah **nilai awal**, bukan hasil validasi model.
Kalibrasi melalui pengujian validation set dan pengukuran alert delay sebagaimana proposal.
Jendela yang terlewat, confidence rendah, perubahan kelas, traffic, atau jeda terlalu lama
memutus konfirmasi. Cooldown mencegah peringatan berulang untuk sirene yang sama.

Tidak ada perubahan pada notebook/training. Notebook saat ini hanya berisi judul, sehingga
parameter preprocessing aktual belum ditentukan oleh tim training.

## Batas frontend/backend

Frontend bertanggung jawab atas izin dan lifecycle mikrofon, pembentukan window,
preprocessing, inferensi, konfirmasi per sesi, dan peringatan. Audio hanya berada sementara
di RAM; tidak ditulis ke localStorage, IndexedDB, service worker cache, atau dikirim ke API.

Backend mendistribusikan model dan konfigurasi tervalidasi, menghitung checksum SHA-256,
dan menjalankan inferensi **hanya** untuk file yang secara eksplisit diunggah pengguna.
Menu unggah tidak ditampilkan dalam aplikasi utama. Endpoint cadangan tetap tersedia untuk
integrasi/demo terpisah. File unggahan diproses di memori, maksimal WAV PCM 16-bit
mono/stereo 30 detik / 8 MB.
Hasil setiap unggahan dihitung secara terpisah, sehingga konfirmasi tidak tercampur antar pengguna.

Endpoint:

| Endpoint | Fungsi |
| --- | --- |
| `GET /api/v1/status` | Readiness model, metadata, checksum, dan kebijakan konfirmasi; tidak di-cache |
| `GET /api/v1/model` | Unduh satu file model ONNX; checksum diverifikasi frontend |
| `POST /api/v1/predict` | Body WAV mentah dengan `Content-Type: audio/wav`, khusus unggah cadangan |
| `/docs` | Dokumentasi OpenAPI FastAPI |

Respons upload berisi `predictions` untuk setiap window, `siren_detected`, dan `confirmed_label`.
File 3 detik hanya menghasilkan satu prediksi, sehingga belum memenuhi 3 konfirmasi.
File 5 detik menghasilkan window pada offset 0, 1, dan 2 detik.
Audio pendek di-pad; trailing audio yang lebih pendek daripada satu window tidak menambah konfirmasi.

## Kontrak model dan preprocessing

Gunakan `models/sirenalert.example.json` sebagai **contoh format**, bukan bukti preprocessing
training sudah cocok. Metadata ditolak jika urutan kelas, dimensi, nama input/output, atau
normalisasinya tidak sesuai. File model tidak dimasukkan ke Git karena `.onnx` diabaikan.

Kontrak yang didukung:

- Input satu tensor float32 `[1, C, 224, 224]` (NCHW) atau `[1, 224, 224, C]` (NHWC), C = 1 atau 3.
- Output satu tensor float32 `[1, 3]`, berupa logits atau probabilitas sesuai `output_kind`.
- Satu file ONNX dengan bobot embedded. Operator harus didukung ONNX Runtime Web WASM.
- Log-mel: periodic Hann, FFT 512/1024/2048, `center=True`, reflect padding,
  power 2, Slaney mel scale dan area normalization, dB relatif maksimum tiap window.
- Normalisasi `db_minmax`: `(dB + top_db) / top_db`, dibatasi 0–1.
- Normalisasi `imagenet`: setelah `db_minmax`, repeat 3 kanal dan normalisasi mean
  `[0.485, 0.456, 0.406]`, std `[0.229, 0.224, 0.225]`.
- Resize: bilinear half-pixel coordinates dengan edge clamping. Tidak menggunakan colormap,
  screenshot plot, sumbu, JPEG, atau image flip.

Python training/fallback dapat mengimpor:

```python
from backend.app.config import ModelConfig
from backend.app.preprocessing import audio_to_tensor

config = ModelConfig.model_validate_json(open("models/sirenalert.json").read())
tensor = audio_to_tensor(audio_mono, sample_rate, config)
```

Implementasi TypeScript ada di `frontend/src/lib/spectrogram.ts`. Golden fixtures membandingkan
hasil browser dengan Python/librosa untuk NCHW/ImageNet/128 mel dan NHWC/minmax/64 mel.
Jika preprocessing sengaja berubah, perbarui kedua implementasi dan jalankan dari root:

```powershell
.\.venv\Scripts\python.exe -m scripts.generate_dsp_fixtures
```

Model CNN/CRNN lain harus diekspor mengikuti kontrak tersebut atau adapter perlu disesuaikan.
Tidak ada pemilihan arsitektur pemenang atau training model di dalam pekerjaan frontend/backend ini.

Untuk mengecek kompatibilitas operator dengan runtime WASM yang dipakai frontend (bukan akurasi),
jalankan dari folder `frontend`:

```powershell
node scripts/check-onnx.mjs ../models/sirenalert.onnx ../models/sirenalert.json
```

## Offline dan lifecycle

Service worker menyimpan app shell, ikon, worker, AudioWorklet, dan runtime WASM.
IndexedDB menyimpan **model dan metadata saja** setelah file lolos checksum dan berhasil dimuat.
Jika layanan tidak dapat dihubungi, model tersimpan dapat digunakan. Penggunaan pertama tetap
membutuhkan koneksi dan model terlatih yang valid. Storage yang penuh/dihapus dapat meniadakan cache.
API dan unggahan audio tidak dimasukkan ke cache service worker.

Pemantauan dihentikan ketika aplikasi disembunyikan, mikrofon terputus, atau audio context terjeda.
Pengguna harus menekan Mulai lagi. Aplikasi meminta Screen Wake Lock bila tersedia, namun tidak
menjanjikan deteksi saat layar dikunci atau aplikasi ditutup. Hasil inferensi dari sesi yang telah
dihentikan diabaikan. Backlog tidak ditumpuk; window yang terlewat memutus konfirmasi.

Getaran bergantung browser/perangkat. Jika API tidak tersedia, switch dinonaktifkan dan diberi
label. Peringatan layar tetap ditampilkan walaupun kilatan/getaran dimatikan. Preferensi reduced
motion meniadakan kilatan; peringatan tetap jelas secara statis.

## Deployment

### Vercel frontend

- Root directory: `frontend`; build: `npm run build`; output: `dist`.
- Environment `VITE_API_BASE_URL=https://your-backend.example` tanpa trailing slash.
- URL API adalah konfigurasi publik; jangan menaruh rahasia di variabel `VITE_*`.
- Tambahkan origin Vercel yang dipakai ke `SIRENALERT_ALLOWED_ORIGINS` pada backend.
- `frontend/vercel.json` mengatur cache service worker dan header dasar.

### Backend / Hugging Face Spaces

Root Dockerfile membangun frontend dan memasukkannya bersama FastAPI pada domain backend.
Endpoint unggah cadangan dapat dipakai oleh integrasi/demo terpisah; aplikasi utama tidak
menampilkan menu unggah. Port default 7860; dapat diubah lewat `PORT`.

```powershell
docker build -t sirenalert .
docker run --rm -p 7860:7860 -e SIRENALERT_ALLOWED_ORIGINS=https://your-frontend.vercel.app sirenalert
```

Untuk Spaces gunakan SDK Docker dan port 7860. Sertakan model ONNX + metadata asli dalam
deployment privat/publik yang dipilih pemilik proyek; jangan mengganti model asli dengan fixture tes.
Jika file model dipasang sesudah startup, restart backend agar session dan checksum diperbarui.
Frontend tidak otomatis berpindah ke inferensi server ketika offline/browser gagal; unggah tetap opt-in.

## Verifikasi

- Tes backend memakai graph ONNX sintetis sementara untuk mengecek kontrak dan alur API.
  Graph itu bukan classifier terlatih dan tidak didistribusikan sebagai model aplikasi.
- Tes frontend mencakup ring buffer, hop audio, parity DSP, konfirmasi/cooldown, dan lifecycle sesi.
- Akurasi, noise robustness, latensi pada HP, konsumsi baterai, instalasi iOS/Android, dan perilaku
  mikrofon nyata tetap harus diuji dengan model asli dan perangkat target.

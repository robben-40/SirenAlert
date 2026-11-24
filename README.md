# SirenAlert

**SirenAlert: Real-Time Emergency Vehicle Siren Detection for Hearing-Impaired and Headphone Users Using Deep Learning on Mel-Spectrograms**

### Datasets
- **Primary (Train / Val / Test — 70 / 15 / 15):** [Emergency Vehicle Siren Sounds (Kaggle)](https://www.kaggle.com/datasets/vishnu0399/emergency-vehicle-siren-sounds) — 600 × 3s WAV clips across 3 classes (`ambulance`, `firetruck`, `traffic`).
- **Secondary (External Test Set Only):** [Large-Scale Audio Dataset (Asif et al., 2022)](https://github.com/tabarkarajab/Large-Scale-Audio-dataset) — ~1,800 clips mapped to 2 classes (`siren` vs. `traffic`) for domain-shift evaluation.


## Planned Experiments (E1–E8)

| ID | Variable | Values |
|----|----------|--------|
| E1 | Learning rate | `1e-3`, `1e-4`, `1e-5` |
| E2 | Batch size | `16`, `32`, `64` |
| E3 | Data augmentation | None, Noise + shift, Noise + shift + masking |
| E4 | Optimizer | SGD (m=0.0), SGD (m=0.9), Adam |
| E5 | Architecture | Custom CNN, CRNN, ResNet50, EfficientNetV2-S |
| E6 | Transfer learning | From scratch, Pretrained head only, Full fine-tuning |
| E7 | Training duration | 10, 20, 30 epochs |
| E8 | Regularization | Dropout `0 / 0.3 / 0.5`, Weight decay `0 / 1e-4` |

## Aplikasi frontend dan backend

Implementasi mengikuti arsitektur deployment proposal:

```mermaid
flowchart LR
  Mic[Mikrofon HP] --> Window[AudioWorklet: 3 detik, hop 1 detik]
  Window --> Mel[Log-mel spektrogram di Web Worker]
  Mel --> Model[ONNX Runtime Web di perangkat]
  Model --> Gate[Konfirmasi prediksi berurutan]
  Gate --> Alert[Peringatan visual dan getaran]
  API[Backend FastAPI] -->|GET model + konfigurasi| Model
  Upload[Unggah WAV secara manual] -->|POST khusus fallback| API
```

Audio mikrofon **tidak dikirim ke backend**. Backend menyediakan file model, konfigurasi
preprocessing, dan jalur unggah WAV cadangan. Tidak ada riwayat, akun, atau penyimpanan audio.

### Menjalankan lokal

Prasyarat: Node.js 22.12+ dan Python 3.10+.

Terminal backend, dari root repository:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
Copy-Item backend/.env.example backend/.env
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --reload --port 8000
```

Terminal frontend:

```powershell
cd frontend
npm ci
npm run dev
```

Buka **http://localhost:5173**. Dokumentasi API tersedia di **http://localhost:8000/docs**.
Pengujian mikrofon di HP membutuhkan HTTPS; alamat LAN HTTP biasa tidak cukup.

Model terlatih belum ada di repository. Aplikasi tetap dapat dibuka untuk mencoba tampilan,
pengaturan, dan tombol **Uji peringatan**. Pemantauan nyata akan dinonaktifkan dengan pesan
yang jelas sampai model valid dipasang; tidak ada prediksi acak atau model dummy dalam aplikasi.

### Memasang model hasil training

1. Ekspor model ke **satu file ONNX**, misalnya `models/sirenalert.onnx`.
   Jika menggunakan PyTorch exporter, gunakan `external_data=False` agar bobot ikut dalam file.
   Model boleh memakai bobot terkuantisasi, tetapi kontrak input/output tetap float32.
2. Salin `models/sirenalert.example.json` menjadi `models/sirenalert.json`.
3. Isi nama/version model, nama input/output, dan **urutan kelas hasil training**.
   Sesuaikan parameter preprocessing dengan training. Jangan menganggap urutan kelas otomatis alfabetis.
4. Restart backend, lalu pilih **Muat ulang model** di aplikasi.

Kontrak lengkap dan panduan deployment: [docs/architecture.md](docs/architecture.md).

### Pengujian dan build

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest backend/tests -q
cd frontend
npm test
npm run build
npm run preview
```

Build menghasilkan PWA di `frontend/dist`: manifest, ikon, AudioWorklet, runtime WASM lokal,
Web Worker, dan service worker. Model tersimpan terpisah di IndexedDB setelah berhasil dimuat.
Pembaruan aplikasi tidak memaksa reload ketika pemantauan sedang berlangsung.

Untuk frontend Vercel, gunakan root directory `frontend`, build `npm run build`, output `dist`,
dan atur `VITE_API_BASE_URL` ke URL HTTPS backend. Root `Dockerfile` menyiapkan frontend + backend
untuk jalur demo Hugging Face Spaces (port 7860).

import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { getModelStatus } from '../lib/api';
import { validateConfig, validatePolicy, type ModelStatus, type WorkerRequest, type WorkerResponse } from '../lib/contracts';
import { readCachedModel, verifyModel, writeCachedModel, type CachedModel } from '../lib/model-cache';
import { Spectrogram, decodePrediction } from '../lib/spectrogram';

const send = (message: WorkerResponse) => self.postMessage(message);
let session: ort.InferenceSession | undefined;
let model: ModelStatus | undefined;
let spectrogram: Spectrogram | undefined;

async function load(apiBase: string) {
  send({ type: 'loading', message: 'Menyiapkan model di perangkat…' });
  let cached: CachedModel | undefined;
  try { cached = await readCachedModel(); } catch { /* Storage may be disabled or full. */ }
  let available: ModelStatus;
  let fromCache = false;
  try {
    available = await getModelStatus(apiBase, AbortSignal.timeout(8000));
  } catch {
    if (!cached) throw new Error('Layanan model belum tersambung. Coba lagi saat terhubung ke internet.');
    available = cached.status;
    fromCache = true;
  }
  if (!available.ready || !available.config) throw new Error(available.message || 'Model deteksi belum tersedia.');
  validateConfig(available.config);
  validatePolicy(available.alert_policy);
  let bytes: ArrayBuffer | undefined;
  if (cached?.status.sha256 === available.sha256) {
    try { await verifyModel(cached.bytes, available.sha256); bytes = cached.bytes; }
    catch {
      if (fromCache) throw new Error('Model tersimpan rusak. Hubungkan ke internet untuk mengunduh ulang.');
    }
  }
  if (!bytes) {
    send({ type: 'loading', message: 'Mengunduh model untuk pemrosesan di perangkat…' });
    const response = await fetch(`${apiBase}/api/v1/model`, { signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new Error('Model belum dapat diunduh. Silakan coba lagi.');
    bytes = await response.arrayBuffer();
  }
  await verifyModel(bytes, available.sha256);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.origin).href };
  session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
  if (session.inputNames.length !== 1 || session.inputNames[0] !== available.config.input_name ||
      !session.outputNames.includes(available.config.output_name)) {
    await session.release();
    session = undefined;
    throw new Error('Model dan konfigurasi tidak cocok. Hubungi pengelola model.');
  }
  model = available;
  spectrogram = new Spectrogram(available.config);
  try { await writeCachedModel({ status: available, bytes }); } catch { /* Live mode still works without offline storage. */ }
  send({ type: 'ready', status: available, cached: fromCache });
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  try {
    const message = event.data;
    if (message.type === 'load') {
      await load(message.apiBase);
    } else {
      if (!session || !spectrogram || !model?.config) throw new Error('Model belum siap.');
      const started = performance.now();
      const { data, shape } = spectrogram.transform(message.samples);
      const output = await session.run({ [model.config.input_name]: new ort.Tensor('float32', data, shape) });
      const tensor = output[model.config.output_name];
      if (tensor.dims.length !== 2 || tensor.dims[0] !== 1 || tensor.dims[1] !== 3 || tensor.type !== 'float32') {
        throw new Error('Output model tidak sesuai konfigurasi.');
      }
      send({
        type: 'prediction', sequence: message.sequence, capturedAt: message.capturedAt, sessionId: message.sessionId,
        prediction: decodePrediction(tensor.data as Float32Array, model.config, performance.now() - started),
      });
    }
  } catch (error) {
    console.error('SirenAlert detector:', error);
    send({ type: 'error', sessionId: event.data.type === 'predict' ? event.data.sessionId : undefined,
      message: error instanceof Error ? error.message : 'Model tidak dapat dijalankan pada perangkat ini.' });
  }
};

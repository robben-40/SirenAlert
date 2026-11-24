export const LABELS = ['ambulance', 'firetruck', 'traffic'] as const;
export type Label = typeof LABELS[number];
export type SirenLabel = Exclude<Label, 'traffic'>;

export interface ModelConfig {
  version: 1;
  model_id: string;
  labels: Label[];
  input_name: string;
  output_name: string;
  output_kind: 'logits' | 'probabilities';
  sample_rate: 16000;
  window_seconds: 3;
  hop_seconds: 1;
  n_fft: 512 | 1024 | 2048;
  hop_length: number;
  n_mels: 64 | 128;
  f_min: number;
  f_max: number;
  top_db: number;
  image_width: 224;
  image_height: 224;
  channels: 1 | 3;
  layout: 'NCHW' | 'NHWC';
  normalization: 'db_minmax' | 'imagenet';
}

export interface AlertPolicy {
  confidence_threshold: number;
  consecutive_windows: number;
  cooldown_seconds: number;
  max_gap_seconds: number;
}

export interface ModelStatus {
  ready: boolean;
  message: string;
  mode: 'on-device';
  sha256: string | null;
  config: ModelConfig | null;
  alert_policy: AlertPolicy;
}

export interface Prediction {
  label: Label;
  confidence: number;
  probabilities: Record<Label, number>;
  inference_ms: number;
}

export interface UploadResult {
  model_id: string;
  duration_seconds: number;
  predictions: (Prediction & { offset_seconds: number })[];
  siren_detected: boolean;
  confirmed_label: SirenLabel | null;
}

export type WorkerRequest =
  | { type: 'load'; apiBase: string }
  | { type: 'predict'; samples: Float32Array; sequence: number; capturedAt: number; sessionId: number };
export type WorkerResponse =
  | { type: 'loading'; message: string }
  | { type: 'ready'; status: ModelStatus; cached: boolean }
  | { type: 'prediction'; prediction: Prediction; sequence: number; capturedAt: number; sessionId: number }
  | { type: 'error'; message: string; sessionId?: number };

export function validateConfig(config: ModelConfig): void {
  const fail = () => { throw new Error('Konfigurasi model tidak sesuai dengan aplikasi.'); };
  if (!config || config.version !== 1 || config.sample_rate !== 16000 ||
      config.window_seconds !== 3 || config.hop_seconds !== 1 ||
      config.image_width !== 224 || config.image_height !== 224 ||
      !Array.isArray(config.labels) || config.labels.length !== 3 ||
      new Set(config.labels).size !== 3 || !LABELS.every(label => config.labels.includes(label)) ||
      ![512, 1024, 2048].includes(config.n_fft) || ![64, 128].includes(config.n_mels) ||
      ![1, 3].includes(config.channels) || !['NCHW', 'NHWC'].includes(config.layout) ||
      !['db_minmax', 'imagenet'].includes(config.normalization) ||
      !['logits', 'probabilities'].includes(config.output_kind) ||
      !config.input_name || !config.output_name || !config.model_id) fail();
  if (!Number.isInteger(config.hop_length) || config.hop_length < 32 || config.hop_length > config.n_fft ||
      !Number.isFinite(config.top_db) || config.top_db <= 0 || config.top_db > 120 ||
      !Number.isFinite(config.f_min) || !Number.isFinite(config.f_max) ||
      config.f_min < 0 || config.f_min >= config.f_max || config.f_max > 8000 ||
      (config.normalization === 'imagenet' && config.channels !== 3)) fail();
}

export function validatePolicy(policy: AlertPolicy): void {
  if (!policy || !Number.isFinite(policy.confidence_threshold) ||
      policy.confidence_threshold < 0.5 || policy.confidence_threshold > 1 ||
      !Number.isInteger(policy.consecutive_windows) || policy.consecutive_windows < 2 ||
      policy.consecutive_windows > 10 || !Number.isFinite(policy.cooldown_seconds) ||
      policy.cooldown_seconds < 0 || policy.cooldown_seconds > 120 ||
      !Number.isFinite(policy.max_gap_seconds) || policy.max_gap_seconds < 1 || policy.max_gap_seconds > 10) {
    throw new Error('Konfigurasi peringatan tidak valid.');
  }
}

export const labelText: Record<Label, string> = {
  ambulance: 'Ambulans', firetruck: 'Pemadam kebakaran', traffic: 'Lalu lintas',
};

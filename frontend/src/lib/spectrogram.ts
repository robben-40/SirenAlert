import type { ModelConfig, Prediction } from './contracts';

function fftPower(frame: Float64Array): Float64Array {
  const n = frame.length;
  const re = frame.slice();
  const im = new Float64Array(n);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let size = 2; size <= n; size *= 2) {
    const angle = -2 * Math.PI / size;
    const wr = Math.cos(angle), wi = Math.sin(angle);
    for (let start = 0; start < n; start += size) {
      let ur = 1, ui = 0;
      for (let j = 0; j < size / 2; j++) {
        const a = start + j, b = a + size / 2;
        const tr = ur * re[b] - ui * im[b], ti = ur * im[b] + ui * re[b];
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        [ur, ui] = [ur * wr - ui * wi, ur * wi + ui * wr];
      }
    }
  }
  return Float64Array.from({ length: n / 2 + 1 }, (_, i) => re[i] ** 2 + im[i] ** 2);
}

const hzToMel = (hz: number) => hz < 1000 ? hz / (200 / 3) : 15 + Math.log(hz / 1000) / (Math.log(6.4) / 27);
const melToHz = (mel: number) => mel < 15 ? mel * (200 / 3) : 1000 * Math.exp((mel - 15) * (Math.log(6.4) / 27));

export class Spectrogram {
  private readonly filters: Float32Array[];
  private readonly hann: Float64Array;

  constructor(private readonly config: ModelConfig) {
    const { n_fft: fft, n_mels: bands, f_min: min, f_max: max, sample_rate: rate } = config;
    this.hann = Float64Array.from({ length: fft }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / fft));
    const melMin = hzToMel(min), melMax = hzToMel(max);
    const edges = Array.from({ length: bands + 2 }, (_, i) => melToHz(melMin + (melMax - melMin) * i / (bands + 1)));
    this.filters = Array.from({ length: bands }, (_, m) => Float32Array.from(
      { length: fft / 2 + 1 }, (_, bin) => {
        const frequency = bin * rate / fft;
        const triangle = Math.max(0, Math.min(
          (frequency - edges[m]) / (edges[m + 1] - edges[m]),
          (edges[m + 2] - frequency) / (edges[m + 2] - edges[m + 1]),
        ));
        return triangle * 2 / (edges[m + 2] - edges[m]);
      },
    ));
  }

  transform(audio: Float32Array): { data: Float32Array; shape: number[] } {
    const c = this.config;
    const size = c.sample_rate * c.window_seconds;
    if (audio.length !== size) throw new Error('Jendela audio harus tepat 3 detik pada 16 kHz.');
    const frames = 1 + Math.floor(size / c.hop_length);
    const mel = new Float64Array(c.n_mels * frames);
    const frame = new Float64Array(c.n_fft);
    let maxPower = 1e-10;
    for (let t = 0; t < frames; t++) {
      for (let j = 0; j < c.n_fft; j++) {
        let index = t * c.hop_length + j - c.n_fft / 2;
        if (index < 0) index = -index;
        if (index >= size) index = 2 * size - 2 - index;
        frame[j] = audio[index] * this.hann[j];
      }
      const power = fftPower(frame);
      for (let m = 0; m < c.n_mels; m++) {
        let value = 0;
        for (let bin = 0; bin < power.length; bin++) value += power[bin] * this.filters[m][bin];
        mel[m * frames + t] = value;
        maxPower = Math.max(maxPower, value);
      }
    }
    const reference = 10 * Math.log10(maxPower);
    if (c.normalization === 'zscore') {
      let sum = 0;
      for (let i = 0; i < mel.length; i++) {
        const db = Math.max(-c.top_db, 10 * Math.log10(Math.max(1e-10, mel[i])) - reference);
        mel[i] = db;
        sum += db;
      }
      const mean = sum / mel.length;
      let variance = 0;
      for (let i = 0; i < mel.length; i++) variance += (mel[i] - mean) ** 2;
      const denom = Math.sqrt(variance / mel.length) + 1e-6;
      for (let i = 0; i < mel.length; i++) mel[i] = (mel[i] - mean) / denom;
    } else {
      for (let i = 0; i < mel.length; i++) {
        const db = Math.max(-c.top_db, 10 * Math.log10(Math.max(1e-10, mel[i])) - reference);
        mel[i] = Math.max(0, Math.min(1, (db + c.top_db) / c.top_db));
      }
    }
    const height = c.image_height, width = c.image_width;
    const data = new Float32Array(c.channels * height * width);
    const means = [0.485, 0.456, 0.406], stds = [0.229, 0.224, 0.225];
    for (let y = 0; y < height; y++) {
      const fy = Math.max(0, Math.min(c.n_mels - 1, (y + 0.5) * c.n_mels / height - 0.5));
      const y0 = Math.floor(fy), y1 = Math.min(y0 + 1, c.n_mels - 1), wy = fy - y0;
      for (let x = 0; x < width; x++) {
        const fx = Math.max(0, Math.min(frames - 1, (x + 0.5) * frames / width - 0.5));
        const x0 = Math.floor(fx), x1 = Math.min(x0 + 1, frames - 1), wx = fx - x0;
        const top = mel[y0 * frames + x0] * (1 - wx) + mel[y0 * frames + x1] * wx;
        const bottom = mel[y1 * frames + x0] * (1 - wx) + mel[y1 * frames + x1] * wx;
        const value = Math.fround(top * (1 - wy) + bottom * wy);
        for (let channel = 0; channel < c.channels; channel++) {
          const index = c.layout === 'NCHW' ? channel * height * width + y * width + x : (y * width + x) * c.channels + channel;
          data[index] = c.normalization === 'imagenet' ? (value - means[channel]) / stds[channel] : value;
        }
      }
    }
    return { data, shape: c.layout === 'NCHW' ? [1, c.channels, height, width] : [1, height, width, c.channels] };
  }
}

export function decodePrediction(output: ArrayLike<number>, config: ModelConfig, elapsed: number): Prediction {
  if (output.length !== 3) throw new Error('Model harus menghasilkan tepat tiga kelas.');
  const values = Array.from(output);
  if (!values.every(Number.isFinite)) throw new Error('Output model tidak valid.');
  let probabilities: number[];
  if (config.output_kind === 'logits') {
    const max = Math.max(...values);
    const exp = values.map(value => Math.exp(value - max));
    const sum = exp.reduce((a, b) => a + b, 0);
    probabilities = exp.map(value => value / sum);
  } else {
    const sum = values.reduce((a, b) => a + b, 0);
    if (values.some(value => value < 0 || value > 1) || Math.abs(sum - 1) > 0.001) throw new Error('Probabilitas model tidak valid.');
    probabilities = values.map(value => value / sum);
  }
  const index = probabilities.indexOf(Math.max(...probabilities));
  return {
    label: config.labels[index], confidence: probabilities[index], inference_ms: elapsed,
    probabilities: Object.fromEntries(config.labels.map((label, i) => [label, probabilities[i]])) as Prediction['probabilities'],
  };
}

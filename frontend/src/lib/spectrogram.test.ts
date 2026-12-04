import { describe, expect, it } from 'vitest';
import fixtures from './fixtures/preprocessing.json';
import { Spectrogram, decodePrediction } from './spectrogram';
import { validateConfig, type ModelConfig } from './contracts';

function makeAudio() {
  let state = 17;
  return Float32Array.from({ length: 48000 }, (_, i) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const t = i / 16000;
    return 0.4 * Math.sin(2 * Math.PI * 440 * t) + 0.2 * Math.sin(2 * Math.PI * (730 * t + 90 * t * t)) + 0.05 * (state / 2 ** 32 - 0.5);
  });
}

describe('Python/browser preprocessing parity', () => {
  for (const fixture of fixtures) {
    it(`matches librosa, bilinear resize, and normalization (${fixture.config.layout}, ${fixture.config.n_mels} mel bands)`, () => {
      const config = fixture.config as ModelConfig;
      validateConfig(config);
      const tensor = new Spectrogram(config).transform(makeAudio());
      expect(tensor.shape).toEqual(fixture.shape);
      const errors = fixture.indices.map((index, i) => Math.abs(tensor.data[index] - fixture.values[i]));
      expect(Math.max(...errors)).toBeLessThan(0.0003);
    });
  }
  it('matches Python zscore normalization with f_min=20', () => {
    const config: ModelConfig = {
      version: 1,
      model_id: 'custom_cnn_e2_bs64_int8',
      labels: ['ambulance', 'firetruck', 'traffic'],
      input_name: 'input',
      output_name: 'logits',
      output_kind: 'logits',
      sample_rate: 16000,
      window_seconds: 3,
      hop_seconds: 1,
      n_fft: 1024,
      hop_length: 256,
      n_mels: 128,
      f_min: 20,
      f_max: 8000,
      top_db: 80,
      image_width: 224,
      image_height: 224,
      channels: 3,
      layout: 'NCHW',
      normalization: 'zscore',
    };
    validateConfig(config);
    const tensor = new Spectrogram(config).transform(makeAudio());
    expect(tensor.shape).toEqual([1, 3, 224, 224]);
    const indices = [0, 123, 5000, 25000, 50175, 100351, 150527];
    const expected = [
      2.493427276611328,
      -0.0812569260597229,
      -0.610500693321228,
      0.09951823204755783,
      -0.040079668164253235,
      -0.040079668164253235,
      -0.040079668164253235,
    ];
    const errors = indices.map((index, i) => Math.abs(tensor.data[index] - expected[i]));
    expect(Math.max(...errors)).toBeLessThan(0.0005);
  });
  it('uses manifest label order and rejects malformed outputs', () => {
    const config = { ...fixtures[0].config, labels: ['firetruck', 'traffic', 'ambulance'] } as ModelConfig;
    expect(decodePrediction([20, 0, -10], config, 1).label).toBe('firetruck');
    expect(() => decodePrediction([NaN, 0, 1], config, 1)).toThrow();
    expect(() => decodePrediction([0.4, 0.4, 0.4], { ...config, output_kind: 'probabilities' }, 1)).toThrow();
  });
});

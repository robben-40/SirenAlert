import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { expect, it } from 'vitest';

it('emits exact 3-second overlapping windows at a 1-second hop', () => {
  const output: { samples: Float32Array; sequence: number }[] = [];
  let Constructor: new () => { process(inputs: Float32Array[][]): boolean };
  class Processor { port = { postMessage: (data: typeof output[number]) => output.push(data) }; }
  const context = vm.createContext({ sampleRate: 16000, AudioWorkletProcessor: Processor, Float32Array,
    registerProcessor: (_: string, constructor: typeof Constructor) => { Constructor = constructor; } });
  vm.runInContext(readFileSync('public/worklets/audio-capture.js', 'utf8'), context);
  const processor = new Constructor!();
  for (let block = 0; block < 625; block++) {
    const samples = Float32Array.from({ length: 128 }, (_, i) => block * 128 + i);
    processor.process([[samples]]);
  }
  expect(output).toHaveLength(3);
  output.forEach(({ samples, sequence }, i) => {
    expect(sequence).toBe(i);
    expect(samples.length).toBe(48000);
    expect(samples[0]).toBe(i * 16000);
    expect(samples[47999]).toBe(i * 16000 + 47999);
  });
});

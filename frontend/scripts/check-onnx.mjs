// Operator/shape compatibility check, not an accuracy evaluation or siren prediction.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as ort from 'onnxruntime-web/wasm';

const [modelFile, configFile] = process.argv.slice(2);
if (!modelFile || !configFile) throw new Error('Usage: node scripts/check-onnx.mjs model.onnx model.json');
const config = JSON.parse(await readFile(configFile, 'utf8'));
const shape = config.layout === 'NCHW'
  ? [1, config.channels, config.image_height, config.image_width]
  : [1, config.image_height, config.image_width, config.channels];
ort.env.wasm.numThreads = 1;
// Node has no browser HTTP asset origin; supply the exact production WASM bytes directly.
ort.env.wasm.wasmBinary = new Uint8Array(await readFile(resolve('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm')));
const session = await ort.InferenceSession.create(new Uint8Array(await readFile(modelFile)), { executionProviders: ['wasm'] });
try {
  const result = await session.run({ [config.input_name]: new ort.Tensor('float32', new Float32Array(shape.reduce((a, b) => a * b, 1)), shape) });
  const output = result[config.output_name];
  if (!output || output.type !== 'float32' || output.dims.join(',') !== '1,3' || !Array.from(output.data).every(Number.isFinite)) {
    throw new Error('Expected finite float32 model output with shape [1, 3].');
  }
  console.log(`ONNX Runtime Web WASM compatibility passed: ${config.model_id}. This does not evaluate accuracy.`);
} finally { await session.release(); }

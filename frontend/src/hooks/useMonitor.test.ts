// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fixtures from '../lib/fixtures/preprocessing.json';
import type { ModelStatus, WorkerRequest, WorkerResponse } from '../lib/contracts';
import { useMonitor } from './useMonitor';

const fake = vi.hoisted(() => ({
  denied: false,
  captures: [] as { onWindow: (samples: Float32Array, sequence: number, at: number) => void; stop: ReturnType<typeof vi.fn> }[],
}));
vi.mock('../lib/capture', () => ({ AudioCapture: class {
  stop = vi.fn();
  constructor(public onWindow: (samples: Float32Array, sequence: number, at: number) => void) { fake.captures.push(this); }
  async start() { if (fake.denied) throw new DOMException('Denied', 'NotAllowedError'); }
} }));

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: (() => void) | null = null;
  messages: WorkerRequest[] = [];
  terminate = vi.fn();
  constructor() { FakeWorker.instances.push(this); }
  postMessage(message: WorkerRequest) { this.messages.push(message); }
  receive(message: WorkerResponse) { this.onmessage?.({ data: message } as MessageEvent<WorkerResponse>); }
}
const status = {
  ready: true, mode: 'on-device', message: 'Ready', sha256: 'a'.repeat(64),
  config: fixtures[0].config,
  alert_policy: { confidence_threshold: 0.8, consecutive_windows: 3, cooldown_seconds: 10, max_gap_seconds: 2.5 },
} as ModelStatus;

beforeEach(() => {
  fake.denied = false; fake.captures = []; FakeWorker.instances = [];
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  vi.stubGlobal('Worker', FakeWorker);
  vi.useFakeTimers();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

function makeReady() {
  const onAlert = vi.fn();
  const hook = renderHook(() => useMonitor(onAlert));
  const worker = FakeWorker.instances[0];
  act(() => worker.receive({ type: 'ready', status, cached: false }));
  return { ...hook, worker, onAlert };
}
function respond(worker: FakeWorker, request: Extract<WorkerRequest, { type: 'predict' }>) {
  act(() => worker.receive({
    type: 'prediction', sequence: request.sequence, capturedAt: request.capturedAt, sessionId: request.sessionId,
    prediction: { label: 'ambulance', confidence: 0.98, probabilities: { ambulance: 0.98, firetruck: 0.01, traffic: 0.01 }, inference_ms: 10 },
  }));
}
function sendWindow(worker: FakeWorker, sequence: number) {
  act(() => fake.captures.at(-1)!.onWindow(new Float32Array(48000), sequence, 3000 + sequence * 1000));
  return worker.messages.at(-1)! as Extract<WorkerRequest, { type: 'predict' }>;
}

describe('live monitoring lifecycle', () => {
  it('confirms locally without uploading microphone audio', async () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    const { result, worker, onAlert } = makeReady();
    await act(() => result.current.start());
    for (let i = 0; i < 3; i++) respond(worker, sendWindow(worker, i));
    expect(onAlert).toHaveBeenCalledWith('ambulance');
    expect(fetch).not.toHaveBeenCalled();
    act(() => result.current.stop());
    expect(fake.captures[0].stop).toHaveBeenCalled();
  });

  it('ignores results from a stopped session after a new session starts', async () => {
    const { result, worker, onAlert } = makeReady();
    await act(() => result.current.start());
    const stale = sendWindow(worker, 0);
    act(() => result.current.stop());
    await act(() => result.current.start());
    respond(worker, stale);
    act(() => worker.receive({ type: 'error', sessionId: stale.sessionId, message: 'Old session error' }));
    expect(onAlert).not.toHaveBeenCalled();
    expect(result.current.active).toBe(true);
    expect(result.current.candidate).toBe(false);
    respond(worker, sendWindow(worker, 0));
    respond(worker, sendWindow(worker, 1));
    expect(onAlert).not.toHaveBeenCalled();
    respond(worker, sendWindow(worker, 2));
    expect(onAlert).toHaveBeenCalledOnce();
  });

  it('stops and explains when the page is hidden', async () => {
    const { result } = makeReady();
    await act(() => result.current.start());
    act(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current.active).toBe(false);
    expect(fake.captures[0].stop).toHaveBeenCalled();
    expect(result.current.error).toContain('tidak terlihat');
  });

  it('does not silently claim monitoring works when inference cannot keep up', async () => {
    const { result, worker, onAlert } = makeReady();
    await act(() => result.current.start());
    sendWindow(worker, 0);
    sendWindow(worker, 1);
    sendWindow(worker, 2);
    sendWindow(worker, 3);
    expect(result.current.active).toBe(false);
    expect(result.current.error).toContain('terlalu lambat');
    expect(onAlert).not.toHaveBeenCalled();
  });

  it('handles denied microphone permission without leaving recording active', async () => {
    fake.denied = true;
    const { result } = makeReady();
    await act(() => result.current.start());
    expect(result.current.active).toBe(false);
    expect(result.current.starting).toBe(false);
    expect(result.current.error).toContain('Izin mikrofon ditolak');
    expect(fake.captures[0].stop).toHaveBeenCalled();
  });
});

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiBase } from '../lib/api';
import { AlertGate } from '../lib/alert-gate';
import { AudioCapture } from '../lib/capture';
import type { ModelStatus, SirenLabel, WorkerRequest, WorkerResponse } from '../lib/contracts';
import { MESSAGES, type Language } from '../lib/i18n';

type ModelState = { kind: 'loading' | 'ready' | 'error'; message: string; cached: boolean };

export function useMonitor(onAlert: (label: SirenLabel) => void, language: Language = 'id') {
  const copy = MESSAGES[language].monitor;
  const copyRef = useRef(copy);
  copyRef.current = copy;
  const [modelState, setModelState] = useState<ModelState>({ kind: 'loading', message: copy.loadingInit, cached: false });
  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [candidate, setCandidate] = useState(false);
  const [warmingUp, setWarmingUp] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const worker = useRef<Worker | null>(null);
  const capture = useRef<AudioCapture | null>(null);
  const gate = useRef<AlertGate | null>(null);
  const status = useRef<ModelStatus | null>(null);
  const processing = useRef(false);
  const droppedWindows = useRef<number[]>([]);
  const run = useRef(0);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const wakeLock = useRef<WakeLockSentinel | null>(null);
  const alertCallback = useRef(onAlert);
  alertCallback.current = onAlert;

  const stop = useCallback((message = '') => {
    run.current += 1;
    clearTimeout(timeout.current);
    capture.current?.stop();
    capture.current = null;
    gate.current?.breakSequence();
    processing.current = false;
    droppedWindows.current = [];
    if (wakeLock.current) void wakeLock.current.release().catch(() => {});
    wakeLock.current = null;
    setActive(false); setStarting(false); setCandidate(false); setWarmingUp(false);
    if (message) setError(message);
  }, []);

  useEffect(() => {
    setModelState({ kind: 'loading', message: copyRef.current.loadingDevice, cached: false });
    const instance = new Worker(new URL('../workers/detector.worker.ts', import.meta.url), { type: 'module' });
    worker.current = instance;
    const fail = (message: string) => {
      stop();
      setModelState({ kind: 'error', message, cached: false });
    };
    instance.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const message = event.data;
      if (message.type === 'loading') setModelState({ kind: 'loading', message: message.message, cached: false });
      if (message.type === 'ready') {
        status.current = message.status;
        setModelState({ kind: 'ready', message: copyRef.current.readyDevice, cached: message.cached });
      }
      if (message.type === 'error' && (message.sessionId === undefined || message.sessionId === run.current)) fail(message.message);
      if (message.type === 'prediction' && message.sessionId === run.current && capture.current) {
        clearTimeout(timeout.current);
        processing.current = false;
        setWarmingUp(false);
        const result = gate.current?.push(message.prediction, message.sequence, message.capturedAt, performance.now());
        setCandidate(result?.candidate ?? false);
        if (result?.alert) alertCallback.current(result.alert);
      }
    };
    instance.onerror = () => fail(copyRef.current.workerError);
    instance.postMessage({ type: 'load', apiBase } satisfies WorkerRequest);
    return () => { stop(); instance.terminate(); worker.current = null; };
  }, [revision, stop]);

  useEffect(() => {
    const visibility = () => { if (document.hidden && capture.current) stop(copyRef.current.hiddenStop); };
    const pageHide = () => stop();
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', pageHide);
    return () => { document.removeEventListener('visibilitychange', visibility); window.removeEventListener('pagehide', pageHide); };
  }, [stop]);

  const start = async () => {
    if (modelState.kind !== 'ready' || !status.current || capture.current) return;
    setError(''); setStarting(true);
    const sessionId = ++run.current;
    gate.current = new AlertGate(status.current.alert_policy);
    const recorder = new AudioCapture((samples, sequence, capturedAt) => {
      if (sessionId !== run.current || !worker.current) return;
      if (processing.current) {
        gate.current?.breakSequence();
        droppedWindows.current = [...droppedWindows.current.filter(at => capturedAt - at < 10000), capturedAt];
        if (droppedWindows.current.length >= 3) stop(copyRef.current.tooSlow);
        return;
      }
      processing.current = true;
      timeout.current = setTimeout(() => stop(copyRef.current.timeout), 10000);
      worker.current.postMessage({ type: 'predict', samples, sequence, capturedAt, sessionId } satisfies WorkerRequest, [samples.buffer as ArrayBuffer]);
    }, () => stop(copyRef.current.micStopped));
    capture.current = recorder;
    try {
      await recorder.start();
      if (sessionId !== run.current) return;
      setActive(true); setStarting(false); setWarmingUp(true);
      if ('wakeLock' in navigator) {
        try {
          const lock = await navigator.wakeLock.request('screen');
          if (sessionId !== run.current) await lock.release();
          else wakeLock.current = lock;
        } catch { /* Unsupported or denied: visible-page monitoring still works. */ }
      }
    } catch (failure) {
      if (sessionId !== run.current) return;
      const denied = failure instanceof DOMException && failure.name === 'NotAllowedError';
      const missing = failure instanceof DOMException && failure.name === 'NotFoundError';
      stop(denied ? copyRef.current.micDenied :
        missing ? copyRef.current.micMissing :
        failure instanceof Error ? failure.message : copyRef.current.micUnavailable);
    }
  };

  return {
    modelState, active, starting, warmingUp, candidate, error,
    analyser: () => capture.current?.analyser,
    start, stop,
    reload: () => { stop(); setError(''); setRevision(value => value + 1); },
  };
}

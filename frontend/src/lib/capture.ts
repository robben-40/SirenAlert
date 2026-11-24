export class AudioCapture {
  private context?: AudioContext;
  private stream?: MediaStream;
  private source?: MediaStreamAudioSourceNode;
  private processor?: AudioWorkletNode;
  private gain?: GainNode;
  private closed = false;
  analyser?: AnalyserNode;

  constructor(
    private readonly onWindow: (samples: Float32Array, sequence: number, capturedAt: number) => void,
    private readonly onInterrupt: () => void,
  ) {}

  async start(): Promise<void> {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Akses mikrofon membutuhkan HTTPS atau localhost.');
    }
    try { this.context = new AudioContext({ sampleRate: 16000 }); }
    catch { this.context = new AudioContext(); }
    const context = this.context;
    const resume = context.resume().then(() => null, (error: unknown) => error);
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: false,
    });
    if (this.closed) { this.stream.getTracks().forEach(track => track.stop()); throw new DOMException('Cancelled', 'AbortError'); }
    const resumeError = await resume;
    if (resumeError) throw resumeError;
    await context.audioWorklet.addModule('/worklets/audio-capture.js');
    if (this.closed) throw new DOMException('Cancelled', 'AbortError');
    this.source = context.createMediaStreamSource(this.stream);
    this.analyser = context.createAnalyser();
    this.analyser.fftSize = 256;
    this.processor = new AudioWorkletNode(context, 'siren-audio-capture');
    this.gain = context.createGain();
    this.gain.gain.value = 0;
    this.source.connect(this.analyser).connect(this.processor).connect(this.gain).connect(context.destination);
    this.processor.onprocessorerror = () => { if (!this.closed) this.onInterrupt(); };
    this.processor.port.onmessage = async (event: MessageEvent<{ samples: Float32Array; sequence: number }>) => {
      if (this.closed) return;
      const capturedAt = performance.now();
      try {
        let samples = event.data.samples;
        if (context.sampleRate !== 16000) {
          const offline = new OfflineAudioContext(1, 48000, 16000);
          const buffer = offline.createBuffer(1, samples.length, context.sampleRate);
          buffer.copyToChannel(new Float32Array(samples), 0);
          const source = offline.createBufferSource();
          source.buffer = buffer;
          source.connect(offline.destination);
          source.start();
          samples = (await offline.startRendering()).getChannelData(0).slice();
        }
        if (!this.closed) this.onWindow(samples, event.data.sequence, capturedAt);
      } catch { if (!this.closed) this.onInterrupt(); }
    };
    this.stream.getTracks().forEach(track => {
      track.onended = () => { if (!this.closed) this.onInterrupt(); };
      track.onmute = () => { if (!this.closed) this.onInterrupt(); };
    });
    context.onstatechange = () => {
      if (!this.closed && context.state !== 'running') this.onInterrupt();
    };
    if (context.state !== 'running') throw new Error('Mikrofon terjeda. Tekan Mulai sekali lagi.');
  }

  stop(): void {
    this.closed = true;
    this.stream?.getTracks().forEach(track => { track.onended = null; track.onmute = null; track.stop(); });
    if (this.processor) { this.processor.port.onmessage = null; this.processor.port.close(); this.processor.disconnect(); }
    this.source?.disconnect();
    this.analyser?.disconnect();
    this.gain?.disconnect();
    if (this.context) { this.context.onstatechange = null; void this.context.close().catch(() => {}); }
  }
}

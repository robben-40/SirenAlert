// A three-second ring buffer with a one-second hop; no network or persistent storage.
class SirenAudioCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.windowSize = sampleRate * 3;
    this.hopSize = sampleRate;
    this.ring = new Float32Array(this.windowSize);
    this.position = 0;
    this.remaining = this.windowSize;
    this.sequence = 0;
  }

  process(inputs) {
    const channels = inputs[0];
    if (!channels?.length) return true;
    for (let i = 0; i < channels[0].length; i++) {
      let value = 0;
      for (const channel of channels) value += channel[i] / channels.length;
      this.ring[this.position] = value;
      this.position = (this.position + 1) % this.windowSize;
      this.remaining -= 1;
      if (this.remaining === 0) {
        const window = new Float32Array(this.windowSize);
        const tail = this.ring.subarray(this.position);
        window.set(tail);
        window.set(this.ring.subarray(0, this.position), tail.length);
        this.port.postMessage({ samples: window, sequence: this.sequence++ }, [window.buffer]);
        this.remaining = this.hopSize;
      }
    }
    return true;
  }
}

registerProcessor('siren-audio-capture', SirenAudioCapture);

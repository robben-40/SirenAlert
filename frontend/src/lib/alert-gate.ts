import type { AlertPolicy, Prediction, SirenLabel } from './contracts';

export class AlertGate {
  private label: SirenLabel | null = null;
  private streak = 0;
  private previousSequence: number | null = null;
  private previousTime = 0;
  private nextAlertTime = 0;

  constructor(private readonly policy: AlertPolicy) {}

  breakSequence(): void {
    this.label = null;
    this.streak = 0;
    this.previousSequence = null;
  }

  push(prediction: Prediction, sequence: number, capturedAt: number, now: number) {
    if ((this.previousSequence !== null && sequence !== this.previousSequence + 1) ||
        capturedAt - this.previousTime > this.policy.max_gap_seconds * 1000) this.breakSequence();
    this.previousSequence = sequence;
    this.previousTime = capturedAt;
    if (prediction.label === 'traffic' || prediction.confidence < this.policy.confidence_threshold) {
      this.label = null;
      this.streak = 0;
      return { candidate: false, alert: null };
    }
    this.streak = this.label === prediction.label ? this.streak + 1 : 1;
    this.label = prediction.label;
    if (this.streak >= this.policy.consecutive_windows && now >= this.nextAlertTime) {
      this.nextAlertTime = now + this.policy.cooldown_seconds * 1000;
      this.streak = 0;
      return { candidate: true, alert: this.label };
    }
    return { candidate: true, alert: null };
  }
}

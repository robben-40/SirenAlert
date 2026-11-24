import { describe, expect, it } from 'vitest';
import { AlertGate } from './alert-gate';
import type { AlertPolicy, Prediction } from './contracts';

const policy: AlertPolicy = { confidence_threshold: 0.8, consecutive_windows: 3, cooldown_seconds: 10, max_gap_seconds: 2.5 };
const siren: Prediction = { label: 'ambulance', confidence: 0.95, probabilities: { ambulance: 0.95, firetruck: 0.03, traffic: 0.02 }, inference_ms: 10 };

describe('consecutive alert confirmation', () => {
  it('requires three matching, confident, contiguous windows', () => {
    const gate = new AlertGate(policy);
    expect(gate.push(siren, 0, 3000, 3000).alert).toBeNull();
    expect(gate.push(siren, 1, 4000, 4000).alert).toBeNull();
    expect(gate.push(siren, 2, 5000, 5000).alert).toBe('ambulance');
  });
  for (const interruption of ['traffic', 'uncertain', 'different-class', 'skipped', 'gap']) {
    it(`breaks confirmation on ${interruption}`, () => {
      const gate = new AlertGate(policy);
      gate.push(siren, 0, 3000, 3000);
      const middle = interruption === 'traffic' ? { ...siren, label: 'traffic' as const } : interruption === 'uncertain' ? { ...siren, confidence: 0.5 } : interruption === 'different-class' ? { ...siren, label: 'firetruck' as const } : siren;
      const sequence = interruption === 'skipped' ? 2 : 1;
      const time = interruption === 'gap' ? 7000 : 4000;
      gate.push(middle, sequence, time, time);
      expect(gate.push(siren, sequence + 1, time + 1000, time + 1000).alert).toBeNull();
    });
  }
  it('does not keep firing during the cooldown', () => {
    const gate = new AlertGate(policy);
    const alerts = Array.from({ length: 13 }, (_, i) => gate.push(siren, i, 3000 + i * 1000, 3000 + i * 1000).alert);
    expect(alerts.map((value, i) => value ? i : -1).filter(i => i >= 0)).toEqual([2, 12]);
  });
});

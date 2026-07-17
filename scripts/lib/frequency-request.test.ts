import { describe, expect, it } from 'vitest';
import { buildFrequencyRequest, FREQUENCY_BEARING_TASKS } from './frequency-request.js';

describe('buildFrequencyRequest', () => {
  it('builds a PUT to the PINNED plant with {task, intervalDays}', () => {
    const r = buildFrequencyRequest('plant-9', { task: 'WATER', intervalDays: 7 });
    expect(r).toEqual({ method: 'PUT', path: '/plants/plant-9/frequency', body: { task: 'WATER', intervalDays: 7 } });
  });

  it('builds a DELETE to clear, on the pinned plant', () => {
    const r = buildFrequencyRequest('plant-9', { task: 'WATER', clear: true });
    expect(r).toEqual({ method: 'DELETE', path: '/plants/plant-9/frequency/WATER' });
  });

  it('rejects PROGRESS (never a frequency-bearing task)', () => {
    expect(() => buildFrequencyRequest('plant-9', { task: 'PROGRESS', intervalDays: 7 })).toThrow(/PROGRESS/);
  });

  it('rejects an unknown task', () => {
    expect(() => buildFrequencyRequest('plant-9', { task: 'FOO', intervalDays: 7 })).toThrow(/task/);
  });

  it('rejects a non-integer or out-of-range intervalDays', () => {
    expect(() => buildFrequencyRequest('plant-9', { task: 'WATER', intervalDays: 0 })).toThrow(/interval/i);
    expect(() => buildFrequencyRequest('plant-9', { task: 'WATER', intervalDays: 3651 })).toThrow(/interval/i);
    expect(() => buildFrequencyRequest('plant-9', { task: 'WATER', intervalDays: 2.5 })).toThrow(/interval/i);
  });

  it('requires intervalDays when not clearing', () => {
    expect(() => buildFrequencyRequest('plant-9', { task: 'WATER' })).toThrow(/interval/i);
  });

  it('exposes the frequency-bearing set (PROGRESS excluded)', () => {
    expect([...FREQUENCY_BEARING_TASKS]).toEqual(['WATER', 'FERTILIZE', 'REPOT', 'ROTATE', 'CLEAN_LEAVES', 'MIST']);
  });
});

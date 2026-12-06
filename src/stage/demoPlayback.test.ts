import { describe, expect, it } from 'vitest';
import { clampTime, fractionToTime, keyToTime, timeToFraction } from './demoPlayback';

describe('demo timeline maths', () => {
  it('maps time to a fraction and back', () => {
    expect(timeToFraction(77.4, 154.8)).toBeCloseTo(0.5);
    expect(fractionToTime(0.25, 100)).toBe(25);
    expect(fractionToTime(2, 100)).toBe(100);
    expect(fractionToTime(-1, 100)).toBe(0);
    expect(timeToFraction(5, 0)).toBe(0);
    expect(timeToFraction(500, 100)).toBe(1);
  });

  it('clamps', () => {
    expect(clampTime(-3, 10)).toBe(0);
    expect(clampTime(30, 10)).toBe(10);
  });

  it('steps with the keys', () => {
    expect(keyToTime('ArrowRight', false, 10, 100)).toBe(11);
    expect(keyToTime('ArrowLeft', true, 10, 100)).toBe(5);
    expect(keyToTime('ArrowLeft', false, 0.5, 100)).toBe(0);
    expect(keyToTime('Home', false, 10, 100)).toBe(0);
    expect(keyToTime('End', false, 10, 100)).toBe(100);
    expect(keyToTime('a', false, 10, 100)).toBeNull();
  });
});

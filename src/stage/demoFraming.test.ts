import { describe, expect, it } from 'vitest';
import { framedDemoPose } from './demoFraming';

const BASE = { position: [27, 22, 27] as [number, number, number], target: [0, 2.2, 0] as [number, number, number], fov: 32 };

describe('framedDemoPose', () => {
  it('leaves the desktop window as designed', () => {
    const pose = framedDemoPose(BASE, 820, 852, 900);
    expect(pose.fov).toBe(32);
    expect(pose.position).toEqual(BASE.position);
  });

  it('widens a short window and pulls back when the fov would bend', () => {
    const pose = framedDemoPose(BASE, 336, 222, 740);
    expect(pose.fov).toBeGreaterThan(32);
    expect(pose.fov).toBeLessThanOrEqual(50);
    expect(pose.position[0]).toBeGreaterThan(BASE.position[0]);
  });

  it('keeps the courtyard in a tall, narrow window by its width', () => {
    const pose = framedDemoPose(BASE, 300, 600, 700);
    expect(pose.fov * pose.position[0]).toBeGreaterThan(32 * 27);
  });

  it('ignores a window with no size', () => {
    expect(framedDemoPose(BASE, 0, 0, 0)).toBe(BASE);
  });
});

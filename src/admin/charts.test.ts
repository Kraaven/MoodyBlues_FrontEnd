import { describe, expect, it } from 'vitest';
import { barRects, lineSegments, niceMax, type ChartBox } from './charts';

const box: ChartBox = { width: 110, height: 60, pad: { top: 10, right: 5, bottom: 10, left: 5 } };

describe('niceMax', () => {
  it('rounds up to 1, 2, 5 or 10 times a power of ten', () => {
    expect([0, 1, 1.5, 3, 7, 120].map(niceMax)).toEqual([1, 1, 2, 5, 10, 200]);
  });
});

describe('lineSegments', () => {
  it('draws one connected line for full data, with the area closed to the baseline', () => {
    const [s] = lineSegments([0, 5, 10], box, 10);
    expect(s.line).toBe('M5 50 L55 30 L105 10');
    expect(s.area).toBe('M5 50 L55 30 L105 10 L105 50 L5 50 Z');
  });

  it('breaks the line at a null day instead of drawing zero', () => {
    const segments = lineSegments([1, 2, null, null, 4, 5, 6], box, 10);
    expect(segments.map((s) => s.points.map((p) => p.index))).toEqual([[0, 1], [4, 5, 6]]);
    expect(segments.every((s) => s.line.startsWith('M'))).toBe(true);
    expect(segments[0].line).not.toContain('NaN');
  });

  it('keeps an isolated day as a dot, with no path', () => {
    const segments = lineSegments([null, 3, null, 1, 2], box, 10);
    expect(segments[0]).toMatchObject({ line: '', area: '' });
    expect(segments[0].points).toHaveLength(1);
    expect(segments[1].line).not.toBe('');
  });

  it('is empty for all null and survives a zero axis', () => {
    expect(lineSegments([null, null], box, 10)).toEqual([]);
    const [s] = lineSegments([0, 0], box, 0);
    expect(s.line).toBe('M5 50 L105 50');
  });
});

describe('barRects', () => {
  it('scales bars to the axis, skipping null and zero days', () => {
    const bars = barRects([10, null, 0, 5], box, 10, 0);
    expect(bars.map((b) => b.index)).toEqual([0, 3]);
    expect(bars[0].height).toBeCloseTo(40);
    expect(bars[1].height).toBeCloseTo(20);
    expect(bars[0].y + bars[0].height).toBeCloseTo(50);
  });
});

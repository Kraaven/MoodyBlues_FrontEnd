/**
 * Geometry for the dashboard's small SVG charts, apart from drawing them. Values are laid out left to
 * right in a `width` x `height` box with `pad` around it. A `null` value is a day with no data: a line
 * breaks there (it is never drawn as zero) and a bar is left out.
 */

export interface ChartBox {
  width: number;
  height: number;
  pad: { top: number; right: number; bottom: number; left: number };
}

/** A rounded-up top for an axis, so the tallest value does not touch the edge: 1, 2, 5 times a power of ten. */
export function niceMax(value: number): number {
  if (!(value > 0)) return 1;
  const exponent = Math.floor(Math.log10(value));
  const base = 10 ** exponent;
  const fraction = value / base;
  const step = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return step * base;
}

export function maxOf(values: readonly (number | null)[]): number {
  let max = 0;
  for (const v of values) if (v !== null && v > max) max = v;
  return max;
}

function plot(box: ChartBox) {
  return { w: box.width - box.pad.left - box.pad.right, h: box.height - box.pad.top - box.pad.bottom };
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);

export interface LinePoint {
  index: number;
  x: number;
  y: number;
}

export interface LineSegment {
  /** The run's points, in order. */
  points: LinePoint[];
  /** `M x y L x y ...`: empty for a run of one point (it is drawn as a dot). */
  line: string;
  /** The line closed down to the baseline, for a fill. Empty for a run of one point. */
  area: string;
}

/** The x of the i-th of `count` slots; a single slot sits in the middle. */
export function slotX(index: number, count: number, box: ChartBox): number {
  const { w } = plot(box);
  return box.pad.left + (count <= 1 ? w / 2 : (index / (count - 1)) * w);
}

/** A line over `values`, split into runs wherever a value is null. `max` is the top of the axis. */
export function lineSegments(values: readonly (number | null)[], box: ChartBox, max: number): LineSegment[] {
  const { h } = plot(box);
  const baseline = box.pad.top + h;
  const runs: LinePoint[][] = [];
  let current: LinePoint[] = [];
  values.forEach((value, index) => {
    if (value === null) {
      if (current.length > 0) runs.push(current);
      current = [];
      return;
    }
    const y = max > 0 ? baseline - (Math.min(value, max) / max) * h : baseline;
    current.push({ index, x: slotX(index, values.length, box), y });
  });
  if (current.length > 0) runs.push(current);

  return runs.map((points) => {
    if (points.length < 2) return { points, line: '', area: '' };
    const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${fmt(p.x)} ${fmt(p.y)}`).join(' ');
    const first = points[0];
    const last = points[points.length - 1];
    return { points, line, area: `${line} L${fmt(last.x)} ${fmt(baseline)} L${fmt(first.x)} ${fmt(baseline)} Z` };
  });
}

export interface BarRect {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One bar per non-null value; a zero is a hairline-free empty slot. */
export function barRects(values: readonly (number | null)[], box: ChartBox, max: number, gap = 2): BarRect[] {
  const { w, h } = plot(box);
  const slot = values.length > 0 ? w / values.length : 0;
  const width = Math.max(1, slot - gap);
  const baseline = box.pad.top + h;
  const bars: BarRect[] = [];
  values.forEach((value, index) => {
    if (value === null || value <= 0 || max <= 0) return;
    const height = Math.max(1, (Math.min(value, max) / max) * h);
    bars.push({ index, x: box.pad.left + index * slot + (slot - width) / 2, y: baseline - height, width, height });
  });
  return bars;
}

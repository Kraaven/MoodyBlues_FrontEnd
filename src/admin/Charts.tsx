import { useId } from 'react';
import type { ReactNode } from 'react';
import { barRects, lineSegments, maxOf, niceMax, type ChartBox } from './charts';

const BOX: ChartBox = { width: 320, height: 120, pad: { top: 8, right: 6, bottom: 18, left: 6 } };

interface ChartProps {
  /** One value per day, oldest first; null is a day without data. */
  values: readonly (number | null)[];
  /** Day labels, same length as values (shown at the two ends and in the tooltips). */
  labels: readonly string[];
  /** Formats a value for the label and tooltips. */
  format: (value: number) => string;
  /** What the chart shows, for screen readers. */
  title: string;
}

function Frame({ title, labels, top, children }: { title: string; labels: readonly string[]; top: string; children: ReactNode }) {
  return (
    <svg viewBox={`0 0 ${BOX.width} ${BOX.height}`} role="img" aria-label={title} className="h-auto w-full overflow-visible">
      <title>{title}</title>
      <line x1={BOX.pad.left} x2={BOX.width - BOX.pad.right} y1={BOX.height - BOX.pad.bottom} y2={BOX.height - BOX.pad.bottom} className="stroke-rule-strong" strokeWidth={1} />
      <line x1={BOX.pad.left} x2={BOX.width - BOX.pad.right} y1={BOX.pad.top} y2={BOX.pad.top} className="stroke-rule" strokeWidth={1} strokeDasharray="2 4" />
      <text x={BOX.pad.left} y={BOX.pad.top - 1} className="fill-fg-3 font-mono" fontSize={9}>
        {top}
      </text>
      <text x={BOX.pad.left} y={BOX.height - 4} className="fill-fg-3 font-mono" fontSize={9}>
        {labels[0]}
      </text>
      <text x={BOX.width - BOX.pad.right} y={BOX.height - 4} textAnchor="end" className="fill-fg-3 font-mono" fontSize={9}>
        {labels[labels.length - 1]}
      </text>
      {children}
    </svg>
  );
}

/** A line with a soft fill. Days without data break the line. */
export function LineChart({ values, labels, format, title }: ChartProps) {
  const id = useId();
  const max = niceMax(maxOf(values));
  const segments = lineSegments(values, BOX, max);
  return (
    <Frame title={title} labels={labels} top={format(max)}>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--color-accent)" stopOpacity={0.35} />
          <stop offset="100%" stopColor="var(--color-accent)" stopOpacity={0} />
        </linearGradient>
      </defs>
      {segments.map((s) =>
        s.line ? (
          <g key={s.points[0].index}>
            <path d={s.area} fill={`url(#${id})`} />
            <path d={s.line} fill="none" className="stroke-accent" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
          </g>
        ) : (
          <circle key={s.points[0].index} cx={s.points[0].x} cy={s.points[0].y} r={2.2} className="fill-accent" />
        ),
      )}
      {segments.flatMap((s) =>
        s.points.map((p) => (
          <circle key={p.index} cx={p.x} cy={p.y} r={1.8} className="fill-accent">
            <title>{`${labels[p.index]}: ${format(values[p.index] ?? 0)}`}</title>
          </circle>
        )),
      )}
    </Frame>
  );
}

/** One bar per day. */
export function BarChart({ values, labels, format, title }: ChartProps) {
  const max = niceMax(maxOf(values));
  const bars = barRects(values, BOX, max);
  return (
    <Frame title={title} labels={labels} top={format(max)}>
      {bars.map((b) => (
        <rect key={b.index} x={b.x} y={b.y} width={b.width} height={b.height} rx={1} className="fill-accent/80">
          <title>{`${labels[b.index]}: ${format(values[b.index] ?? 0)}`}</title>
        </rect>
      ))}
    </Frame>
  );
}

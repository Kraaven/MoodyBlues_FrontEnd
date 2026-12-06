import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { formatPlayhead } from '../lib/format';
import { cn } from '../ui/cn';
import { demoClock, fractionToTime, keyToTime, seekDemo, subscribeDemoTime, timeToFraction, useDemoPlayback } from '../stage/demoPlayback';
import { reducedMotion } from '../stage/support';

/** The aria values change at most this often while playing. */
const ARIA_INTERVAL_MS = 250;

type Level = 'info' | 'warning' | 'error';

/** Made-up logs, so the rail shows what a real recording's looks like. They are marked as a sample wherever they are read. */
const SAMPLE_LOGS: { time: number; level: Level; text: string }[] = [
  { time: 9.4, level: 'info', text: 'Checkpoint 1 reached' },
  { time: 31, level: 'warning', text: 'Player clipped through Stairs_West' },
  { time: 58.2, level: 'error', text: 'NullReferenceException in DoorTrigger.Open' },
  { time: 97.5, level: 'warning', text: 'Path blocked near Tower_Door' },
  { time: 131.6, level: 'info', text: 'Checkpoint 2 reached' },
];

const LEVEL_NAME: Record<Level, string> = { info: 'Info', warning: 'Warning', error: 'Error' };
const LEVEL_FILL: Record<Level, string> = { info: 'bg-fg-3', warning: 'bg-caution', error: 'bg-danger' };
const LEVEL_TEXT: Record<Level, string> = { info: 'text-fg-3', warning: 'text-caution', error: 'text-danger-soft' };

/**
 * A minimal replay bar over the landing page's scene: play and pause, the time, and a rail you can scrub
 * with five sample logs marked on it. It looks like the studio's own (studio/Timeline.tsx) and drives the
 * demo scene's clock. The playhead and time are written to the DOM from the clock's own updates, not through React.
 */
export function DemoTimeline() {
  const playing = useDemoPlayback((s) => s.playing);
  const total = demoClock.duration;
  const timeRef = useRef<HTMLSpanElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const playedRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const widthRef = useRef(0);
  const fractionRef = useRef(0);
  const scrubbing = useRef<{ wasPlaying: boolean } | null>(null);
  const [tip, setTip] = useState<number | null>(null);

  // While this bar is on screen the demo is its to control; someone who asked for less motion starts paused.
  useEffect(() => {
    const { setPlaying, setControlled } = useDemoPlayback.getState();
    setControlled(true);
    if (reducedMotion()) setPlaying(false);
    return () => {
      setControlled(false);
      setPlaying(true);
    };
  }, []);

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      widthRef.current = entry.contentRect.width;
      if (headRef.current) headRef.current.style.transform = `translateX(${fractionRef.current * widthRef.current}px)`;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Transforms, not width or left, so the compositor moves the playhead without a layout pass per frame.
  useEffect(() => {
    let announced = Number.NEGATIVE_INFINITY;
    const show = (t: number) => {
      const fraction = timeToFraction(t, total);
      fractionRef.current = fraction;
      if (timeRef.current) timeRef.current.textContent = formatPlayhead(t, 2);
      if (playedRef.current) playedRef.current.style.transform = `scaleX(${fraction})`;
      if (headRef.current) headRef.current.style.transform = `translateX(${fraction * widthRef.current}px)`;
      const now = performance.now();
      if (now - announced < ARIA_INTERVAL_MS) return;
      announced = now;
      railRef.current?.setAttribute('aria-valuenow', t.toFixed(2));
      railRef.current?.setAttribute('aria-valuetext', formatPlayhead(t));
    };
    show(demoClock.time);
    return subscribeDemoTime(show);
  }, [total]);

  const timeAt = (clientX: number) => {
    const rect = railRef.current!.getBoundingClientRect();
    return fractionToTime((clientX - rect.left) / rect.width, total);
  };
  const onPointerDown = (e: React.PointerEvent) => {
    railRef.current?.setPointerCapture(e.pointerId);
    scrubbing.current = { wasPlaying: useDemoPlayback.getState().playing };
    useDemoPlayback.getState().setPlaying(false);
    seekDemo(timeAt(e.clientX));
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (scrubbing.current) seekDemo(timeAt(e.clientX));
  };
  const endScrub = () => {
    if (scrubbing.current?.wasPlaying) useDemoPlayback.getState().setPlaying(true);
    scrubbing.current = null;
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const next = keyToTime(e.key, e.shiftKey, demoClock.time, total);
    if (next === null) return;
    e.preventDefault();
    seekDemo(next);
  };

  const logTip = tip === null ? null : SAMPLE_LOGS[tip];

  return (
    <div role="group" aria-label="Sample recording" className="glass elevated rounded-[12px] border border-rule-strong/60 px-3 py-1.5 sm:px-4">
      <div className="flex h-12 items-center gap-3 sm:gap-4">
        <button
          type="button"
          aria-label={playing ? 'Pause' : 'Play'}
          onClick={() => useDemoPlayback.getState().setPlaying(!playing)}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-accent/16 text-accent transition-colors hover:bg-accent/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {playing ? <Pause className="h-[18px] w-[18px] fill-current" strokeWidth={0} /> : <Play className="h-[18px] w-[18px] fill-current" strokeWidth={0} />}
        </button>
        <span className="tabular flex shrink-0 items-baseline gap-3 whitespace-nowrap font-mono">
          <span ref={timeRef} className="text-[16px] text-accent sm:text-[18px]">
            {formatPlayhead(demoClock.time, 2)}
          </span>
          <span className="hidden text-[13px] text-fg-3 sm:inline">/ {formatPlayhead(total, 2)}</span>
        </span>

        <div className="relative h-10 min-w-0 flex-1">
          <div
            ref={railRef}
            role="slider"
            tabIndex={0}
            aria-label="Sample recording timeline"
            aria-valuemin={0}
            aria-valuemax={Number(total.toFixed(2))}
            aria-valuenow={Number(demoClock.time.toFixed(2))}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endScrub}
            onPointerCancel={endScrub}
            onLostPointerCapture={endScrub}
            onKeyDown={onKeyDown}
            // touch-action none on the rail only, so a thumb drag scrubs here and scrolls the page everywhere else.
            className="group absolute inset-0 cursor-pointer touch-none select-none rounded-[6px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
          >
            <div className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-fg-3/30">
              <div ref={playedRef} className="absolute inset-0 origin-left rounded-full bg-accent will-change-transform" style={{ transform: 'scaleX(0)' }} />
            </div>
            <div ref={headRef} className="pointer-events-none absolute inset-y-0 left-0 w-0 will-change-transform">
              <div className="absolute left-0 top-1/2 h-[18px] w-[6px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow-[0_0_14px_rgb(245_181_68/0.75)] transition-transform group-hover:scale-110" />
            </div>
          </div>

          {SAMPLE_LOGS.map((log, i) => (
            <button
              key={log.time}
              type="button"
              aria-label={`Sample recording, ${LEVEL_NAME[log.level].toLowerCase()} at ${formatPlayhead(log.time, 0)}: ${log.text}`}
              onPointerDown={(e) => e.stopPropagation()}
              onPointerEnter={() => setTip(i)}
              onPointerLeave={() => setTip(null)}
              onFocus={() => setTip(i)}
              onBlur={() => setTip(null)}
              onClick={() => seekDemo(log.time)}
              className="group/mark absolute inset-y-0 flex w-5 -translate-x-1/2 cursor-pointer items-center justify-center rounded-[4px] outline-none focus-visible:ring-2 focus-visible:ring-accent"
              style={{ left: `${timeToFraction(log.time, total) * 100}%` }}
            >
              <span aria-hidden="true" className={cn('rounded-[2px]', log.level === 'info' ? 'h-2.5 w-[4px]' : 'h-3 w-[5px]', LEVEL_FILL[log.level])} />
            </button>
          ))}

          {logTip && (
            <div
              className="elevated pointer-events-none absolute bottom-full z-10 mb-1 w-max max-w-[min(260px,70vw)] -translate-x-1/2 rounded-[6px] border border-rule-strong bg-ink-3 px-2 py-1.5 font-mono text-[11px] text-fg"
              style={{ left: `clamp(70px, ${timeToFraction(logTip.time, total) * 100}%, calc(100% - 70px))` }}
            >
              <div className="flex items-center justify-between gap-3">
                <span className={cn('uppercase tracking-[0.04em]', LEVEL_TEXT[logTip.level])}>{LEVEL_NAME[logTip.level]}</span>
                <span className="tabular text-fg-3">{formatPlayhead(logTip.time, 2)}</span>
              </div>
              <p className="mt-1 break-words text-fg-2">{logTip.text}</p>
              <p className="mt-1 text-fg-3">Sample recording</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

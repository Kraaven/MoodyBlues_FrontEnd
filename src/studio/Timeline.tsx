import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronsLeft, ChevronsRight, Lock, Pause, Play, StickyNote } from 'lucide-react';
import type { SharedNote } from '../api/types';
import { LogLevel, logColorHex, type Replay, type ReplayLog } from '../viewer/replay/replayFile';
import { binLogs, type LogBin } from './logMarkers';
import { nextLogTime, previousLogTime } from './logNav';
import { SPEEDS, usePlaybackState, type Playback } from './playback';
import { IconButton } from '../ui/Button';
import { Tooltip } from '../ui/Tooltip';
import { useLocked } from './studioStore';
import { seekByUser, setSpeedByUser } from './userActions';
import { Menu } from '../ui/Menu';
import { cn } from '../ui/cn';
import { formatPlayhead } from '../lib/format';
import { formatNoteTime, noteMarkers, noteSummary, type NoteMarker } from './notes';

/** Logs that land within this many pixels of each other share one marker. */
const BIN_PX = 5;
/** The slider's aria values change at most this often while playing. */
const ARIA_INTERVAL_MS = 250;

const LEVEL_NAME: Record<number, string> = { [LogLevel.Info]: 'Info', [LogLevel.Warning]: 'Warning', [LogLevel.Error]: 'Error' };

/**
 * The timeline: transport, time, speed, and the rail with every log marked in its own colour. The playhead and the time readout are
 * written to the DOM by the playback clock, never through React, so playing costs no re-renders.
 */
export function Timeline({
  playback,
  replay,
  disabled,
  row,
  notes = [],
  onAddNote,
}: {
  playback: Playback;
  replay: Replay | null;
  disabled?: boolean;
  /** The notes to mark on the rail; clicking one moves the playhead to it. */
  notes?: SharedNote[];
  /** Present for the owner: the button (and the N key) that starts a note at the playhead. */
  onAddNote?: () => void;
  /** One row, for a phone held sideways: the rail sits beside the transport and the skip buttons and total length are left out. */
  row?: boolean;
}) {
  const { playing, speed, duration } = usePlaybackState(playback);
  const total = replay?.durationSeconds ?? duration;
  const logs = replay?.logs ?? [];
  const on = playing && !disabled;
  const speedLocked = useLocked('speed');
  const seekLocked = useLocked('seeking');

  const rail = <Rail playback={playback} replay={replay} total={total} notes={notes} disabled={disabled} seekLocked={seekLocked} className={row ? 'min-w-0 flex-1' : 'mt-1.5'} />;

  return (
    // A container query, not the viewport: beside a docked window the bar is narrower than the screen it is on.
    <div className="@container">
      <div className={cn('glass elevated rounded-[12px] border border-rule-strong/60', row ? 'px-3 py-1.5' : 'px-3 pb-2.5 pt-2 @md:px-4')}>
        <div className="flex h-10 items-center gap-2 @md:gap-4">
          <button
            type="button"
            aria-label={on ? 'Pause (Space)' : 'Play (Space)'}
            title={on ? 'Pause (Space)' : 'Play (Space)'}
            onClick={() => playback.toggle()}
            disabled={disabled}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-accent/16 text-accent transition-colors hover:bg-accent/25 disabled:opacity-40"
          >
            {on ? <Pause className="h-[18px] w-[18px] fill-current" strokeWidth={0} /> : <Play className="h-[18px] w-[18px] fill-current" strokeWidth={0} />}
          </button>
          <TimeReadout playback={playback} total={total} showTotal={!row} />
          {speedLocked ? (
            <Tooltip content="Set by the owner">
              <span className="tabular inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[6px] px-2.5 font-mono text-[14px] text-fg-2" role="img" aria-label={`Speed ${speed}×, set by the owner`}>
                {speed}×
                <Lock aria-hidden="true" className="h-3 w-3" />
              </span>
            </Tooltip>
          ) : (
            <Menu
              align="start"
              trigger={
                <button type="button" disabled={disabled} aria-label={`Speed ${speed}×`} className="tabular h-9 shrink-0 rounded-[6px] px-2.5 font-mono text-[14px] text-fg transition-colors hover:bg-ink-4 disabled:opacity-40">
                  {speed}×
                </button>
              }
              items={SPEEDS.map((s, i) => ({ label: `${s}×`, hint: String(i + 1), onSelect: () => setSpeedByUser(playback, s) }))}
            />
          )}
          {!row && (
            <div className="hidden shrink-0 items-center @md:flex">
              <IconButton label="Previous log" shortcut="[" size="sm" disabled={disabled || seekLocked || logs.length === 0} onClick={() => seekByUser(playback, previousLogTime(logs, playback.time))}>
                <ChevronsLeft className="h-4 w-4" />
              </IconButton>
              <IconButton label="Next log" shortcut="]" size="sm" disabled={disabled || seekLocked || logs.length === 0} onClick={() => seekByUser(playback, nextLogTime(logs, playback.time))}>
                <ChevronsRight className="h-4 w-4" />
              </IconButton>
            </div>
          )}
          {onAddNote && !row && (
            <IconButton label="Add note" shortcut="N" size="sm" className="ml-auto shrink-0" disabled={disabled} onClick={onAddNote}>
              <StickyNote className="h-4 w-4" />
            </IconButton>
          )}
          {row && rail}
        </div>
        {!row && rail}
      </div>
    </div>
  );
}

function TimeReadout({ playback, total, showTotal }: { playback: Playback; total: number; showTotal: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(
    () =>
      playback.subscribe((t) => {
        if (ref.current) ref.current.textContent = formatPlayhead(t, 3);
      }),
    [playback],
  );
  return (
    <span className="tabular flex shrink-0 items-baseline gap-3 whitespace-nowrap font-mono @md:gap-5">
      <span ref={ref} className="text-[18px] text-accent">
        {formatPlayhead(playback.time, 3)}
      </span>
      {showTotal && <span className="hidden text-[13px] text-fg-3 @lg:inline">/ {formatPlayhead(total, 3)}</span>}
    </span>
  );
}

/** The rail is also the scrub bar: with seeking locked it only shows where the playhead is. */
function Rail({ playback, replay, total, notes, disabled, seekLocked, className }: { playback: Playback; replay: Replay | null; total: number; notes: SharedNote[]; disabled?: boolean; seekLocked: boolean; className?: string }) {
  const inert = disabled || seekLocked;
  const railRef = useRef<HTMLDivElement>(null);
  const playedRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // The rail's width for the playhead's transform; a ref, so the clock's subscription never re-subscribes on a resize.
  const widthRef = useRef(0);
  const fractionRef = useRef(0);
  const [hover, setHover] = useState<{ x: number; time: number } | null>(null);
  const [hoverBin, setHoverBin] = useState<LogBin | null>(null);
  const scrubbing = useRef<{ wasPlaying: boolean } | null>(null);

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      widthRef.current = entry.contentRect.width;
      if (headRef.current) headRef.current.style.transform = `translateX(${fractionRef.current * widthRef.current}px)`;
      setWidth(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The playhead and the played bar move with `transform`, which the compositor handles without a layout
  // pass; `width` and `left` would lay the page out on every frame. Assistive technology hears the time
  // at most four times a second.
  useEffect(() => {
    let announced = Number.NEGATIVE_INFINITY;
    return playback.subscribe((t) => {
      const fraction = total > 0 ? Math.min(1, t / total) : 0;
      fractionRef.current = fraction;
      if (playedRef.current) playedRef.current.style.transform = `scaleX(${fraction})`;
      if (headRef.current) headRef.current.style.transform = `translateX(${fraction * widthRef.current}px)`;
      const now = performance.now();
      if (now - announced < ARIA_INTERVAL_MS) return;
      announced = now;
      railRef.current?.setAttribute('aria-valuenow', t.toFixed(2));
      railRef.current?.setAttribute('aria-valuetext', formatPlayhead(t));
    });
  }, [playback, total]);

  const timeAt = (clientX: number) => {
    const rect = railRef.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * total;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (inert || total <= 0) return;
    railRef.current?.setPointerCapture(e.pointerId);
    scrubbing.current = { wasPlaying: playback.playing };
    playback.setPlaying(false);
    seekByUser(playback, timeAt(e.clientX));
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (total <= 0 || inert) return;
    const rect = railRef.current!.getBoundingClientRect();
    setHover({ x: e.clientX - rect.left, time: timeAt(e.clientX) });
    if (scrubbing.current) seekByUser(playback, timeAt(e.clientX));
  };
  const endScrub = () => {
    if (scrubbing.current?.wasPlaying) playback.setPlaying(true);
    scrubbing.current = null;
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 1;
    if (e.key === 'ArrowLeft') seekByUser(playback, playback.time - step);
    else if (e.key === 'ArrowRight') seekByUser(playback, playback.time + step);
    else if (e.key === 'Home') seekByUser(playback, 0);
    else if (e.key === 'End') seekByUser(playback, total);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const logs = replay?.logs;
  const bins = useMemo(() => (logs ? binLogs(logs, total, width, BIN_PX) : []), [logs, total, width]);
  const markers = useMemo(() => noteMarkers(notes, total), [notes, total]);

  return (
    <div className={cn('relative', className)}>
      <div
        ref={railRef}
        role="slider"
        tabIndex={inert ? -1 : 0}
        aria-label="Timeline"
        aria-valuemin={0}
        aria-valuemax={Number(total.toFixed(2))}
        aria-disabled={inert || undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endScrub}
        onPointerCancel={endScrub}
        onLostPointerCapture={endScrub}
        onPointerLeave={() => {
          setHover(null);
          setHoverBin(null);
        }}
        onKeyDown={onKeyDown}
        className={cn('group relative h-7 touch-none select-none', disabled ? 'cursor-default opacity-50' : seekLocked ? 'cursor-default' : 'cursor-pointer')}
      >
        <div className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-fg-3/30">
          <div ref={playedRef} className="absolute inset-0 origin-left rounded-full bg-accent will-change-transform" style={{ transform: 'scaleX(0)' }} />
        </div>

        {logs &&
          bins.map((bin) => (
            <Marker
              key={bin.key}
              bin={bin}
              log={logs[bin.worst]}
              onHover={setHoverBin}
              onSeek={(t) => {
                if (!disabled) seekByUser(playback, t);
              }}
            />
          ))}

        {markers.map((marker) => (
          <NoteFlag
            key={marker.id}
            marker={marker}
            onSeek={(t) => {
              if (!disabled) seekByUser(playback, t);
            }}
          />
        ))}

        <div ref={headRef} className="pointer-events-none absolute inset-y-0 left-0 w-0 will-change-transform">
          <div className="absolute left-0 top-1/2 h-[18px] w-[6px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow-[0_0_14px_rgb(245_181_68/0.75)] transition-transform group-hover:scale-110" />
        </div>

        {hoverBin && logs && !disabled && <MarkerTip bin={hoverBin} logs={logs} />}

        {hover && !hoverBin && !inert && (
          <div className="elevated pointer-events-none absolute -top-8 -translate-x-1/2 rounded-[5px] border border-rule-strong bg-ink-3 px-1.5 py-0.5 font-mono text-[11px] text-fg" style={{ left: hover.x }}>
            {formatPlayhead(hover.time)}
          </div>
        )}
      </div>
    </div>
  );
}

function Marker({ bin, log, onHover, onSeek }: { bin: LogBin; log: ReplayLog; onHover: (bin: LogBin | null) => void; onSeek: (time: number) => void }) {
  const severe = log.level !== LogLevel.Info;
  const color = logColorHex(log.color);
  return (
    // A wide invisible hit area around the visible tick; stops the rail from starting a scrub.
    <span
      onPointerDown={(e) => e.stopPropagation()}
      onPointerEnter={() => onHover(bin)}
      onPointerLeave={() => onHover(null)}
      onClick={() => onSeek(log.time)}
      className="absolute inset-y-0 flex w-[9px] -translate-x-1/2 cursor-pointer items-center justify-center"
      style={{ left: `${bin.fraction * 100}%` }}
    >
      <span
        className={cn('rounded-[2px]', severe ? 'h-3 w-[5px]' : 'h-2.5 w-[4px]')}
        style={{ backgroundColor: color, boxShadow: log.level === LogLevel.Error ? `0 0 8px ${color}` : undefined }}
      />
    </span>
  );
}

/** A note on the rail: a small flag along the top edge, clear of the log ticks in the middle. Clicking it jumps there. */
function NoteFlag({ marker, onSeek }: { marker: NoteMarker; onSeek: (time: number) => void }) {
  return (
    <Tooltip
      content={
        <span className="block max-w-[260px]">
          <span className="tabular font-mono text-accent">{formatNoteTime(marker.time)}</span> {noteSummary(marker.text)}
        </span>
      }
    >
      <button
        type="button"
        aria-label={`Note at ${formatNoteTime(marker.time)}: ${noteSummary(marker.text, 80)}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => onSeek(marker.time)}
        className="absolute top-0 flex h-[11px] w-[13px] -translate-x-1/2 cursor-pointer items-start justify-center outline-none focus-visible:ring-2 focus-visible:ring-accent"
        style={{ left: `${marker.fraction * 100}%` }}
      >
        <span aria-hidden="true" className="mt-px h-[7px] w-[7px] rotate-45 rounded-[1px] bg-accent shadow-[0_0_6px_rgb(245_181_68/0.6)]" />
      </button>
    </Tooltip>
  );
}

function MarkerTip({ bin, logs }: { bin: LogBin; logs: ReplayLog[] }) {
  const log = logs[bin.worst];
  const first = (log.text || '(empty)').split('\n')[0];
  return (
    <div
      className="elevated pointer-events-none absolute bottom-full z-10 mb-1 w-max max-w-[min(320px,80vw)] -translate-x-1/2 rounded-[6px] border border-rule-strong bg-ink-3 px-2 py-1.5 font-mono text-[11px] text-fg"
      style={{ left: `clamp(80px, ${bin.fraction * 100}%, calc(100% - 80px))` }}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="uppercase tracking-[0.04em]" style={{ color: logColorHex(log.color) }}>
          {LEVEL_NAME[log.level] ?? 'Log'}
          {bin.count > 1 && ` + ${bin.count - 1} more`}
        </span>
        <span className="tabular text-fg-3">{formatPlayhead(log.time, 3)}</span>
      </div>
      <p className="mt-1 line-clamp-3 break-words text-fg-2">{first}</p>
    </div>
  );
}

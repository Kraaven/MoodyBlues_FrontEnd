import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, MoreHorizontal, Pin, PinOff, RotateCw, Share2, StickyNote, Trash2, TriangleAlert, X } from 'lucide-react';
import { errorText } from '../../api/client';
import { sceneFilePath, useBulkDeleteSessions, useScene, useDeleteSession, useRecompileSession, useSession, useSetPinned } from '../../api/queries';
import type { ProjectSessionItem } from '../../api/types';
import { ShareDialog } from '../../share/ShareDialog';
import { isPlainClick, leaveHome } from '../../stage/handoff';
import { Panel } from '../../shell/WorkspaceLayout';
import { Button, IconButton } from '../../ui/Button';
import { SessionStatusLabel, Tag, versionLabel } from '../../ui/Chip';
import { ConfirmDialog } from '../../ui/Dialog';
import { Menu } from '../../ui/Menu';
import { SelectField } from '../../ui/SelectField';
import { SessionLabel, TagChips } from '../../ui/SessionMeta';
import { EmptyState, ErrorState } from '../../ui/States';
import { Tooltip } from '../../ui/Tooltip';
import { useToast } from '../../ui/Toast';
import { cn } from '../../ui/cn';
import { formatBytes, formatCaptured, formatCount, formatDateTime, formatDuration, plural, sessionHandle } from '../../lib/format';
import { retentionNote } from '../../lib/retention';
import { metadataLine } from '../../lib/sessionMeta';
import { busyCount, describeBulkDelete, type BulkDeleteOutcome } from './bulkDelete';
import { DebouncedField } from './DebouncedField';
import {
  isFiltered,
  naturalDir,
  PAGE_SIZE,
  RECORDING_SORTS,
  RECORDING_STATUSES,
  sortBy,
  type RecordingSort,
  type RecordingsFilter,
} from './recordingsFilter';

const SORT_LABEL: Record<RecordingSort, string> = {
  created: 'Captured',
  duration: 'Duration',
  status: 'Status',
  scene: 'Scene',
  warnings: 'Warnings',
  errors: 'Errors',
  label: 'Label',
  build: 'Build',
};

const STATUS_LABEL: Record<string, string> = { Compiling: 'Building', WaitingForScene: 'Waiting for scene' };

const grid = 'grid grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-x-3 md:grid-cols-[28px_minmax(240px,1.7fr)_minmax(110px,1fr)_minmax(110px,0.9fr)_84px_70px_128px_36px] md:items-center md:gap-x-5';

export function Filters({
  filter,
  update,
  clear,
  scenes,
}: {
  filter: RecordingsFilter;
  update: (patch: Partial<RecordingsFilter>) => void;
  clear: () => void;
  scenes: { value: string; label: string }[];
}) {
  return (
    <form role="search" aria-label="Filter recordings" onSubmit={(e) => e.preventDefault()} className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <DebouncedField
          className="col-span-2 md:col-span-2"
          label="Search"
          type="search"
          placeholder="Label, build, platform, scene or tag"
          value={filter.search}
          onCommit={(search) => update({ search })}
        />
        <SelectField label="Scene" value={filter.sceneId} onChange={(sceneId) => update({ sceneId })} options={[{ value: '', label: 'All scenes' }, ...scenes]} />
        <SelectField
          label="Status"
          value={filter.status}
          onChange={(status) => update({ status: status as RecordingsFilter['status'] })}
          options={[{ value: '', label: 'Any status' }, ...RECORDING_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] ?? s }))]}
        />
      </div>
      <details className="group" open={Boolean(filter.from || filter.to || filter.minDuration || filter.maxDuration || filter.shared || filter.tag || filter.hasIssues) || undefined}>
        <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-[var(--radius-control)] py-1 text-[13px] text-fg-2 transition-colors hover:text-fg [&::-webkit-details-marker]:hidden">
          More filters
          <span aria-hidden="true" className="text-fg-3 transition-transform group-open:rotate-90">
            ›
          </span>
        </summary>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          <DebouncedField label="From" type="date" value={filter.from} max={filter.to || undefined} onCommit={(from) => update({ from })} delay={0} />
          <DebouncedField label="To" type="date" value={filter.to} min={filter.from || undefined} onCommit={(to) => update({ to })} delay={0} />
          <DebouncedField label="Shortest (seconds)" type="number" inputMode="decimal" min={0} value={filter.minDuration} onCommit={(minDuration) => update({ minDuration })} />
          <DebouncedField label="Longest (seconds)" type="number" inputMode="decimal" min={0} value={filter.maxDuration} onCommit={(maxDuration) => update({ maxDuration })} />
          <DebouncedField label="Tag" placeholder="exact tag" value={filter.tag} onCommit={(tag) => update({ tag: tag.trim().toLowerCase() })} />
          <SelectField
            label="Shared"
            value={filter.shared}
            onChange={(shared) => update({ shared: shared as RecordingsFilter['shared'] })}
            options={[
              { value: '', label: 'Either' },
              { value: 'yes', label: 'Shared by link' },
              { value: 'no', label: 'Not shared' },
            ]}
          />
          <div className="col-span-2 flex items-end pb-1.5">
            <label className="flex cursor-pointer items-center gap-2.5 text-[14px] text-fg-2">
              <input
                type="checkbox"
                checked={filter.hasIssues}
                onChange={(e) => update({ hasIssues: e.target.checked })}
                className="h-[18px] w-[18px] cursor-pointer accent-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
              Has warnings or errors
            </label>
          </div>
        </div>
      </details>
      <div className="flex flex-wrap items-end gap-3">
        <SelectField
          className="w-44"
          label="Sort by"
          value={filter.sort}
          onChange={(sort) => update({ sort: sort as RecordingSort, dir: naturalDir(sort as RecordingSort) })}
          options={RECORDING_SORTS.map((s) => ({ value: s, label: SORT_LABEL[s] }))}
        />
        <IconButton
          label={filter.dir === 'asc' ? 'Ascending. Switch to descending' : 'Descending. Switch to ascending'}
          className="border border-rule"
          onClick={() => update({ dir: filter.dir === 'asc' ? 'desc' : 'asc' })}
        >
          {filter.dir === 'asc' ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
        </IconButton>
        {isFiltered(filter) && (
          <Button variant="ghost" size="sm" className="mb-1" onClick={clear}>
            <X className="h-4 w-4" />
            Clear filters
          </Button>
        )}
      </div>
    </form>
  );
}

export function Results({
  projectId,
  filter,
  items,
  total,
  pages,
  stale,
  refreshError,
  live,
  update,
  clear,
}: {
  projectId: string;
  filter: RecordingsFilter;
  items: ProjectSessionItem[];
  total: number;
  pages: number;
  stale: boolean;
  refreshError: string | null;
  live: boolean;
  update: (patch: Partial<RecordingsFilter>) => void;
  clear: () => void;
}) {
  const notify = useToast();
  const remove = useBulkDeleteSessions(projectId);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [outcome, setOutcome] = useState<BulkDeleteOutcome | null>(null);

  // Rows that left the page (a delete, another filter) are no longer chosen.
  const ids = useMemo(() => items.map((i) => i.id).join(','), [items]);
  useEffect(() => {
    setSelected((old) => {
      const present = new Set(ids.split(','));
      const kept = [...old].filter((id) => present.has(id));
      return kept.length === old.size ? old : new Set(kept);
    });
  }, [ids]);

  const chosen = items.filter((i) => selected.has(i.id));
  const allChosen = items.length > 0 && chosen.length === items.length;
  const toggle = (id: string) =>
    setSelected((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const sortButton = (sort: RecordingSort, label: string) => {
    const active = filter.sort === sort;
    return (
      <button
        type="button"
        onClick={() => {
          const next = sortBy(filter, sort);
          update({ sort: next.sort, dir: next.dir });
        }}
        aria-label={`Sort by ${label.toLowerCase()}${active ? (filter.dir === 'asc' ? ', ascending' : ', descending') : ''}`}
        className={cn('inline-flex items-center gap-1 rounded-[4px] transition-colors hover:text-fg', active && 'text-fg')}
      >
        {label}
        {active && (filter.dir === 'asc' ? <ArrowUp aria-hidden="true" className="h-3 w-3" /> : <ArrowDown aria-hidden="true" className="h-3 w-3" />)}
      </button>
    );
  };

  if (items.length === 0) {
    return isFiltered(filter) ? (
      <EmptyState
        title="No recordings match"
        action={
          <Button variant="secondary" onClick={clear}>
            Clear filters
          </Button>
        }
      >
        Nothing in this project fits these filters. Widen the dates or durations, or remove a filter.
      </EmptyState>
    ) : (
      <EmptyState title="No recordings yet">Press Play in Unity with recording on, and the recording appears here.</EmptyState>
    );
  }

  const first = filter.page * PAGE_SIZE + 1;
  const last = filter.page * PAGE_SIZE + items.length;

  return (
    <div aria-busy={stale} className={cn('transition-opacity', stale && 'opacity-60')}>
      {refreshError && <ErrorState className="mb-3" error={refreshError} title="Could not refresh the list" />}
      {outcome?.partial && (
        <div role="status" className="mb-3 flex items-start gap-3 rounded-[var(--radius-card)] border border-caution/30 bg-caution/8 px-4 py-3">
          <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-caution" />
          <div className="min-w-0 flex-1 text-[13px] text-fg-2">
            <p className="font-medium text-fg">{outcome.message}</p>
            <ul className="mt-1 space-y-0.5">
              {outcome.skipped.map((s) => (
                <li key={s.id}>
                  <span className="font-mono text-fg">{s.handle}</span> was {s.reason}.
                </li>
              ))}
            </ul>
          </div>
          <IconButton label="Dismiss" size="xs" onClick={() => setOutcome(null)}>
            <X className="h-3.5 w-3.5" />
          </IconButton>
        </div>
      )}

      <div className={cn(grid, 'mb-2 px-3 text-[12px] text-fg-3 md:px-[18px]')}>
        <input
          type="checkbox"
          aria-label={allChosen ? 'Deselect all recordings on this page' : 'Select all recordings on this page'}
          checked={allChosen}
          onChange={() => setSelected(allChosen ? new Set() : new Set(items.map((i) => i.id)))}
          className="mt-0.5 h-[18px] w-[18px] cursor-pointer accent-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        />
        {chosen.length > 0 ? (
          <div className="col-span-1 flex flex-wrap items-center gap-3 md:col-span-6">
            <span role="status" className="tabular text-[13px] text-fg">
              {chosen.length} selected
            </span>
            <Button variant="danger" size="sm" onClick={() => setConfirming(true)}>
              <Trash2 className="h-4 w-4" />
              Delete
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              Clear selection
            </Button>
          </div>
        ) : (
          <>
            <span className="hidden gap-3 md:flex">{sortButton('label', 'Recording')}</span>
            <span className="hidden md:block">{sortButton('scene', 'Scene')}</span>
            <span className="hidden md:block">{sortButton('build', 'Build')}</span>
            <span className="hidden md:block">{sortButton('errors', 'Logs')}</span>
            <span className="hidden md:block">{sortButton('duration', 'Duration')}</span>
            <span className="hidden md:block">{sortButton('created', 'Captured')}</span>
            <span className="md:hidden">Select recordings to delete several at once.</span>
          </>
        )}
      </div>

      <Panel className="overflow-hidden">
      <ul aria-label="Recordings" className="divide-y divide-rule">
        {items.map((s) => (
          <Row key={s.id} item={s} projectId={projectId} chosen={selected.has(s.id)} onToggle={() => toggle(s.id)} onTag={(tag) => update({ tag })} />
        ))}
      </ul>
      </Panel>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[12px] text-fg-3">
        <span role="status" className="tabular">
          {live ? 'Refreshing while a recording is live.' : ''}
        </span>
        <div className="flex items-center gap-5 pr-2">
          <span className="tabular">
            {formatCount(first)}–{formatCount(last)} of {formatCount(total)}
          </span>
          <IconButton label="Previous page" size="xs" disabled={filter.page === 0} onClick={() => update({ page: filter.page - 1 })}>
            <ArrowLeft className="h-3.5 w-3.5" />
          </IconButton>
          <IconButton label="Next page" size="xs" disabled={filter.page >= pages - 1} onClick={() => update({ page: filter.page + 1 })}>
            <ArrowRight className="h-3.5 w-3.5" />
          </IconButton>
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete ${plural(chosen.length, 'recording')}?`}
        confirmLabel={`Delete ${plural(chosen.length, 'recording')}`}
        body={
          <>
            <p>
              {plural(chosen.length, 'recording')} and {formatBytes(chosen.reduce((n, i) => n + i.replaySizeBytes + i.rawLogSizeBytes, 0))} of data are deleted for good, including their notes and share links.
            </p>
            {busyCount(items, selected) > 0 && (
              <p className="text-caution">
                {plural(busyCount(items, selected), 'of them is', 'of them are')} still recording or being built, and will be skipped.
              </p>
            )}
          </>
        }
        onConfirm={async () => {
          const result = await remove.mutateAsync([...selected]);
          const done = describeBulkDelete(result);
          setOutcome(done);
          setSelected(new Set(done.remaining));
          notify(done.message, done.partial ? 'error' : 'ok');
        }}
      />
    </div>
  );
}

function Row({ item: s, projectId, chosen, onToggle, onTag }: { item: ProjectSessionItem; projectId: string; chosen: boolean; onToggle: () => void; onTag: (tag: string) => void }) {
  const notify = useToast();
  const recompile = useRecompileSession();
  const remove = useDeleteSession();
  const setPinned = useSetPinned();
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();
  const note = retentionNote(s);
  const href = `/projects/${projectId}/scenes/${encodeURIComponent(s.sceneId)}/sessions/${encodeURIComponent(s.id)}`;
  const meta = metadataLine(s.metadata);
  const handle = sessionHandle(s.id);
  // The version it was recorded in, from the scene's own detail (the list carries only its number); unknown until that has loaded.
  const scene = useScene(projectId, s.sceneId).data;
  const hash = s.sceneVersion === null || !scene ? undefined : [scene.current, ...scene.archived].find((v) => v?.version === s.sceneVersion)?.hash;
  const target = hash ? { url: sceneFilePath(projectId, s.sceneId, hash), hash } : null;
  // A plain click opens the recording through the home's exit (the page fades, the camera holds); anything else is an ordinary link.
  const open = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    leaveHome(() => navigate(href), target);
  };
  return (
    <li className={cn(grid, 'group relative px-3 py-3 text-[14px] transition-colors duration-[140ms] focus-within:bg-ink-3/60 hover:bg-ink-3/60 md:px-[18px]', chosen && 'bg-accent/8')}>
      <input
        type="checkbox"
        aria-label={`Select recording ${handle}`}
        checked={chosen}
        onChange={onToggle}
        className="relative z-10 mt-0.5 h-[18px] w-[18px] cursor-pointer accent-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      />
      <div className="min-w-0">
        <Link to={href} onClick={open} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-accent focus-visible:after:ring-inset">
          <span className="tabular font-mono text-[12px] text-fg-3 transition-colors group-hover:text-accent">{handle}</span>
          <SessionStatusLabel status={s.status} />
          {s.isPublic && <Tag tone="accent">Public</Tag>}
          {s.pinned && <Tag>Kept</Tag>}
          {note?.kind === 'deletes' && <span className={cn('text-[12px]', note.soon ? 'text-caution' : 'text-fg-3')}>{note.text}</span>}
          {s.noteCount > 0 && (
            <span className="inline-flex items-center gap-1 text-[12px] text-fg-2" title={plural(s.noteCount, 'note')}>
              <StickyNote aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
              <span className="tabular">{s.noteCount}</span>
              <span className="sr-only">{s.noteCount === 1 ? 'note' : 'notes'}</span>
            </span>
          )}
          {s.status === 'Ready' && !s.endedCleanly && (
            <Tooltip content="Did not end cleanly: the end of the recording may be missing.">
              <TriangleAlert className="relative z-10 h-4 w-4 shrink-0 text-caution" aria-label="Did not end cleanly" />
            </Tooltip>
          )}
        </Link>
        {s.status === 'Failed' && s.errorMessage && (
          <p className="mt-1 truncate text-[12px] text-danger" title={s.errorMessage}>
            {s.errorMessage}
          </p>
        )}
        {(s.metadata.label || s.metadata.tags.length > 0) && (
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
            <SessionLabel metadata={s.metadata} />
            <TagChips tags={s.metadata.tags} onPick={onTag} />
          </div>
        )}
        <p className="mt-1 truncate text-[12px] text-fg-3 md:hidden">
          {s.sceneName}
          {s.sceneVersion !== null && ` ${versionLabel(s.sceneVersion)}`}
          {meta && ` · ${meta}`} · {s.durationSeconds > 0 ? formatDuration(s.durationSeconds) : 'no length'} · {formatCaptured(s.createdAtUtc)}
        </p>
      </div>
      <div className="hidden min-w-0 md:block">
        <p className="truncate text-fg" title={s.sceneName}>
          {s.sceneName}
        </p>
        <p className="text-[12px] text-fg-3">{s.sceneVersion !== null ? versionLabel(s.sceneVersion) : 'not uploaded'}</p>
      </div>
      <div className="hidden min-w-0 md:block">
        <p className="truncate text-fg-2" title={s.metadata.buildVersion ?? undefined}>
          {s.metadata.buildVersion ?? '—'}
        </p>
        <p className="truncate text-[12px] text-fg-3" title={[s.metadata.platform, s.metadata.unityVersion && `Unity ${s.metadata.unityVersion}`].filter(Boolean).join(' · ')}>
          {[s.metadata.platform, s.metadata.unityVersion && `Unity ${s.metadata.unityVersion}`].filter(Boolean).join(' · ') || ' '}
        </p>
      </div>
      <div className="hidden font-mono text-[12px] md:block">
        {s.status !== 'Ready' ? (
          <span className="text-fg-3">—</span>
        ) : s.errorLogCount + s.warningLogCount + s.infoLogCount === 0 ? (
          <span className="text-fg-3">No logs</span>
        ) : (
          <span className="tabular flex flex-col">
            {s.errorLogCount > 0 && <span className="text-danger">{formatCount(s.errorLogCount)} err</span>}
            {s.warningLogCount > 0 && <span className="text-caution">{formatCount(s.warningLogCount)} warn</span>}
            {s.errorLogCount === 0 && s.warningLogCount === 0 && <span className="text-fg-2">{formatCount(s.infoLogCount)} log</span>}
          </span>
        )}
      </div>
      <span className="tabular hidden font-mono text-[13px] text-fg md:block">{s.durationSeconds > 0 ? formatDuration(s.durationSeconds) : '—'}</span>
      <Tooltip content={formatDateTime(s.createdAtUtc)}>
        <span className="relative z-10 hidden w-fit text-fg-2 md:block">{formatCaptured(s.createdAtUtc)}</span>
      </Tooltip>
      <div className="relative z-10 flex items-center justify-end">
        <Menu
          trigger={
            <IconButton label={`Actions for recording ${handle}`} size="sm" tooltip={false} className="opacity-60 group-hover:opacity-100">
              <MoreHorizontal className="h-4 w-4" />
            </IconButton>
          }
          items={[
            { label: 'Share…', icon: Share2, onSelect: () => setSharing(true) },
            {
              label: s.pinned ? 'Stop keeping' : 'Keep this recording',
              icon: s.pinned ? PinOff : Pin,
              onSelect: () =>
                setPinned.mutate(
                  { sessionId: s.id, pinned: !s.pinned },
                  { onSuccess: (pin) => notify(pin.pinned ? 'Kept. This recording is not deleted automatically.' : 'No longer kept.'), onError: (err) => notify(errorText(err), 'error') },
                ),
            },
            // Only a build that failed can be rebuilt; a good replay is never rebuilt from here.
            ...(s.status === 'Failed'
              ? [
                  {
                    label: 'Rebuild replay',
                    icon: RotateCw,
                    onSelect: () => recompile.mutate(s.id, { onSuccess: () => notify('Rebuilding the replay.'), onError: (err) => notify(errorText(err), 'error') }),
                  },
                ]
              : []),
            { label: 'Delete recording', icon: Trash2, danger: true, separated: true, onSelect: () => setDeleting(true) },
          ]}
        />
      </div>
      {sharing && <ShareFromRow id={s.id} onClose={() => setSharing(false)} />}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete this recording?"
        confirmLabel="Delete recording"
        disabledReason={s.status === 'Recording' || s.status === 'Compiling' ? 'This recording is still being made or built. Wait for it to finish.' : null}
        body={
          <p>
            The recording from <span className="text-fg">{formatDateTime(s.createdAtUtc)}</span>
            {s.durationSeconds > 0 && <> ({formatDuration(s.durationSeconds)})</>} and its {formatBytes(s.replaySizeBytes + s.rawLogSizeBytes)} of data are deleted for good.
          </p>
        }
        onConfirm={async () => {
          await remove.mutateAsync(s.id);
          notify('Recording deleted.');
        }}
      />
    </li>
  );
}

/** A list row does not carry its share link, so the dialog opens once the recording's own detail has arrived. */
function ShareFromRow({ id, onClose }: { id: string; onClose: () => void }) {
  const detail = useSession(id);
  const notify = useToast();
  useEffect(() => {
    if (detail.isError) {
      notify(errorText(detail.error), 'error');
      onClose();
    }
  }, [detail.isError, detail.error, notify, onClose]);
  return detail.data ? <ShareDialog target={detail.data} onClose={onClose} /> : null;
}

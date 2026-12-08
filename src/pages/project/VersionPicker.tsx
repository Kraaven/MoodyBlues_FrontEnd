import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Hourglass } from 'lucide-react';
import { DropdownMenu as M } from 'radix-ui';
import { sceneFilePath } from '../../api/queries';
import type { SceneDetail, SceneVersion } from '../../api/types';
import { sceneCache } from '../../prefetch/sceneCache';
import { Tag, versionLabel } from '../../ui/Chip';
import { cn } from '../../ui/cn';
import { Skeleton } from '../../ui/States';
import { formatAgo } from '../../lib/format';
import { sceneVersions, WAITING } from './recordingsFilter';
import { ROW_BASE } from './ScenePicker';

/** The version chip and the list of versions it opens: when each was uploaded, how many recordings, and which are already on this device. */
export function VersionPicker({
  projectId,
  detail,
  version,
  selected,
  onVersion,
}: {
  projectId: string;
  detail: SceneDetail | undefined;
  version: string;
  selected: SceneVersion | null;
  onVersion: (version: string) => void;
}) {
  if (!detail) return <Skeleton className="h-8 w-32" />;
  const waiting = detail.awaitingSceneSessionCount;
  const isWaiting = version === WAITING;
  const label = isWaiting
    ? 'Version: waiting for upload. Choose another version'
    : `Version: ${selected ? versionLabel(selected.version) : 'none'}${selected?.isCurrent ? ', current' : ''}. Choose another version`;
  return (
    <M.Root modal={false}>
      <M.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          className="flex h-8 items-center gap-2 rounded-[var(--radius-control)] border border-rule-strong bg-ink-1 px-2.5 text-[13px] tabular-nums text-fg transition-colors hover:border-fg-3/60 hover:bg-ink-3 data-[state=open]:border-fg-3/60"
        >
          {isWaiting ? (
            <>
              <Hourglass aria-hidden="true" className="h-3.5 w-3.5 text-wait" />
              <span>Waiting for upload</span>
            </>
          ) : (
            <>
              <span className="font-medium">{selected ? versionLabel(selected.version) : 'No version'}</span>
              {selected?.isCurrent && <span className="text-fg-3">current</span>}
            </>
          )}
          <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 text-fg-3" />
        </button>
      </M.Trigger>
      <M.Portal>
        <M.Content
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className="elevated z-[65] max-h-[60vh] w-[min(360px,calc(100vw-16px))] animate-fade overflow-y-auto rounded-[var(--radius-card)] border border-rule-strong/70 bg-ink-2 p-1.5"
        >
          <VersionRows projectId={projectId} detail={detail} value={version} waiting={waiting} onVersion={onVersion} />
        </M.Content>
      </M.Portal>
    </M.Root>
  );
}

function VersionRows({ projectId, detail, value, waiting, onVersion }: { projectId: string; detail: SceneDetail; value: string; waiting: number; onVersion: (v: string) => void }) {
  const versions = sceneVersions(detail);
  const [local, setLocal] = useState<ReadonlySet<string>>(new Set());

  // One pass when the list opens: which versions this device already holds.
  useEffect(() => {
    let live = true;
    void Promise.all(versions.map(async (v) => ((await sceneCache.has(sceneFilePath(projectId, detail.sceneId, v.hash))) ? v.hash : null))).then((hashes) => {
      if (live) setLocal(new Set(hashes.filter((h): h is string => h !== null)));
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, detail.sceneId]);

  const scrollTo = useRef((el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' })).current;

  return (
    <M.RadioGroup value={value} onValueChange={onVersion}>
      {versions.map((v) => (
        <M.RadioItem
          key={v.hash}
          value={String(v.version)}
          ref={String(v.version) === value ? scrollTo : undefined}
          className={cn(ROW_BASE, 'h-9 gap-3 pl-3 pr-2.5 text-[13px] tabular-nums text-fg data-[state=checked]:font-medium')}
        >
          <span className="flex w-[4.5rem] items-center">{versionLabel(v.version)}</span>
          <span className="flex min-w-0 flex-1 items-center gap-3 font-normal">
            <span className="w-[5.5rem] shrink-0 truncate text-fg-3">{formatAgo(v.uploadedAtUtc)}</span>
            {v.isCurrent && <Tag>current</Tag>}
          </span>
          <span className="w-8 text-right font-normal text-fg-2">{v.sessionCount}</span>
          <span className="flex w-3 justify-center">
            {local.has(v.hash) && <span role="img" aria-label="On this device: opens instantly" title="On this device: opens instantly" className="h-1.5 w-1.5 rounded-full bg-ok" />}
          </span>
        </M.RadioItem>
      ))}
      {waiting > 0 && (
        <>
          {versions.length > 0 && <M.Separator className="my-1.5 h-px bg-rule" />}
          <M.RadioItem value={WAITING} className={cn(ROW_BASE, 'h-9 gap-2.5 pl-3 pr-2.5 text-[13px] text-fg data-[state=checked]:font-medium')}>
            <Hourglass aria-hidden="true" className="h-3.5 w-3.5 text-wait" />
            <span className="flex-1">Waiting for upload</span>
            <span className="tabular-nums text-fg-2">{waiting}</span>
          </M.RadioItem>
        </>
      )}
    </M.RadioGroup>
  );
}

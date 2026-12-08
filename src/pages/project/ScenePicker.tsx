import { ChevronDown } from 'lucide-react';
import { DropdownMenu as M } from 'radix-ui';
import { useScene } from '../../api/queries';
import type { ProjectScene } from '../../api/types';
import { versionLabel } from '../../ui/Chip';
import { cn } from '../../ui/cn';
import { SnapshotImage } from '../../ui/SnapshotImage';
import { plural, sceneTitle } from '../../lib/format';
import { sceneVersions } from './recordingsFilter';

/** The selected row's amber bar and weight, shared by the scene and version lists. */
export const ROW_BASE =
  'relative flex cursor-default select-none items-center rounded-[var(--radius-control)] outline-none data-[highlighted]:bg-ink-4 ' +
  'before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-accent before:opacity-0 data-[state=checked]:before:opacity-100';

/** The scene's name as the trigger of the list of scenes; plain text when it is the only one. */
export function ScenePicker({
  projectId,
  scenes,
  sceneId,
  name,
  onScene,
}: {
  projectId: string;
  scenes: ProjectScene[];
  sceneId: string;
  name: string;
  onScene: (sceneId: string) => void;
}) {
  const title = 'display min-w-0 truncate text-[22px] font-medium leading-8 tracking-tight text-fg sm:text-[24px]';
  if (scenes.length < 2) return <h2 className={title}>{name}</h2>;
  return (
    <M.Root modal={false}>
      <h2 className="min-w-0">
        <M.Trigger asChild>
          <button
            type="button"
            aria-label={`Scene: ${name}. Choose another scene`}
            className="group/pick -mx-1.5 flex min-w-0 max-w-full items-center gap-1.5 rounded-[var(--radius-control)] px-1.5 text-left"
          >
            <span className={cn(title, 'block')}>{name}</span>
            <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-fg-3 transition-colors group-hover/pick:text-fg group-data-[state=open]/pick:text-fg" />
          </button>
        </M.Trigger>
      </h2>
      <M.Portal>
        <M.Content
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className="elevated z-[65] max-h-[60vh] w-[min(340px,calc(100vw-16px))] animate-fade overflow-y-auto rounded-[var(--radius-card)] border border-rule-strong/70 bg-ink-2 p-1.5"
        >
          <M.RadioGroup value={sceneId} onValueChange={onScene}>
            {scenes.map((s) => (
              <SceneRow key={s.sceneId} projectId={projectId} scene={s} />
            ))}
          </M.RadioGroup>
        </M.Content>
      </M.Portal>
    </M.Root>
  );
}

function SceneRow({ projectId, scene }: { projectId: string; scene: ProjectScene }) {
  // Rows only exist while the list is open, so the counts are fetched on open.
  const detail = useScene(projectId, scene.sceneId).data;
  const recordings = detail ? sceneVersions(detail).reduce((n, v) => n + v.sessionCount, 0) : undefined;
  return (
    <M.RadioItem value={scene.sceneId} className={cn(ROW_BASE, 'group/row gap-3 p-1.5 pl-2.5 text-fg-2 data-[state=checked]:text-fg')}>
      <SnapshotImage hash={scene.latestHash} seed={scene.sceneId} className="h-9 w-16 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] text-fg group-data-[state=checked]/row:font-medium">{sceneTitle(scene)}</span>
        <span className="mt-0.5 flex gap-3 text-[12px] tabular-nums text-fg-3">
          <span>{versionLabel(scene.currentVersion)}</span>
          {recordings !== undefined && <span>{plural(recordings, 'recording')}</span>}
        </span>
      </span>
    </M.RadioItem>
  );
}

import type { SessionMetadata } from '../api/types';
import { cn } from './cn';

/** A session's tags as small chips. A chip is a button when `onPick` is given (it filters by that tag). */
export function TagChips({ tags, onPick, className }: { tags: readonly string[]; onPick?: (tag: string) => void; className?: string }) {
  if (tags.length === 0) return null;
  const chip = 'inline-flex h-5 max-w-[10rem] items-center rounded-[4px] bg-ink-4 px-1.5 text-[11px] leading-none text-fg-2';
  return (
    <ul aria-label="Tags" className={cn('flex flex-wrap items-center gap-1', className)}>
      {tags.map((tag) => (
        <li key={tag} className="min-w-0">
          {onPick ? (
            <button type="button" onClick={() => onPick(tag)} title={`Show recordings tagged ${tag}`} className={cn(chip, 'relative z-10 transition-colors hover:bg-ink-3 hover:text-accent')}>
              <span className="truncate">{tag}</span>
            </button>
          ) : (
            <span className={chip}>
              <span className="truncate">{tag}</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The label the client gave a session, when it gave one. */
export function SessionLabel({ metadata, className }: { metadata: SessionMetadata; className?: string }) {
  if (!metadata.label) return null;
  return (
    <span className={cn('truncate text-fg', className)} title={metadata.label}>
      {metadata.label}
    </span>
  );
}

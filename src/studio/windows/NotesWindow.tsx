import { useEffect, useRef, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { SharedNote } from '../../api/types';
import { errorText } from '../../api/client';
import { useAddNote, useDeleteNote, useEditNote } from '../../api/queries';
import { Button, IconButton } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/Dialog';
import { useToast } from '../../ui/Toast';
import { cn } from '../../ui/cn';
import { formatAgo } from '../../lib/format';
import { usePlaybackTime, type Playback } from '../playback';
import { formatNoteTime, NOTE_MAX_LENGTH, noteProblem, useNoteDraft } from '../notes';
import { seekByUser } from '../userActions';
import { EmptyNote, WindowBody } from './parts';

const textarea =
  'w-full resize-y rounded-[var(--radius-control)] border border-rule bg-ink-1 px-3 py-2 text-[14px] leading-5 text-fg outline-none placeholder:text-fg-3 ' +
  'hover:border-rule-strong focus:border-accent/70 focus:shadow-[0_0_0_3px_rgb(245_181_68/0.16)]';

/**
 * The notes on a recording, by time. The owner writes them at the playhead (the Add note button, the
 * timeline's button or the N key), edits and deletes them; a visitor of a link that includes notes
 * only reads them. Choosing a note moves the playhead to it.
 */
export function NotesWindow({ sessionId, notes, playback, readOnly }: { sessionId: string | null; notes: SharedNote[]; playback: Playback; readOnly: boolean }) {
  return (
    <WindowBody compact>
      {!readOnly && sessionId && <Composer sessionId={sessionId} playback={playback} />}
      {notes.length === 0 ? (
        <EmptyNote>{readOnly ? 'There are no notes on this recording.' : 'No notes yet. Pause where something happens and add one, so you can find it again.'}</EmptyNote>
      ) : (
        <ul aria-label="Notes" className={cn('space-y-2', !readOnly && 'mt-4')}>
          {notes.map((note) => (
            <NoteRow key={note.id} note={note} sessionId={sessionId} playback={playback} readOnly={readOnly} />
          ))}
        </ul>
      )}
    </WindowBody>
  );
}

/** "Add note at 00:12.34" and, once started, the box to write it in. The moment is the one the note was started at, not where the playhead is when it is saved. */
function Composer({ sessionId, playback }: { sessionId: string; playback: Playback }) {
  const draftTime = useNoteDraft((s) => s.time);
  const nonce = useNoteDraft((s) => s.nonce);
  const now = usePlaybackTime(playback, 4);
  const add = useAddNote(sessionId);
  const notify = useToast();
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);

  // A new request (N, the timeline button) starts a fresh note and puts the cursor in it.
  useEffect(() => {
    if (nonce > 0) {
      setText('');
      setTimeout(() => box.current?.focus(), 0);
    }
  }, [nonce]);

  // A note started for one recording is not carried to the next.
  useEffect(() => () => useNoteDraft.getState().clear(), [sessionId]);

  if (draftTime === null) {
    return (
      <Button variant="secondary" size="sm" className="w-full" onClick={() => useNoteDraft.getState().start(playback.time)}>
        <Plus className="h-4 w-4" />
        Add note at {formatNoteTime(now)}
        <kbd className="ml-1 rounded border border-rule-strong bg-ink-1 px-1 font-mono text-[10px] leading-4 text-fg-2">N</kbd>
      </Button>
    );
  }

  const problem = noteProblem(text);
  const save = () => {
    if (problem) return;
    add.mutate(
      { timeSec: draftTime, text: text.trim() },
      {
        onSuccess: () => {
          useNoteDraft.getState().clear();
          setText('');
        },
        onError: (err) => notify(errorText(err, 'Could not save the note.'), 'error'),
      },
    );
  };

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label htmlFor="note-text" className="flex items-baseline justify-between text-[13px] text-fg-2">
        <span>
          New note at <span className="tabular font-mono text-accent">{formatNoteTime(draftTime)}</span>
        </span>
        <span className="tabular text-[12px] text-fg-3">
          {text.length}/{NOTE_MAX_LENGTH}
        </span>
      </label>
      <textarea
        id="note-text"
        ref={box}
        rows={3}
        maxLength={NOTE_MAX_LENGTH}
        value={text}
        placeholder="What happened here?"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            useNoteDraft.getState().clear();
          } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            save();
          }
        }}
        className={textarea}
      />
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-[12px] text-fg-3">Ctrl+Enter saves, Esc cancels.</span>
        <Button variant="ghost" size="sm" onClick={() => useNoteDraft.getState().clear()}>
          Cancel
        </Button>
        <Button type="submit" size="sm" loading={add.isPending} disabled={Boolean(problem)}>
          Save note
        </Button>
      </div>
    </form>
  );
}

function NoteRow({ note, sessionId, playback, readOnly }: { note: SharedNote; sessionId: string | null; playback: Playback; readOnly: boolean }) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  return (
    <li className="rounded-[var(--radius-control)] border border-rule bg-ink-1 p-3">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => seekByUser(playback, note.timeSec)}
          aria-label={`Jump to ${formatNoteTime(note.timeSec)}`}
          title="Jump to this moment"
          className="tabular rounded-[4px] bg-accent/14 px-1.5 py-0.5 font-mono text-[12px] text-accent transition-colors hover:bg-accent/25"
        >
          {formatNoteTime(note.timeSec)}
        </button>
        <span className="min-w-0 flex-1 truncate text-[12px] text-fg-3">{formatAgo(note.createdAtUtc)}</span>
        {!readOnly && sessionId && !editing && (
          <>
            <IconButton label="Edit note" size="xs" onClick={() => setEditing(true)}>
              <Pencil className="h-3.5 w-3.5" />
            </IconButton>
            <IconButton label="Delete note" size="xs" onClick={() => setDeleting(true)}>
              <Trash2 className="h-3.5 w-3.5" />
            </IconButton>
          </>
        )}
      </div>
      {editing && sessionId ? (
        <EditForm note={note} sessionId={sessionId} onDone={() => setEditing(false)} />
      ) : (
        <p className="mt-2 whitespace-pre-wrap break-words text-[14px] leading-5 text-fg">{note.text}</p>
      )}
      {!readOnly && sessionId && <DeleteNote note={note} sessionId={sessionId} open={deleting} onOpenChange={setDeleting} />}
    </li>
  );
}

function EditForm({ note, sessionId, onDone }: { note: SharedNote; sessionId: string; onDone: () => void }) {
  const edit = useEditNote(sessionId);
  const notify = useToast();
  const [text, setText] = useState(note.text);
  const problem = noteProblem(text);
  const save = () => {
    if (problem || text.trim() === note.text) return onDone();
    edit.mutate(
      { id: note.id, timeSec: note.timeSec, text: text.trim() },
      { onSuccess: onDone, onError: (err) => notify(errorText(err, 'Could not save the note.'), 'error') },
    );
  };
  return (
    <form
      className="mt-2 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <textarea
        autoFocus
        rows={3}
        aria-label="Note text"
        maxLength={NOTE_MAX_LENGTH}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onDone();
          } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            save();
          }
        }}
        className={textarea}
      />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="sm" loading={edit.isPending} disabled={Boolean(problem)}>
          Save
        </Button>
      </div>
    </form>
  );
}

function DeleteNote({ note, sessionId, open, onOpenChange }: { note: SharedNote; sessionId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const remove = useDeleteNote(sessionId);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Delete this note?"
      confirmLabel="Delete note"
      body={
        <p>
          The note at <span className="tabular font-mono text-fg">{formatNoteTime(note.timeSec)}</span> is deleted for good.
        </p>
      }
      onConfirm={async () => {
        await remove.mutateAsync(note.id);
      }}
    />
  );
}

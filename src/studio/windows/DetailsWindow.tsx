import { useMemo } from 'react';
import { CheckCircle2, TriangleAlert, XCircle } from 'lucide-react';
import type { SessionDetail, SharedSessionDetail } from '../../api/types';
import { useSetPinned } from '../../api/queries';
import { errorText } from '../../api/client';
import { retentionNote } from '../../lib/retention';
import { Button } from '../../ui/Button';
import { useToast } from '../../ui/Toast';
import type { Replay } from '../../viewer/replay/replayFile';
import { SessionStatusLabel } from '../../ui/Chip';
import { TagChips } from '../../ui/SessionMeta';
import { hasMetadata } from '../../lib/sessionMeta';
import { formatBytes, formatCount, formatDateTime, formatDuration, plural } from '../../lib/format';
import { Row, Rule, SectionTitle, WindowBody } from './parts';

interface HealthRow {
  ok: boolean;
  label: string;
  detail?: string;
}

function healthRows(session: SharedSessionDetail, replay: Replay | null): HealthRow[] {
  let gaps = 0;
  let reconnects = 0;
  for (const e of replay?.events ?? []) {
    if (e.type === 'DataGap') gaps++;
    else if (e.type === 'Connected' && e.a > 0) reconnects++;
  }
  return [
    {
      ok: session.endedCleanly,
      label: session.endedCleanly ? 'Ended cleanly' : 'Did not end cleanly',
      detail: session.endedCleanly ? undefined : 'The game stopped streaming without ending the recording (a crash, a kill or a lost connection). The end may be missing.',
    },
    {
      ok: session.hardClamps === 0,
      label: plural(session.hardClamps, 'hard clamp'),
      detail: session.hardClamps > 0 ? 'Some transforms were outside the configured ranges and are wrong. Raise the ranges in the scene config.' : undefined,
    },
    {
      ok: session.droppedEvents === 0,
      label: plural(session.droppedEvents, 'dropped event'),
      detail: session.droppedEvents > 0 ? 'The client dropped events because the connection could not keep up.' : undefined,
    },
    { ok: gaps === 0, label: plural(gaps, 'data gap'), detail: gaps > 0 ? 'Messages the server rejected; their data is missing from the replay.' : undefined },
    { ok: reconnects === 0, label: plural(reconnects, 'reconnect') },
  ];
}

/** Recording health and the session's facts. Read only, for owners and shared views alike. */
export function DetailsWindow({ session, replay }: { session: SharedSessionDetail | SessionDetail; replay: Replay | null }) {
  const rows = useMemo(() => healthRows(session, replay), [session, replay]);
  // Retention belongs to the owner: a shared view's detail has no `pinned`.
  const owner = 'pinned' in session ? session : null;

  return (
    <WindowBody>
      <div className="flex items-center justify-between">
        <SectionTitle className="mb-0">Recording health</SectionTitle>
        <SessionStatusLabel status={session.status} />
      </div>
      <ul className="mt-4 space-y-3">
        {rows.map((row) => (
          <li key={row.label} className="flex items-start gap-3">
            {row.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" /> : <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-caution" />}
            <div className="min-w-0">
              <p className={row.ok ? 'text-[14px] text-fg-2' : 'text-[14px] text-fg'}>{row.label}</p>
              {!row.ok && row.detail && <p className="mt-0.5 text-[13px] leading-5 text-fg-3">{row.detail}</p>}
            </div>
          </li>
        ))}
        {session.errorMessage && (
          <li className="flex items-start gap-3">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
            <p className="text-[14px] text-danger-soft">{session.errorMessage}</p>
          </li>
        )}
      </ul>
      <Rule />
      <SectionTitle>Recording</SectionTitle>
      <dl>
        {hasMetadata(session.metadata) && (
          <>
            {session.metadata.label && <Row label="Label" title={session.metadata.label}>{session.metadata.label}</Row>}
            {session.metadata.buildVersion && <Row label="Build">{session.metadata.buildVersion}</Row>}
            {session.metadata.platform && <Row label="Platform">{session.metadata.platform}</Row>}
            {session.metadata.unityVersion && <Row label="Unity version">{session.metadata.unityVersion}</Row>}
            {session.metadata.tags.length > 0 && (
              <div className="flex items-start justify-between gap-4 py-[7px]">
                <dt className="shrink-0 text-[14px] text-fg-2">Tags</dt>
                <dd className="min-w-0">
                  <TagChips tags={session.metadata.tags} className="justify-end" />
                </dd>
              </div>
            )}
          </>
        )}
        <Row label="Recorded">{formatDateTime(session.createdAtUtc)}</Row>
        <Row label="Duration">{formatDuration(session.durationSeconds)}</Row>
        <Row label="Objects">{formatCount(session.objectCount)}</Row>
        <Row label="Spawns">{formatCount(session.spawnCount)}</Row>
        <Row label="Keyframes">{formatCount(session.keyframeCount)}</Row>
        <Row label="Replay size">{formatBytes(session.replaySizeBytes)}</Row>
        <Row label="Raw log size">{formatBytes(session.rawLogSizeBytes)}</Row>
        <Row label="Connections">{formatCount(session.connectionCount)}</Row>
        <Row label="Rotation widenings">{formatCount(session.rotationWidenings)}</Row>
      </dl>
      {owner && <KeepSession session={owner} />}
      <p className="mt-3 break-all font-mono text-[11px] text-fg-3" title="Scene version hash">
        {session.sceneHash}
      </p>
    </WindowBody>
  );
}

/** Keep this session past the retention period, or let it age out. */
function KeepSession({ session }: { session: SessionDetail }) {
  const setPinned = useSetPinned();
  const notify = useToast();
  const note = retentionNote(session);
  const toggle = () =>
    setPinned.mutate(
      { sessionId: session.id, pinned: !session.pinned },
      {
        onSuccess: (pin) => notify(pin.pinned ? 'This recording is kept.' : 'This recording follows the retention period again.'),
        onError: (err) => notify(errorText(err), 'error'),
      },
    );
  return (
    <>
      <Rule />
      <SectionTitle>Retention</SectionTitle>
      <div className="flex items-center justify-between gap-3">
        <p className={note?.kind === 'deletes' && note.soon ? 'text-[14px] text-caution' : 'text-[14px] text-fg-2'}>{note?.text ?? 'Not scheduled for deletion'}</p>
        <Button variant="secondary" size="sm" loading={setPinned.isPending} onClick={toggle}>
          {session.pinned ? 'Stop keeping' : 'Keep'}
        </Button>
      </div>
    </>
  );
}

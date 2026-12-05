import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ExternalLink, Hourglass, Play, RotateCw, TriangleAlert } from 'lucide-react';
import { useSharedSession } from '../api/queries';
import type { SharedSessionResponse } from '../api/types';
import { parseStartTime } from '../lib/shareLink';
import { useWindowTitle } from '../lib/useWindowTitle';
import { parseShareSettings } from '../share/shareSettings';
import { StageNotice } from '../stage/StageNotice';
import { StageSurface } from '../stage/StageSurface';
import { idleView, useStage, type StageView } from '../stage/store';
import { useStageRegion } from '../stage/useStageInset';
import { useStageView } from '../stage/useStageView';
import { useReplayBinding } from '../studio/binding';
import { Playback } from '../studio/playback';
import { replayPath, sceneRef as sceneRefFor, type StudioSource } from '../studio/source';
import { Timeline } from '../studio/Timeline';
import { useStudio } from '../studio/studioStore';
import { useReplayQuery } from '../studio/useReplayQuery';
import { Button } from '../ui/Button';
import { Mark } from '../ui/Logo';
import { ErrorState } from '../ui/States';
import { EMBED_PLAYER_ROOT_CLASS, EMBED_REFUSED, EMBED_UNAVAILABLE, embedState } from './embedState';

/**
 * `/embed/:token`: the shared replay and a minimal timeline, for an iframe on someone else's page.
 * No app chrome, no tool windows and no sign-in prompts. The owner has to allow it (the share
 * response says so); otherwise this is a plain notice and nothing is downloaded.
 */
export default function EmbedPage() {
  const { token } = useParams<{ token: string }>();
  const shared = useSharedSession(token);
  const state = embedState({ data: shared.data, error: shared.error, isPending: shared.isPending });
  useWindowTitle(state.kind === 'ready' ? `${state.shared.sceneName} · replay` : undefined);


  switch (state.kind) {
    case 'loading':
      return (
        <Shell>
          <Mark className="animate-pulse text-[40px]" />
        </Shell>
      );
    case 'unavailable':
      return <Notice icon={<TriangleAlert className="h-5 w-5 text-caution" />} title={EMBED_UNAVAILABLE} body="The link may have been made private, reset or deleted, or the address is incomplete." />;
    case 'refused':
      return <Notice icon={<TriangleAlert className="h-5 w-5 text-caution" />} title={EMBED_REFUSED} body="Its owner has not allowed it to be shown on other sites." link={token ? { href: `/share/${encodeURIComponent(token)}`, label: 'Open it on MoodyBlues' } : undefined} />;
    case 'error':
      return (
        <Shell>
          <ErrorState error={state.error} title="This did not load" onRetry={() => shared.refetch()} className="max-w-md" />
        </Shell>
      );
    case 'ready':
      return <Player token={token!} shared={state.shared} />;
  }
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="fixed inset-0 flex items-center justify-center bg-ink-2 p-5">{children}</div>;
}

function Notice({ icon, title, body, link }: { icon: React.ReactNode; title: string; body: string; link?: { href: string; label: string } }) {
  return (
    <Shell>
      <div role="alert" className="w-full max-w-sm rounded-[14px] border border-rule-strong/60 bg-ink-1 p-6 text-center">
        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-ink-4">{icon}</div>
        <p className="display text-[20px] leading-6 text-fg">{title}</p>
        <p className="mt-2 text-[14px] leading-6 text-fg-2">{body}</p>
        {link && (
          <a href={link.href} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-1.5 text-[14px] text-accent hover:text-accent-hover">
            {link.label}
            <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
    </Shell>
  );
}

function Player({ token, shared }: { token: string; shared: SharedSessionResponse }) {
  const [params] = useSearchParams();
  const detail = shared.session;
  const ready = detail.status === 'Ready';
  const source = useMemo<StudioSource>(() => ({ kind: 'share', token }), [token]);
  const [playback] = useState(() => new Playback());
  const region = useRef<HTMLDivElement>(null);
  const sceneState = useStage((s) => s.scene);
  const player = useStudio((s) => s.player);
  const [started, setStarted] = useState(false);

  const replay = useReplayQuery(replayPath(source), ready, detail.compiledAtUtc);
  const settings = useMemo(() => parseShareSettings(shared.settings), [shared.settings]);

  const ref = sceneRefFor(source, detail.sceneId, detail.sceneHash);
  const view: StageView = ready ? { id: 'embed', content: 'studio', scene: ref, control: 'free', dim: 1, durationMs: 900 } : idleView('embed');
  useStageView(view);
  useStageRegion(region);

  useEffect(() => {
    useReplayBinding.getState().bind(replay.data ?? null, replay.data ? playback : null);
    return () => useReplayBinding.getState().bind(null, null);
  }, [replay.data, playback]);

  // The owner's view settings and locks (speed, seeking...) hold here too. Applied once per link.
  useEffect(() => {
    useStudio.getState().enterShare(settings);
    return () => useStudio.getState().leaveShare();
  }, [settings]);

  // Start where the link says (?t=, else the owner's start time), at the owner's speed. The intro waits for Play.
  const urlStart = parseStartTime(params.get('t'));
  useEffect(() => {
    playback.time = urlStart > 0 ? urlStart : settings.playback.startTime;
    playback.opening = { urlStart, shareStart: settings.playback.startTime };
    playback.setSpeed(settings.playback.speed.value);
  }, [playback, urlStart, settings]);
  useEffect(() => {
    useStudio.getState().setIntroGate('waiting');
    return () => useStudio.getState().setIntroGate('open');
  }, [token]);

  const loaded = Boolean(replay.data) && Boolean(player) && sceneState.status === 'ready';
  const failed = replay.isError || sceneState.status === 'error';

  const play = () => {
    setStarted(true);
    // Later than the click: the intro skips on any input, and must not take this one.
    setTimeout(() => useStudio.getState().setIntroGate('open'), 0);
  };

  return (
    <div className={EMBED_PLAYER_ROOT_CLASS}>
      <StageSurface className="absolute inset-0 z-0 touch-none" />
      <div ref={region} aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-2" style={{ bottom: 100 }} />
      <StageNotice />

      {ready && (
        <div className="absolute inset-x-2 bottom-2 z-10">
          <Timeline playback={playback} replay={replay.data ?? null} disabled={!loaded || !started} />
        </div>
      )}

      <a
        href={`/share/${encodeURIComponent(token)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="glass absolute left-2 top-2 z-10 inline-flex h-8 max-w-[70%] items-center gap-2 rounded-[8px] border border-rule-strong/60 px-2.5 text-[12px] text-fg-2 transition-colors hover:text-fg"
      >
        <Mark className="text-[16px]" />
        <span className="truncate">{shared.sceneName}</span>
        <ExternalLink aria-hidden="true" className="h-3 w-3 shrink-0" />
        <span className="sr-only">Open on MoodyBlues (new tab)</span>
      </a>

      {!ready && <NotReady status={detail.status} message={detail.errorMessage} />}
      {ready && !started && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-ink-2/55">
          {failed ? (
            <ErrorState error={replay.error ?? (sceneState.status === 'error' ? sceneState.error : null)} title="This did not load" onRetry={() => { void replay.refetch(); useStage.getState().retryScene(); }} className="mx-4 max-w-sm" />
          ) : (
            <Button size="lg" onClick={play} disabled={!loaded} aria-label={loaded ? 'Play the replay' : 'Loading the replay'}>
              {loaded ? <Play className="h-5 w-5 fill-current" strokeWidth={0} /> : <RotateCw className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {loaded ? 'Play' : 'Loading…'}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function NotReady({ status, message }: { status: string; message: string | null }) {
  const failed = status === 'Failed';
  const title = failed ? 'The replay could not be built' : status === 'Recording' ? 'Still being recorded' : status === 'WaitingForScene' ? 'Waiting for its scene' : 'Building the replay';
  const body = failed ? (message ?? 'The server did not say why.') : status === 'Recording' ? 'The replay is available when the recording ends.' : 'This updates by itself.';
  return (
    <div role="status" className="absolute inset-0 z-20 flex items-center justify-center p-5">
      <div className="glass w-full max-w-sm rounded-[14px] border border-rule-strong/60 p-6 text-center">
        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-ink-4">
          {failed ? <TriangleAlert className="h-5 w-5 text-danger" /> : status === 'Recording' ? <span className="h-3 w-3 animate-pulse-live rounded-full bg-live" /> : <Hourglass className="h-5 w-5 text-wait" />}
        </div>
        <p className="display text-[20px] leading-6 text-fg">{title}</p>
        <p className="mt-2 text-[14px] leading-6 text-fg-2">{body}</p>
      </div>
    </div>
  );
}

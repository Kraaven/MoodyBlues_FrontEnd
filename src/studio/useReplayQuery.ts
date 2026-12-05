import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useStage } from '../stage/store';
import { loadReplay } from './replayClient';

/**
 * The replay of the open session, downloaded and parsed in a worker (a long recording never stalls
 * the page) with its progress shown on the Stage. Nothing is requested until `ready`.
 */
export function useReplayQuery(replayUrl: string | null, ready: boolean, compiledAtUtc: string | null | undefined) {
  const replay = useQuery({
    queryKey: ['replay', replayUrl, compiledAtUtc],
    enabled: Boolean(replayUrl && ready),
    staleTime: Infinity,
    gcTime: 60_000,
    queryFn: async ({ signal }) => {
      const loaded = await loadReplay(
        replayUrl!,
        (received, total) => useStage.getState().setLoading('replay', { label: 'Downloading the replay', received, total }),
        signal,
      );
      useStage.getState().setLoading('replay', null);
      return loaded;
    },
  });
  useEffect(() => {
    if (replay.isError) useStage.getState().setLoading('replay', null);
    return () => useStage.getState().setLoading('replay', null);
  }, [replay.isError]);
  return replay;
}

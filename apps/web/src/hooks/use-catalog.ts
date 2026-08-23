/**
 * The song list for autocomplete. Fetched once and shared by the whole app.
 *
 * Safe to hold in the browser: it is every song including today's answer, so it
 * distinguishes nothing. See docs/03-architecture.md.
 */
import { useEffect, useMemo, useState } from 'react';
import type { CatalogResponse } from '@bs/shared';
import { apiGet } from '../lib/api';
import { buildIndex } from '../lib/search';
import type { IndexedSong } from '../lib/search';

export type Catalog = {
  index: IndexedSong[];
  loading: boolean;
  failed: boolean;
};

export function useCatalog(): Catalog {
  const [songs, setSongs] = useState<CatalogResponse['songs'] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // Runs twice under <StrictMode>; the abort in the cleanup is what makes that
    // harmless, so there is deliberately no ref guard suppressing the second run.
    const controller = new AbortController();

    void (async () => {
      try {
        const body = await apiGet<CatalogResponse>('/songs', controller.signal);
        setSongs(body.songs);
      } catch (cause) {
        if (controller.signal.aborted) return;
        console.error('Could not load the song list:', cause);
        setFailed(true);
      }
    })();

    return () => {
      controller.abort();
    };
  }, []);

  // Normalising 18 songs is cheap, but it happens on every keystroke's render
  // otherwise, and the list will not stay at 18.
  const index = useMemo(() => (songs === null ? [] : buildIndex(songs)), [songs]);

  return { index, loading: songs === null && !failed, failed };
}

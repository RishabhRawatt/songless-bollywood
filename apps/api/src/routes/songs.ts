import { Router } from 'express';
import { catalogHash, publicCatalog } from '../services/catalog';
import type { CatalogResponse } from '@bs/shared';

export const songsRouter = Router();

/**
 * The whole catalog, for client-side autocomplete. Safe to expose: it contains
 * every song including today's answer, so it distinguishes nothing.
 */
songsRouter.get('/songs', (req, res) => {
  const etag = `W/"${catalogHash}"`;

  if (req.headers['if-none-match'] === etag) {
    res.status(304).end();
    return;
  }

  const body: CatalogResponse = { catalogHash, songs: publicCatalog() };
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json(body);
});

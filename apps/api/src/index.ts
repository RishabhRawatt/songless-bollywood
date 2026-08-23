import cors from 'cors';
import express from 'express';
import { config } from './config';
import { catalog, catalogHash, playableCatalog } from './services/catalog';
import { artworkRouter } from './routes/artwork';
import { audioRouter } from './routes/audio';
import { gameRouter } from './routes/game';
import { songsRouter } from './routes/songs';
import type { ApiError } from '@bs/shared';

const app = express();

// Nothing about our stack is the client's business, and the audio route in
// particular should say as little as possible about what is serving it.
app.disable('x-powered-by');

app.use(cors());
app.use(express.json({ limit: '16kb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    catalogHash,
    songs: catalog.length,
    playable: playableCatalog.length,
  });
});

app.use('/api', songsRouter);
app.use('/api', gameRouter);
app.use('/api', audioRouter);
app.use('/api', artworkRouter);

app.use((_req, res) => {
  const body: ApiError = {
    error: { code: 'INTERNAL', message: 'That route does not exist.' },
  };
  res.status(404).json(body);
});

// Single error boundary: upstream and internal detail is logged, never returned.
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error('Unhandled error:', err);
    const body: ApiError = {
      error: { code: 'INTERNAL', message: 'Something went wrong on our side.' },
    };
    res.status(500).json(body);
  },
);

app.listen(config.PORT, () => {
  console.log(`api listening on http://localhost:${config.PORT}`);
  console.log(
    `catalog ${catalogHash} — ${playableCatalog.length}/${catalog.length} playable`,
  );
  if (playableCatalog.length === 0) {
    console.warn('No songs have verified audio yet. Run: npm run resolve:catalog');
  }
});

/**
 * The single error path out of a route.
 *
 * docs/07-conventions.md: the server never leaks a stack trace or an upstream
 * message. Anything we did not raise deliberately becomes INTERNAL and is logged
 * with its real cause, so the player sees one shape and we keep the detail.
 */
import type { Response } from 'express';
import type { ApiError, ErrorCode } from '@bs/shared';

export class GameError extends Error {
  constructor(
    readonly code: ErrorCode,
    /** Written for a player, because some of these are shown verbatim. */
    readonly playerMessage: string,
    readonly status: number,
  ) {
    super(`${code}: ${playerMessage}`);
    this.name = 'GameError';
  }
}

export function sendError(res: Response, error: unknown): void {
  if (error instanceof GameError) {
    const body: ApiError = { error: { code: error.code, message: error.playerMessage } };
    res.status(error.status).json(body);
    return;
  }

  console.error('Unhandled route error:', error);
  const body: ApiError = {
    error: { code: 'INTERNAL', message: 'Something went wrong on our side.' },
  };
  res.status(500).json(body);
}

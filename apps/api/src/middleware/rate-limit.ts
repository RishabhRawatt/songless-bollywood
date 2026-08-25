/**
 * Express middleware factory for rate limiting.
 *
 * Responds 429 with the existing `RATE_LIMITED` error code on limit exceeded.
 * Uses `req.ip` for the key — respects `X-Forwarded-For` when Express has
 * `trust proxy` set.
 */
import type { RequestHandler } from 'express';
import type { ApiError } from '@bs/shared';
import { checkRateLimit } from '../services/rate-limit';
import type { RateLimitConfig } from '../services/rate-limit';

export function rateLimit(config: RateLimitConfig): RequestHandler {
  return (req, res, next) => {
    // req.ip is undefined when trust-proxy is not set and the socket is gone,
    // but Express practically always has it. Fall back to a shared bucket rather
    // than crashing.
    const key = req.ip ?? 'unknown';
    const result = checkRateLimit(key, config);

    if (result.allowed) {
      next();
      return;
    }

    const retryAfterSeconds = Math.ceil(result.retryAfterMs / 1000);
    res.setHeader('Retry-After', String(retryAfterSeconds));

    const body: ApiError = {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Take a breath and try again shortly.',
      },
    };
    res.status(429).json(body);
  };
}

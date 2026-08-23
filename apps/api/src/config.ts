import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

// The .env lives at the monorepo root, but npm runs this workspace's scripts
// with cwd set to apps/api. Resolve from this file instead of cwd so the API
// finds it however it was launched. Real environment variables always win.
loadEnv({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env') });

/**
 * Environment validated once at boot. The process refuses to start when a
 * secret is missing rather than falling back to a default, because a default
 * secret that ships is worse than a crash. See docs/07-conventions.md.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8787),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters'),
  DAILY_SALT: z.string().min(32, 'DAILY_SALT must be at least 32 characters'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const problems = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');

  console.error(
    [
      'Cannot start: environment is incomplete.',
      problems,
      '',
      'Fix it with:',
      '  cp .env.example .env',
      "  node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"",
      'and paste the output into SESSION_SECRET and DAILY_SALT (use two different values).',
    ].join('\n'),
  );
  process.exit(1);
}

export const config = parsed.data;
export const isProduction = config.NODE_ENV === 'production';

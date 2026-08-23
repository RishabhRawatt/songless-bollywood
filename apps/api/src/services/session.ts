/**
 * Stateless game sessions, carried entirely in a token the client holds.
 *
 * The token is *encrypted*, not merely signed. docs/03-architecture.md is explicit
 * about this: a signed-but-readable token would put the answer in the client's
 * hands on the first request, which is the one thing the server exists to prevent.
 * AES-256-GCM gives confidentiality and integrity together — the auth tag is the
 * signature, so a tampered token fails to decrypt rather than decrypting to
 * something we then have to distrust.
 *
 * The secret is a constructor argument rather than an import of `config`, so tests
 * can use a fixed key without booting the environment validator.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { attemptSchema, gameModeSchema } from '@bs/shared';

const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;

const sessionPayloadSchema = z.object({
  mode: gameModeSchema,
  songId: z.string().min(1),
  attempts: z.array(attemptSchema),
  /** Null for practice. For daily, this is what expires the token. */
  dayIndex: z.number().int().nullable(),
  issuedAt: z.number().int().positive(),
});
export type SessionPayload = z.infer<typeof sessionPayloadSchema>;

export type SessionCodec = {
  encode(payload: SessionPayload): string;
  decode(token: string): SessionPayload | null;
};

export function createSessionCodec(secret: string): SessionCodec {
  // AES-256 needs exactly 32 bytes and SESSION_SECRET is an arbitrary-length
  // string, so hash it to length rather than truncating or padding.
  const key = createHash('sha256').update(secret).digest();

  return {
    encode(payload) {
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const ciphertext = Buffer.concat([
        cipher.update(JSON.stringify(payload), 'utf8'),
        cipher.final(),
      ]);
      const packed = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
      return `${VERSION}.${packed.toString('base64url')}`;
    },

    decode(token) {
      // Every failure here means the same thing to every caller — "this is not a
      // session" — so they collapse into null rather than into distinguishable
      // errors that would tell an attacker which part they got wrong.
      try {
        const separator = token.indexOf('.');
        if (token.slice(0, separator) !== VERSION) return null;

        const packed = Buffer.from(token.slice(separator + 1), 'base64url');
        if (packed.length <= IV_BYTES + TAG_BYTES) return null;

        const decipher = createDecipheriv(
          'aes-256-gcm',
          key,
          packed.subarray(0, IV_BYTES),
        );
        decipher.setAuthTag(packed.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
        const plaintext = Buffer.concat([
          decipher.update(packed.subarray(IV_BYTES + TAG_BYTES)),
          // Throws when the auth tag does not verify, which is the tamper check.
          decipher.final(),
        ]);

        // Authenticated ciphertext is still JSON we produced in an older version,
        // so it gets parsed rather than trusted.
        return sessionPayloadSchema.parse(JSON.parse(plaintext.toString('utf8')));
      } catch {
        return null;
      }
    },
  };
}

import { describe, expect, it } from 'vitest';
import { createSessionCodec } from './session';
import type { SessionPayload } from './session';

/**
 * docs/07-conventions.md requires a test for token signing and the rejection of
 * tampered tokens. The answer-secrecy assertion below is the one that matters
 * most: it is the difference between "signed" and "encrypted", and a refactor to
 * a plain HMAC would pass every other test in this file.
 */
const SECRET = 'test-secret-that-is-at-least-32-characters-long';
const OTHER_SECRET = 'a-completely-different-secret-of-sufficient-length';

const codec = createSessionCodec(SECRET);

const payload: SessionPayload = {
  mode: 'daily',
  songId: 'kabira-yeh-jawaani-hai-deewani',
  attempts: [{ songId: 'malhari-bajirao-mastani', verdict: 'WRONG' }],
  dayIndex: 234,
  issuedAt: 1_756_000_000_000,
};

describe('session codec', () => {
  it('round trips a payload', () => {
    expect(codec.decode(codec.encode(payload))).toEqual(payload);
  });

  it('never puts the answer in the token', () => {
    const token = codec.encode(payload);

    expect(token).not.toContain('kabira');
    expect(token).not.toContain(payload.songId);
    // Also not merely base64-hidden: decoding the body must not reveal it either.
    const body = Buffer.from(token.slice(token.indexOf('.') + 1), 'base64url').toString(
      'latin1',
    );
    expect(body).not.toContain('kabira');
    expect(body).not.toContain('songId');
  });

  it('issues a different token each time for the same payload', () => {
    // A fresh IV per token, so two players on the same song cannot recognise it.
    expect(codec.encode(payload)).not.toBe(codec.encode(payload));
  });

  it('rejects a tampered ciphertext', () => {
    const token = codec.encode(payload);
    const flipped = `${token.slice(0, -2)}${token.at(-2) === 'A' ? 'B' : 'A'}${token.at(-1) ?? ''}`;

    expect(codec.decode(flipped)).toBeNull();
  });

  it('rejects a truncated token', () => {
    const token = codec.encode(payload);

    expect(codec.decode(token.slice(0, token.length - 8))).toBeNull();
    expect(codec.decode('v1.')).toBeNull();
    expect(codec.decode('v1.AAAA')).toBeNull();
  });

  it('rejects an unknown version prefix', () => {
    const token = codec.encode(payload);

    expect(codec.decode(token.replace(/^v1\./, 'v2.'))).toBeNull();
    expect(codec.decode(token.slice(token.indexOf('.') + 1))).toBeNull();
  });

  it('rejects a token signed with another secret', () => {
    const foreign = createSessionCodec(OTHER_SECRET).encode(payload);

    expect(codec.decode(foreign)).toBeNull();
  });

  it('rejects arbitrary strings without throwing', () => {
    for (const junk of ['', '.', 'v1', 'not a token', 'v1.!!!not-base64!!!']) {
      expect(codec.decode(junk)).toBeNull();
    }
  });
});

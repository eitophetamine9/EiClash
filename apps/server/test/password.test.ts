import { describe, expect, it } from 'vitest';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from '../src/auth/password';

describe('password and session token crypto', () => {
  it('hashes passwords with unique salts and verifies correctly', async () => {
    const hashA = await hashPassword('clash-secret-123');
    const hashB = await hashPassword('clash-secret-123');

    expect(hashA).not.toBe(hashB);
    expect(hashA.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('clash-secret-123', hashA)).toBe(true);
    expect(await verifyPassword('clash-secret-123', hashB)).toBe(true);
    expect(await verifyPassword('wrong-password', hashA)).toBe(false);
  });

  it('rejects malformed stored password hashes', async () => {
    expect(await verifyPassword('anything', 'invalid')).toBe(false);
    expect(await verifyPassword('anything', 'bcrypt$10$a$b$c$d')).toBe(false);
    expect(await verifyPassword('anything', 'scrypt$0$8$1$salt$abcd')).toBe(false);
  });

  it('generates unique session tokens and hashes them with HMAC-SHA256', () => {
    const t1 = generateSessionToken();
    const t2 = generateSessionToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(32);

    const h1 = hashSessionToken(t1, 'secret-a');
    const h1Again = hashSessionToken(t1, 'secret-a');
    const h1OtherSecret = hashSessionToken(t1, 'secret-b');

    expect(h1).toBe(h1Again);
    expect(h1).not.toBe(h1OtherSecret);
    expect(h1).toHaveLength(64);
  });
});

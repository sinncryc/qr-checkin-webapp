import { createHash, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';

export const ADMIN_COOKIE = 'kmfest_admin';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/**
 * The cookie stores a hash of ADMIN_PASSWORD, never the password itself.
 * No password configured -> empty token -> admin stays locked (fail closed).
 */
export function adminToken(): string {
  const pw = process.env.ADMIN_PASSWORD;
  return pw ? sha256(pw) : '';
}

/** Both sides are fixed-length sha256 hex, so timingSafeEqual never throws on length. */
function matches(candidate: string): boolean {
  const expected = adminToken();
  if (!expected || candidate.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(candidate), Buffer.from(expected));
}

export function verifyPassword(password: string): boolean {
  return matches(sha256(password));
}

export function isAdmin(): boolean {
  return matches(cookies().get(ADMIN_COOKIE)?.value ?? '');
}

import { createHmac, timingSafeEqual } from 'node:crypto';

export type UserRole = 'TECHNICIAN' | 'CUSTOMER';

/**
 * roleId -> assistant role (detailed-spec P2). Must match the table in
 * frontend/assistant-web/src/modules/assistant/core/roles.ts.
 * Seed data: 1 ADMIN, 2 MANAGER, 3 STAFF, 4 CUSTOMER. There is no TECHNICIAN role,
 * so every staff-side role gets the Technician toolset (open question 2 in the spec).
 */
export const ROLE_BY_ROLE_ID: Readonly<Record<number, UserRole>> = {
  1: 'TECHNICIAN',
  2: 'TECHNICIAN',
  3: 'TECHNICIAN',
  4: 'CUSTOMER',
};

export interface AccessClaims {
  userId: number;
  roleId: number;
}

function decodeJson(segment: string): unknown {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
}

/**
 * Verifies an HS256 access token issued by Identity Service (same secret as the
 * API Gateway, see JwtTokenVerifier.java). Returns null for anything invalid.
 */
export function verifyAccessToken(token: string, secret: string, nowSeconds = Date.now() / 1000): AccessClaims | null {
  const pieces = token.split('.');
  if (pieces.length !== 3) return null;
  const [header, payload, signature] = pieces;
  try {
    const head = decodeJson(header) as { alg?: unknown };
    if (head.alg !== 'HS256') return null;
    const expected = createHmac('sha256', secret).update(`${header}.${payload}`).digest();
    const actual = Buffer.from(signature, 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    const claims = decodeJson(payload) as { sub?: unknown; role_id?: unknown; type?: unknown; exp?: unknown };
    if (claims.type !== 'access' || typeof claims.exp !== 'number' || claims.exp <= nowSeconds) return null;
    const userId = Number(claims.sub);
    const roleId = Number(claims.role_id);
    if (!Number.isInteger(userId) || !Number.isInteger(roleId)) return null;
    return { userId, roleId };
  } catch {
    return null;
  }
}

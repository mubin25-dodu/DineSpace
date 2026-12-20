import { createHash } from 'node:crypto';

/**
 * Generates a deterministic RFC-4122-shaped UUID from a seed key so
 * re-running `npm run seed` is 100% idempotent and `seed:reset` can
 * target only seeded rows without touching real user data.
 */
export function seedUuid(key: string): string {
  const hex = createHash('sha256')
    .update(`dinespace-seed-v1:${key}`)
    .digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

export const SEED_OWNER_EMAIL = 'mubin9516@gmail.com';
export const SEED_ADMIN_EMAIL = 'admin@dinespace.test';

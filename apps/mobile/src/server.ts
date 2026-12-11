// Which Dream Wedding server this build talks to (docs/STAGING.md in the repo root).
// Store builds talk to production. Every preview build talks to staging, never to
// production: the free web preview (EXPO_PUBLIC_DW_PREVIEW=1, mobile-preview.yml) and
// the EAS development and preview profiles (EXPO_PUBLIC_DW_SERVER=staging, eas.json).
// scripts/release-gate.mjs stops a store build that carries either flag.
export const PRODUCTION_ORIGIN = 'https://weddingplannerfree.com';
export const STAGING_ORIGIN = 'https://dream-wedding-builder-staging.seq-taylor.workers.dev';

export function serverOrigin(flags: { preview?: string; server?: string }): string {
  return flags.preview === '1' || flags.server === 'staging' ? STAGING_ORIGIN : PRODUCTION_ORIGIN;
}

// Expo inlines EXPO_PUBLIC_* only when read as process.env.NAME, so each is read directly.
export const SERVER_ORIGIN = serverOrigin({ preview: process.env.EXPO_PUBLIC_DW_PREVIEW, server: process.env.EXPO_PUBLIC_DW_SERVER });

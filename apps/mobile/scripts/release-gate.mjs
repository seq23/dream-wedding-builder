// Plain Node: EAS runs this before installing dependencies.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Same prefixes as src/billing/provider.ts acceptedKey: a store build without its
// platform's public RevenueCat key would show a paywall that can never buy.
const STORE_KEYS = { ios: ['EXPO_PUBLIC_REVENUECAT_IOS_API_KEY', 'appl_'], android: ['EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY', 'goog_'] };

export function stops(config, env, scorecard) {
  const out = [];
  if (env.EXPO_PUBLIC_DW_PREVIEW) out.push('PREVIEW_BUILD');
  // A build pointed at the staging server (src/server.ts) never reaches a store.
  if (env.EXPO_PUBLIC_DW_SERVER) out.push('STAGING_SERVER');
  // EAS sets EAS_BUILD_PLATFORM; a manual run (no platform) checks both stores.
  const platforms = STORE_KEYS[env.EAS_BUILD_PLATFORM] ? [env.EAS_BUILD_PLATFORM] : Object.keys(STORE_KEYS);
  if (platforms.some(p => !env[STORE_KEYS[p][0]]?.startsWith(STORE_KEYS[p][1]))) out.push('REVENUECAT_KEY_MISSING');
  if (!config.bundleId || config.bundleId.endsWith('.placeholder')) out.push('BUNDLE_ID_PLACEHOLDER');
  for (const key of ['privacyUrl', 'termsUrl']) {
    try {
      const url = new URL(config[key]);
      if (url.protocol !== 'https:' || url.hostname !== 'weddingplannerfree.com' || url.pathname !== (key === 'privacyUrl' ? '/privacy' : '/terms')) throw Error();
    } catch { out.push('LEGAL_LINKS_MISSING'); break; }
  }
  if (!scorecard?.bossOsRowId || !scorecard?.recordedAt) out.push('SCORECARD_NOT_REGISTERED');
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const production = process.env.EAS_BUILD_PROFILE === 'production' || process.env.EAS_BUILD_DISTRIBUTION === 'store';
  if (process.argv.includes('--if-production') && !production) {
    console.log('Release gate: internal/local build; store gate deferred.');
  } else {
    const config = JSON.parse(readFileSync(new URL('../release/config.json', import.meta.url)));
    const scorecard = JSON.parse(readFileSync(new URL('../release/scorecard.json', import.meta.url)));
    const found = stops(config, process.env, scorecard);
    for (const code of found) console.error(`NAMED STOP [${code}] See release/README.md.`);
    if (found.length) process.exitCode = 2;
    else console.log('Release gate: store configuration passes.');
  }
}

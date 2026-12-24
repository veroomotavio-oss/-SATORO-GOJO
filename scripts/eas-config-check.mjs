// Item 11 — Expo/EAS free readiness check. No account, no token, no network.
// Validates app.json + eas.json shape so the owner only has to create the
// free Expo account, link the project, and store EXPO_TOKEN as a secret.
import { readFileSync } from 'node:fs';

export function checkEasConfig(appJson, easJson) {
  const problems = [];
  const warnings = [];
  const expo = appJson?.expo ?? {};
  if (!expo.name) problems.push('app.json: expo.name missing');
  if (!expo.slug) problems.push('app.json: expo.slug missing');
  if (!expo.android?.package) problems.push('app.json: expo.android.package missing');
  if (!expo.owner) warnings.push('app.json: expo.owner not set — EAS will use the logged-in account');
  if (expo.extra?.eas?.projectId) {
    // linked already; nothing to do
  } else {
    warnings.push('app.json: no extra.eas.projectId yet — owner must run eas init once (free) to link');
  }
  const build = easJson?.build ?? {};
  if (build.preview?.android?.buildType !== 'apk') problems.push('eas.json: preview profile must build an apk for phone testing');
  if (build.preview?.distribution !== 'internal') warnings.push('eas.json: preview distribution should be internal');
  if (build.production?.android?.buildType !== 'app-bundle') warnings.push('eas.json: production profile should build an app-bundle for Play Store later');
  const raw = JSON.stringify({ appJson, easJson });
  if (/EXPO_TOKEN|expo_[A-Za-z0-9]{20,}/.test(raw)) problems.push('a token-like value is committed in config — remove it, tokens live only in GitHub Secrets');
  return { ok: problems.length === 0, problems, warnings };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const appJson = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
  const easJson = JSON.parse(readFileSync(new URL('../eas.json', import.meta.url), 'utf8'));
  const r = checkEasConfig(appJson, easJson);
  for (const w of r.warnings) console.log('warning:', w);
  for (const p of r.problems) console.error('problem:', p);
  console.log(r.ok ? 'EAS config ready for owner account/token step (item 11).' : 'EAS config NOT ready.');
  process.exit(r.ok ? 0 : 1);
}

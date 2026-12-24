import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkEasConfig } from './eas-config-check.mjs';

const app = { expo: { name: 'SATORO GOJO', slug: 'satoro-gojo', owner: 'satorogojo', android: { package: 'com.satorogojo.app' } } };
const eas = { build: { preview: { distribution: 'internal', android: { buildType: 'apk' } }, production: { android: { buildType: 'app-bundle' } } } };

test('current config shape passes with link warning only', () => {
  const r = checkEasConfig(app, eas);
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => w.includes('projectId')));
});
test('preview must be apk', () => {
  const bad = structuredClone(eas); bad.build.preview.android.buildType = 'app-bundle';
  assert.equal(checkEasConfig(app, bad).ok, false);
});
test('committed token is rejected', () => {
  const bad = structuredClone(app); bad.expo.extra = { t: 'EXPO_TOKEN=abc' };
  assert.equal(checkEasConfig(bad, eas).ok, false);
});
test('missing package fails', () => {
  const bad = structuredClone(app); delete bad.expo.android.package;
  assert.equal(checkEasConfig(bad, eas).ok, false);
});

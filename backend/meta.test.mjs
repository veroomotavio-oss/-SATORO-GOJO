import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  metaConfigStatus, metaOAuthUrl,
  createMetaInstagramTransport, createMetaFacebookTransport,
} from './meta.mjs';

const ENV = {
  META_APP_ID: 'app-id', META_APP_SECRET: 'shh', META_OAUTH_REDIRECT_URI: 'https://example.com/cb',
  META_IG_USER_ID: '1784', META_IG_ACCESS_TOKEN: 'ig-token',
  META_PAGE_ID: '123', META_PAGE_ACCESS_TOKEN: 'page-token',
};

test('config status reports names only, never values', () => {
  const s = metaConfigStatus(ENV);
  assert.equal(s.instagramReady, true);
  assert.equal(s.facebookReady, true);
  assert.equal(s.oauthReady, true);
  assert.ok(!JSON.stringify(s).includes('ig-token'));
  assert.equal(metaConfigStatus({}).instagramReady, false);
});

test('oauth urls carry official scopes and require state', () => {
  const ig = metaOAuthUrl('instagram', ENV, 'state-123456');
  assert.ok(ig.startsWith('https://www.instagram.com/oauth/authorize?'));
  assert.ok(decodeURIComponent(ig).includes('instagram_business_content_publish'));
  const fb = metaOAuthUrl('facebook', ENV, 'state-123456');
  assert.ok(decodeURIComponent(fb).includes('pages_manage_posts'));
  assert.throws(() => metaOAuthUrl('instagram', ENV, 'x'), /state/);
});

test('instagram publish: container then publish, evidence id returned', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, body: opts.body, auth: opts.headers.Authorization });
    return { ok: true, status: 200, json: async () => ({ id: calls.length === 1 ? 'container-1' : 'post-9' }) };
  };
  const transport = createMetaInstagramTransport({ env: ENV, fetchImpl });
  const out = await transport({ action: 'publish_post', payload: { mediaUrl: 'https://cdn.example.com/a.jpg', caption: 'hi' } });
  assert.equal(out.evidenceRef, 'post-9');
  assert.match(calls[0].url, /graph\.instagram\.com\/v21\.0\/1784\/media$/);
  assert.match(calls[1].url, /\/media_publish$/);
  assert.ok(calls[1].body.includes('creation_id=container-1'));
});

test('facebook publish returns post id as evidence', async () => {
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ id: '123_456' }) });
  const transport = createMetaFacebookTransport({ env: ENV, fetchImpl });
  const out = await transport({ action: 'publish_post', payload: { message: 'hello' } });
  assert.equal(out.evidenceRef, '123_456');
});

test('missing env blocks and names vars only; api errors sanitized', async () => {
  const transport = createMetaInstagramTransport({ env: {}, fetchImpl: async () => { throw new Error('must not call'); } });
  await assert.rejects(
    () => transport({ action: 'publish_post', payload: { mediaUrl: 'https://x.example.com/a.jpg' } }),
    /META_IG_USER_ID, META_IG_ACCESS_TOKEN/,
  );
  const failing = createMetaFacebookTransport({
    env: ENV,
    fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({ error: { code: 190, message: 'token expired' } }) }),
  });
  await assert.rejects(
    () => failing({ action: 'publish_post', payload: { message: 'x' } }),
    (err) => /190/.test(err.message) && !err.message.includes('page-token'),
  );
});

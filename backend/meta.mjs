// Item 8 — official Meta integration transport (free route).
// Instagram API with Instagram Login (graph.instagram.com) and Facebook
// Page publishing (graph.facebook.com). Server-side only: tokens/secrets
// come from backend env, are never logged, returned, or stored in records.
// Nothing here connects an account by itself: without owner-supplied env
// every transport throws naming the missing env vars only. Compatible with
// src/integration-executors.mjs transport signature:
//   transport({ providerId, action, payload, idempotencyKey })
//     -> { evidenceRef }   (provider post id; success is never claimed
//                           without it)

export const META_ENV = Object.freeze({
  appId: 'META_APP_ID',
  appSecret: 'META_APP_SECRET',
  graphVersion: 'META_GRAPH_VERSION',
  redirectUri: 'META_OAUTH_REDIRECT_URI',
  igUserId: 'META_IG_USER_ID',
  igAccessToken: 'META_IG_ACCESS_TOKEN',
  pageId: 'META_PAGE_ID',
  pageAccessToken: 'META_PAGE_ACCESS_TOKEN',
});

export const META_SCOPES = Object.freeze({
  instagram: Object.freeze(['instagram_business_basic', 'instagram_business_content_publish']),
  facebook: Object.freeze([
    'pages_show_list', 'pages_read_engagement', 'pages_manage_posts',
    'instagram_basic', 'instagram_content_publish',
  ]),
});

const present = (env, name) => typeof env?.[name] === 'string' && env[name].trim().length > 0;

/** Names-only config status. Values are never included. */
export function metaConfigStatus(env = {}) {
  const vars = Object.fromEntries(Object.values(META_ENV).map((n) => [n, present(env, n)]));
  return {
    vars,
    instagramReady: vars[META_ENV.igUserId] && vars[META_ENV.igAccessToken],
    facebookReady: vars[META_ENV.pageId] && vars[META_ENV.pageAccessToken],
    oauthReady: vars[META_ENV.appId] && vars[META_ENV.appSecret] && vars[META_ENV.redirectUri],
  };
}

function graphVersion(env) {
  const v = env?.[META_ENV.graphVersion]?.trim();
  if (!v) return 'v21.0';
  if (!/^v\d+\.\d+$/.test(v)) throw new Error(`${META_ENV.graphVersion} must look like v21.0`);
  return v;
}

function requireEnv(env, names) {
  const missing = names.filter((n) => !present(env, n));
  if (missing.length) {
    throw new Error(`Meta integration not connected: missing env ${missing.join(', ')} (see docs/META_INTEGRATION_FREE.md)`);
  }
}

/** Owner OAuth start URLs. `state` is required (CSRF); caller generates it. */
export function metaOAuthUrl(kind, env = {}, state) {
  requireEnv(env, [META_ENV.appId, META_ENV.redirectUri]);
  if (!state || typeof state !== 'string' || state.length < 8) throw new Error('state (min 8 chars) is required');
  const params = new URLSearchParams({
    client_id: env[META_ENV.appId].trim(),
    redirect_uri: env[META_ENV.redirectUri].trim(),
    state,
    response_type: 'code',
  });
  if (kind === 'instagram') {
    params.set('scope', META_SCOPES.instagram.join(','));
    return `https://www.instagram.com/oauth/authorize?${params}`;
  }
  if (kind === 'facebook') {
    params.set('scope', META_SCOPES.facebook.join(','));
    return `https://www.facebook.com/${graphVersion(env)}/dialog/oauth?${params}`;
  }
  throw new Error(`unknown Meta OAuth kind: ${kind}`);
}

async function graphPost(fetchImpl, url, token, fields) {
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON error body */ }
  if (!res.ok || data?.error) {
    // Sanitized: provider code/message only, never the token or request body.
    const code = data?.error?.code ?? res.status;
    const message = String(data?.error?.message ?? 'request failed').slice(0, 200);
    throw new Error(`Meta Graph API error ${code}: ${message}`);
  }
  return data;
}

/**
 * Instagram publish transport (own professional account, Standard Access).
 * Two official calls: create media container from a public https media URL,
 * then publish it. Returns the published media id as evidenceRef.
 */
export function createMetaInstagramTransport({ env = {}, fetchImpl = globalThis.fetch } = {}) {
  return async function metaInstagramTransport({ action, payload = {} }) {
    if (action !== 'publish_post') throw new Error(`unsupported Meta Instagram action: ${action}`);
    requireEnv(env, [META_ENV.igUserId, META_ENV.igAccessToken]);
    if (!/^https:\/\//.test(payload.mediaUrl ?? '')) throw new Error('mediaUrl must be a public https URL');
    const base = `https://graph.instagram.com/${graphVersion(env)}/${env[META_ENV.igUserId].trim()}`;
    const token = env[META_ENV.igAccessToken].trim();
    const isVideo = payload.mediaType === 'REELS' || payload.mediaType === 'STORIES';
    const container = await graphPost(fetchImpl, `${base}/media`, token, {
      ...(isVideo
        ? { media_type: payload.mediaType, video_url: payload.mediaUrl }
        : { image_url: payload.mediaUrl }),
      ...(payload.caption ? { caption: payload.caption } : {}),
    });
    if (!container?.id) throw new Error('Meta Graph API error: container id missing; success not claimed');
    const published = await graphPost(fetchImpl, `${base}/media_publish`, token, {
      creation_id: container.id,
    });
    if (!published?.id) throw new Error('Meta Graph API error: published id missing; success not claimed');
    return { evidenceRef: String(published.id) };
  };
}

/** Facebook Page publish transport (Page the owner manages). */
export function createMetaFacebookTransport({ env = {}, fetchImpl = globalThis.fetch } = {}) {
  return async function metaFacebookTransport({ action, payload = {} }) {
    if (action !== 'publish_post') throw new Error(`unsupported Meta Facebook action: ${action}`);
    requireEnv(env, [META_ENV.pageId, META_ENV.pageAccessToken]);
    if (!payload.message && !payload.link) throw new Error('message or link is required');
    const url = `https://graph.facebook.com/${graphVersion(env)}/${env[META_ENV.pageId].trim()}/feed`;
    const data = await graphPost(fetchImpl, url, env[META_ENV.pageAccessToken].trim(), {
      ...(payload.message ? { message: payload.message } : {}),
      ...(payload.link ? { link: payload.link } : {}),
    });
    if (!data?.id) throw new Error('Meta Graph API error: post id missing; success not claimed');
    return { evidenceRef: String(data.id) };
  };
}

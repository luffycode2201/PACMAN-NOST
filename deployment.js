// Shared deployment validation. Only public configuration is written to the client.
function clientConfig(env = process.env) {
  const value = (env.GAME_SERVER_URL || '').trim();
  if (!value) {
    if (env.VERCEL === '1') {
      throw new Error('Set GAME_SERVER_URL to the HTTPS origin of your persistent Node game server in Vercel, then redeploy. See DEPLOYMENT.md.');
    }
    return { apiBaseUrl: '' };
  }
  let url;
  try { url = new URL(value); } catch { throw new Error('GAME_SERVER_URL must be an absolute HTTPS origin.'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(env.VERCEL !== '1' && local && url.protocol === 'http:')) {
    throw new Error('GAME_SERVER_URL must use HTTPS in production.');
  }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('GAME_SERVER_URL must contain only the origin: no credentials, path, query, or fragment.');
  }
  return { apiBaseUrl: url.origin };
}

function allowedOrigin(origin, env = process.env) {
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (allowed.includes(origin)) return true;
  if (env.NODE_ENV === 'production') return false;
  try {
    const url = new URL(origin);
    return ['http:', 'https:'].includes(url.protocol) && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch { return false; }
}

module.exports = { clientConfig, allowedOrigin };

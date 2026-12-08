const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { clientConfig, allowedOrigin } = require('./deployment');
const { build } = require('./build');
const { server } = require('./server');

test('Vercel builds require a safe HTTPS backend; local development stays same-origin', () => {
  assert.deepEqual(clientConfig({}), { apiBaseUrl: '' });
  assert.throws(() => clientConfig({ VERCEL: '1' }), /Set GAME_SERVER_URL/);
  for (const value of ['http://game.example.com', 'https://user:pass@game.example.com', 'https://game.example.com/api', 'https://game.example.com/?token=x', 'javascript:alert(1)', 'not a URL']) {
    assert.throws(() => clientConfig({ VERCEL: '1', GAME_SERVER_URL: value }));
  }
  assert.deepEqual(clientConfig({ VERCEL: '1', GAME_SERVER_URL: ' https://game.example.com/ ' }), { apiBaseUrl: 'https://game.example.com' });
  assert.deepEqual(clientConfig({ GAME_SERVER_URL: 'http://localhost:3001' }), { apiBaseUrl: 'http://localhost:3001' });
});

test('production origin allowlist is exact and does not authorize other preview tenants', () => {
  const env = { NODE_ENV: 'production', ALLOWED_ORIGINS: 'https://play.example.com, https://project.vercel.app' };
  assert.ok(allowedOrigin('https://project.vercel.app', env));
  assert.equal(allowedOrigin('https://another-project.vercel.app', env), false);
  assert.equal(allowedOrigin('https://play.example.com.attacker.test', env), false);
  assert.equal(allowedOrigin('http://localhost:3000', env), false);
  assert.ok(allowedOrigin('http://localhost:3000', {}));
});

test('frontend build includes public assets and configuration, never server files or secrets', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'munch-build-'));
  try {
    build(root, { VERCEL: '1', GAME_SERVER_URL: 'https://game.example.com', PRIVATE_TOKEN: 'do-not-publish' });
    assert.deepEqual(fs.readdirSync(root).sort(), ['app.js', 'config.js', 'connection.js', 'engine.js', 'experience.js', 'favicon.svg', 'index.html', 'input.js', 'mobile.css', 'mobile.js', 'netcode.js', 'refresh.css', 'rival.js', 'shared.js', 'solo.js', 'style.css']);
    const config = fs.readFileSync(path.join(root, 'config.js'), 'utf8');
    assert.match(config, /https:\/\/game.example.com/);
    assert.ok(!config.includes('do-not-publish'));
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    assert.ok(html.indexOf('/config.js') < html.indexOf('/app.js'));
    for (const match of html.matchAll(/(?:src|href)="(\/(?!\/)[^"?#]+)"/g)) {
      assert.ok(fs.existsSync(path.join(root, match[1].slice(1))), match[1]);
    }
    const client = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
    assert.match(client, /fetch\(apiUrl\(/);
    const experience = fs.readFileSync(path.join(root, 'experience.js'), 'utf8');
    assert.match(experience, /new LiveRoomConnection\(apiBase,/);
    assert.match(client, /sendBeacon\(apiUrl\(/);
  } finally {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith('munch-build-'));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('deployed API supports health probes, CORS preflight, cross-origin join and SSE', async () => {
  const oldMode = process.env.NODE_ENV, oldOrigins = process.env.ALLOWED_ORIGINS;
  process.env.NODE_ENV = 'production';
  process.env.ALLOWED_ORIGINS = 'https://frontend.example.com';
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`, origin = 'https://frontend.example.com';
  let reader;
  try {
    const health = await fetch(base + '/api/health');
    assert.equal(health.status, 200);
    assert.equal((await health.json()).ok, true);
    const sameOrigin = await fetch(base + '/api/health', { headers: { Origin: base } });
    assert.equal(sameOrigin.status, 200);
    const denied = await fetch(base + '/api/health', { headers: { Origin: 'https://other.vercel.app' } });
    assert.equal(denied.status, 403);
    assert.equal(denied.headers.get('access-control-allow-origin'), null);
    const preflight = await fetch(base + '/api/join', { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' } });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
    assert.match(preflight.headers.get('access-control-allow-methods'), /POST/);
    const join = await fetch(base + '/api/join', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'rival', room: 'DEPLOYTEST', name: 'Cross-origin' }) });
    assert.equal(join.headers.get('access-control-allow-origin'), origin);
    const session = await join.json();
    const stream = await fetch(`${base}/api/events?room=${session.room}&id=${session.id}`, { headers: { Origin: origin } });
    assert.equal(stream.headers.get('access-control-allow-origin'), origin);
    assert.equal(stream.headers.get('content-type'), 'text/event-stream');
    reader = stream.body.getReader();
    assert.match(new TextDecoder().decode((await reader.read()).value), /Cross-origin/);
    const config = await fetch(base + '/config.js');
    assert.equal(config.status, 200);
    assert.equal(config.headers.get('cache-control'), 'no-store');
  } finally {
    await reader?.cancel();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    if (oldMode === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldMode;
    if (oldOrigins === undefined) delete process.env.ALLOWED_ORIGINS; else process.env.ALLOWED_ORIGINS = oldOrigins;
  }
});

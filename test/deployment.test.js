const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { allowedOrigins } = require('../src/middlewares/apiCors');
const { verifyCloudinary } = require('../src/config/cloudinary');
const { safeUrl, smoke } = require('../scripts/smoke');

test('frontend separado: preflight permite solo origen y cabeceras configurados', async t => {
  const previous = process.env.ALLOWED_ORIGINS;
  process.env.ALLOWED_ORIGINS = 'https://racetrack-web.onrender.com';
  const server = require('../src/app').listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    if (previous === undefined) delete process.env.ALLOWED_ORIGINS; else process.env.ALLOWED_ORIGINS = previous;
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  });
  const url = `http://127.0.0.1:${server.address().port}/api/v1/users/login`;
  const preflight = (origin, headers = 'content-type,authorization') => fetch(url, { method: 'OPTIONS', headers: {
    Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': headers,
  } });
  const accepted = await preflight('https://racetrack-web.onrender.com');
  assert.equal(accepted.status, 204);
  assert.equal(accepted.headers.get('access-control-allow-origin'), process.env.ALLOWED_ORIGINS);
  assert.equal(accepted.headers.get('access-control-allow-credentials'), null);
  assert.equal((await preflight('https://other.invalid')).status, 403);
  assert.equal((await preflight(process.env.ALLOWED_ORIGINS, 'x-private-header')).status, 403);
  const sameOrigin = await fetch(url.replace('/login', '/me'));
  assert.equal(sameOrigin.status, 401);
});

test('configuración rechaza orígenes inseguros, comodines y secretos en URLs', () => {
  for (const origin of ['*', 'https://user:secret@example.invalid', 'http://example.invalid', 'https://example.invalid/api']) {
    assert.throws(() => allowedOrigins(origin), /ALLOWED_ORIGINS/);
  }
  assert.deepEqual(allowedOrigins('https://example.invalid/, http://localhost:5173'), ['https://example.invalid', 'http://localhost:5173']);
  assert.throws(() => safeUrl('https://user:secret@example.invalid'), /sin secretos/);
});

test('Cloudinary: autenticación privada y errores del proveedor sin reflejar secretos', async () => {
  const env = { CLOUDINARY_CLOUD_NAME: 'qa-cloud', CLOUDINARY_API_KEY: 'test-key', CLOUDINARY_API_SECRET: 'private-test-secret' };
  const report = await verifyCloudinary({ env, request: async (url, options) => {
    assert.equal(url, 'https://api.cloudinary.com/v1_1/qa-cloud/ping');
    assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('test-key:private-test-secret').toString('base64'));
    return { ok: true, json: async () => ({ status: 'ok' }) };
  } });
  assert.equal(report.status, 'passed');
  assert.doesNotMatch(JSON.stringify(report), /test-key|private-test-secret/);
  await assert.rejects(verifyCloudinary({ env, request: async () => ({ ok: false, status: 401, text: async () => env.CLOUDINARY_API_SECRET }) }), { message: 'Cloudinary rechazó la comprobación (HTTP 401).' });
  await assert.rejects(verifyCloudinary({ env: {} }), /Completa CLOUDINARY/);
});

test('smoke detecta assets inexistentes aunque un rewrite SPA devuelva HTML 200', async () => {
  const fake = broken => async url => {
    if (url.includes('/assets/')) return new Response(broken ? '<html>fallback</html>' : 'console.log(1)', { headers: { 'Content-Type': broken ? 'text/html' : 'text/javascript' } });
    if (url.includes('/app')) return new Response('<html><script src="/app/assets/main.js"></script></html>', { headers: { 'Content-Type': 'text/html' } });
    return new Response('{"status":"ok"}', { status: url.endsWith('/users/me') ? 401 : 200, headers: { 'Content-Type': 'application/json' } });
  };
  const config = { apiUrl: 'https://example.invalid', frontendUrl: 'https://example.invalid/app' };
  assert.equal((await smoke({ ...config, request: fake(false) })).status, 'passed');
  await assert.rejects(smoke({ ...config, request: fake(true) }), /Asset de frontend no disponible/);
});

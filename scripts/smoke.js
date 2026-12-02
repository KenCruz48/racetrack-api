const fs = require('node:fs');
const path = require('node:path');

function safeUrl(value) {
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) {
    throw new Error('Usa una URL pública HTTPS o una URL local HTTP sin secretos.');
  }
  return url;
}

async function smoke({ apiUrl, frontendUrl, request = fetch }) {
  const api = safeUrl(apiUrl).origin;
  const frontend = safeUrl(frontendUrl).href.replace(/\/$/, '');
  const checks = [];
  for (const [url, expected, type] of [
    [api + '/health', 200, 'json'], [api + '/ready', 200, 'json'],
    [api + '/api/v1/events', 200, 'json'], [api + '/api/v1/categories', 200, 'json'],
    [api + '/api/v1/users/me', 401, 'json'],
    [frontend + '/', 200, 'html'], [frontend + '/ingresar', 200, 'html'],
  ]) {
    const response = await request(url, { headers: { Accept: type === 'html' ? 'text/html' : 'application/json' }, signal: AbortSignal.timeout(120000) });
    const contentType = response.headers.get('content-type') || '';
    if (response.status !== expected || !contentType.includes(type === 'html' ? 'text/html' : 'application/json')) throw new Error('Smoke fallido: ' + url);
    if (url.endsWith('/ready') && (await response.json()).status !== 'ok') throw new Error('Base de datos no disponible.');
    checks.push({ url, status: response.status, expected, passed: true });
    if (url === frontend + '/') {
      const html = await response.text();
      const tags = [...html.matchAll(/<(script|link)\b[^>]*\b(?:src|href)=["']([^"']+)["'][^>]*>/gi)]
        .filter(match => match[1].toLowerCase() === 'script' || /stylesheet/i.test(match[0]));
      if (!tags.length || tags.length > 10) throw new Error('No se pudo comprobar el build del frontend.');
      for (const match of tags) {
        const asset = new URL(match[2], url);
        if (asset.origin !== new URL(frontend).origin) throw new Error('Asset fuera del origen del frontend.');
        const result = await request(asset.href, { signal: AbortSignal.timeout(30000) });
        const mime = result.headers.get('content-type') || '';
        if (result.status !== 200 || !(match[1].toLowerCase() === 'script' ? /javascript/.test(mime) : /text\/css/.test(mime))) throw new Error('Asset de frontend no disponible: ' + asset.pathname);
        checks.push({ url: asset.href, status: 200, passed: true });
      }
    }
  }
  if (new URL(frontend).origin !== api) {
    const origin = new URL(frontend).origin;
    const response = await request(api + '/api/v1/users/login', { method: 'OPTIONS', headers: {
      Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,authorization',
    }, signal: AbortSignal.timeout(30000) });
    if (response.status !== 204 || response.headers.get('access-control-allow-origin') !== origin) throw new Error('Preflight CORS fallido.');
    checks.push({ check: 'CORS del frontend separado', status: 204, passed: true });
  }
  return { status: 'passed', checkedAt: new Date().toISOString(), scope: 'Smoke HTTP de lectura; no sustituye UAT ni login autenticado/E2E', api, frontend, checks };
}

if (require.main === module) smoke({ apiUrl: process.env.SMOKE_API_URL, frontendUrl: process.env.SMOKE_FRONTEND_URL }).then(report => {
  const output = path.resolve('evidence/generated/sprint4'); fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'smoke.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2));
}).catch(error => { console.error(error.message); process.exitCode = 1; });

module.exports = { smoke, safeUrl };

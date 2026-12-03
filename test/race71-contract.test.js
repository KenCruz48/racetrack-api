// RACE-71: el frontend y la API deben coincidir. Se leen las llamadas Axios del
// código React y se comparan con las rutas registradas en Express, y se comprueba
// que los errores lleguen al navegador con CORS y con { status, message }.
const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ORIGIN = 'https://frontend.race71.invalid';
const previousOrigins = process.env.ALLOWED_ORIGINS;
process.env.ALLOWED_ORIGINS = ORIGIN;
process.env.JWT_SECRET ||= 'secreto-solo-para-la-prueba-race71-0123456789';
const app = require('../src/app');

const source = path.join(__dirname, '..', 'frontend', 'src');
const MOUNTS = { '/events': 'eventRoutes', '/users': 'userRoutes', '/registrations': 'registrationRoutes', '/categories': 'categoryRoutes', '/results': 'resultRoutes' };

function frontendCalls() {
  const calls = new Map();
  const files = fs.readdirSync(source, { recursive: true }).map(String)
    .filter((file) => /\.jsx?$/.test(file) && !/\.test\.jsx?$/.test(file));
  for (const file of files) {
    const code = fs.readFileSync(path.join(source, file), 'utf8');
    // Una llamada puede elegir entre dos rutas con un ternario: se leen todos los literales del primer argumento.
    for (const [, method, args] of code.matchAll(/\bapi\s*\.(get|post|patch|put|delete)\(([\s\S]*?)(?=\)\s*(?:\.|\n|;|:|,)|,\s*(?:\{|body|form|credentials|fields|changes))/g)) {
      for (const [, quoted, template] of args.matchAll(/'(\/[^']*)'|`(\/[^`]*)`/g)) {
        const route = (quoted ?? template).replace(/\$\{[^}]*\}/g, ':id').replace(/\?.*$/, '');
        const key = `${method.toUpperCase()} ${route}`;
        calls.set(key, [...(calls.get(key) || []), file.replaceAll('\\', '/')]);
      }
    }
  }
  return calls;
}

function expressRoutes() {
  return Object.entries(MOUNTS).flatMap(([mount, file]) =>
    require(`../src/routes/${file}`).stack.filter((layer) => layer.route).flatMap(({ route }) =>
      Object.keys(route.methods).map((method) =>
        `${method.toUpperCase()} ${(mount + route.path).replace(/\/$/, '').replace(/:\w+/g, ':id')}`)));
}

let server;
let base;
before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => { server.once('listening', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});
after(() => {
  server.close();
  if (previousOrigins === undefined) delete process.env.ALLOWED_ORIGINS;
  else process.env.ALLOWED_ORIGINS = previousOrigins;
});

test('cada llamada Axios del frontend tiene una ruta en Express', () => {
  const calls = frontendCalls();
  const routes = new Set(expressRoutes());
  // Control del lector: si deja de reconocer llamadas, la prueba debe avisar.
  for (const known of ['POST /users/login', 'POST /users/register', 'PATCH /users/me', 'PATCH /users/me/avatar', 'GET /users',
    'PATCH /users/:id', 'GET /events/mine', 'PATCH /events/:id/cancel', 'DELETE /registrations/:id', 'POST /results']) {
    assert(calls.has(known), `El lector no encontró ${known}`);
  }
  assert.deepEqual([...calls].filter(([call]) => !routes.has(call)), []);
});

test('no hay rutas repetidas en Express', () => {
  const routes = expressRoutes();
  assert.deepEqual(routes.filter((route, index) => routes.indexOf(route) !== index), []);
});

test('el preflight acepta cada método y cabecera que usa el frontend', async () => {
  for (const method of new Set([...frontendCalls().keys()].map((call) => call.split(' ')[0]))) {
    const response = await fetch(`${base}/users/me`, {
      method: 'OPTIONS',
      headers: { Origin: ORIGIN, 'Access-Control-Request-Method': method, 'Access-Control-Request-Headers': 'authorization,content-type' },
    });
    assert.equal(response.status, 204, method);
    assert.equal(response.headers.get('access-control-allow-origin'), ORIGIN);
  }
});

test('los errores llegan al frontend separado con CORS y mensaje', async () => {
  const json = { 'Content-Type': 'application/json' };
  const cases = [
    [400, 'POST', '/users/login', '{mal', json],
    [401, 'GET', '/users/me'],
    [401, 'GET', '/events/mine'],
    [401, 'PATCH', '/users/me/avatar'],
    [404, 'GET', '/no-existe'],
    [413, 'POST', '/users/register', JSON.stringify({ name: 'x'.repeat(40000) }), json],
  ];
  for (const [status, method, route, body, headers] of cases) {
    const response = await fetch(base + route, { method, body, headers: { Origin: ORIGIN, ...headers } });
    const data = await response.json();
    assert.equal(response.status, status, `${method} ${route}`);
    assert.equal(response.headers.get('access-control-allow-origin'), ORIGIN, `${method} ${route} sin CORS`);
    assert.equal(data.status, 'error');
    assert(typeof data.message === 'string' && data.message.length > 0);
    assert.equal('stack' in data, false);
  }
});

test('el límite de intentos (429) también llega con CORS y mensaje', async () => {
  let response = { status: 0 };
  for (let attempt = 0; attempt < 25 && response.status !== 429; attempt++) {
    response = await fetch(`${base}/users/login`, { method: 'POST', body: '{}', headers: { Origin: ORIGIN, 'Content-Type': 'application/json' } });
  }
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('access-control-allow-origin'), ORIGIN);
  assert.match((await response.json()).message, /Demasiados intentos/);
});

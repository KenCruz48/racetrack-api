// RACE-64: verificacion funcional del registro y perfil contra la demo LOCAL.
// Uso: npm run demo:local (otra terminal) y luego node scripts/verify-profile-local.js
// No lee archivos de credenciales: crea una cuenta ficticia unica por ejecucion.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const base = process.env.RACE64_URL || 'http://localhost:3000';
const { hostname } = new URL(base);
if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
  throw new Error('Esta verificacion solo se ejecuta contra un servidor local.');
}

async function call(method, route, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${base}/api/v1/users${route}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

async function main() {
  const ready = await (await fetch(`${base}/ready`)).json();
  assert.equal(ready.status, 'ok');
  assert.equal(ready.demonstration, true, 'El servidor no usa una BD racetrack_demo_*');

  const checks = [];
  const suffix = crypto.randomBytes(4).toString('hex');
  const email = `perfil.${suffix}@racetrack.demo.invalid`;
  const password = crypto.randomBytes(12).toString('base64url');

  const created = await call('POST', '/register', { name: 'Perfil Demo', email, password, role: 'organizador' });
  assert.equal(created.status, 201);
  // RACE-66: el rol enviado por el cliente se ignora; toda cuenta nueva es corredor.
  assert.equal(created.body.data.role, 'corredor');
  assert.equal((await call('POST', '/register', { name: 'Perfil Demo', email, password })).status, 409);
  assert.equal((await call('POST', '/register', { name: 'X', email: `x.${email}`, password })).status, 400);
  checks.push('Registro 201 como corredor, duplicado 409, datos invalidos 400, rol enviado ignorado');

  const login = await call('POST', '/login', { email, password });
  assert.equal(login.status, 200);
  const token = login.body.data.token;
  checks.push('Login con JWT real 200');

  assert.equal((await call('GET', '/me')).status, 401);
  assert.equal((await call('PATCH', '/me', { name: 'Sin Token' })).status, 401);
  assert.equal((await call('PATCH', '/me', { name: 'Token Falso' }, 'no-es-jwt')).status, 401);
  checks.push('Sin JWT o JWT invalido: 401 en GET y PATCH /users/me');

  for (const body of [{ role: 'organizador' }, { passwordHash: 'x' }, { email: `otro.${email}` }, { active: false }, { name: 'A' }]) {
    assert.equal((await call('PATCH', '/me', body, token)).status, 400, JSON.stringify(body));
  }
  checks.push('Asignacion masiva (role, passwordHash, email, active) y nombre invalido: 400');

  const updated = await call('PATCH', '/me', { name: 'Perfil Demo Editado' }, token);
  assert.equal(updated.status, 200);
  assert.deepEqual(Object.keys(updated.body.data.user).sort(), ['avatar', 'email', 'id', 'name', 'role']);

  // Persistencia: nueva sesion independiente lee el valor guardado en MongoDB.
  const relogin = await call('POST', '/login', { email, password });
  const me = await call('GET', '/me', undefined, relogin.body.data.token);
  assert.equal(me.status, 200);
  assert.equal(me.body.data.user.name, 'Perfil Demo Editado');
  checks.push('PATCH 200 sin campos sensibles; el cambio persiste en una nueva sesion');

  const report = { ticket: 'RACE-64', status: 'passed', generatedAt: new Date().toISOString(), url: base, checks };
  const output = path.join(__dirname, '..', 'evidence', 'sprint4', 'RACE-64-verificacion-local.json');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(`Verificacion RACE-64 fallida: ${error.message}`);
  process.exitCode = 1;
});

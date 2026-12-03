const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

// RACE-64: validacion funcional con JWT real y MongoDB local aislado.
// No usa Atlas ni variables de produccion: la BD vive en memoria y se destruye.
test('RACE-64 persistencia real del perfil con JWT y MongoDB local aislado', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  const secret = crypto.randomBytes(48).toString('hex');
  process.env.JWT_SECRET = secret;

  const mongo = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(mongo.getUri(), { dbName: 'racetrack_test_race64' });

  const app = require('../src/app');
  const User = require('../src/models/userModel');
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    await mongo.stop();
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  assert.equal(mongoose.connection.db.databaseName, 'racetrack_test_race64');

  const base = `http://127.0.0.1:${server.address().port}/api/v1/users`;

  async function call(method, path, body, token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(base + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }

  async function stored(email) {
    return User.findOne({ email }).select('+passwordHash').lean();
  }

  // 1. Registro publico: ignora rol, estado y hash enviados por el cliente.
  const register = await call('POST', '/register', {
    name: 'Corredor Demo',
    email: 'corredor.race64@racetrack.demo.invalid',
    password: 'clave-demo-race64',
    role: 'organizador',
    active: false,
    passwordHash: 'hash-inyectado',
  });
  assert.equal(register.status, 201);
  assert.equal(register.body.data.passwordHash, undefined);

  let runner = await stored('corredor.race64@racetrack.demo.invalid');
  assert.equal(runner.role, 'corredor'); // RACE-66: el rol enviado por el cliente se ignora.
  assert.equal(runner.active, true);
  assert.notEqual(runner.passwordHash, 'hash-inyectado');
  assert.match(runner.passwordHash, /^\$2[aby]\$12\$/);
  const originalHash = runner.passwordHash;

  // Datos invalidos en el registro.
  assert.equal((await call('POST', '/register', { name: 'A', email: 'x@y.z', password: 'clave-demo-race64' })).status, 400);
  assert.equal((await call('POST', '/register', { name: 'Otro', email: 'no-es-correo', password: 'clave-demo-race64' })).status, 400);
  assert.equal((await call('POST', '/register', { name: 'Otro', email: 'otro@racetrack.demo.invalid', password: 'corta' })).status, 400);
  assert.equal((await call('POST', '/register', { name: 'Duplicado', email: 'CORREDOR.race64@racetrack.demo.invalid', password: 'clave-demo-race64' })).status, 409);

  // 2. Login con JWT real.
  const login = await call('POST', '/login', { email: 'corredor.race64@racetrack.demo.invalid', password: 'clave-demo-race64' });
  assert.equal(login.status, 200);
  const token = login.body.data.token;
  assert.equal(typeof token, 'string');

  // 3. Consulta del perfil autenticado.
  const me = await call('GET', '/me', undefined, token);
  assert.equal(me.status, 200);
  assert.deepEqual(Object.keys(me.body.data.user).sort(), ['avatar', 'email', 'id', 'name', 'role']);

  // 4. Actualizacion autorizada y persistencia real.
  const update = await call('PATCH', '/me', { name: '  Corredor Editado  ' }, token);
  assert.equal(update.status, 200);
  assert.deepEqual(update.body.data.user, {
    id: String(runner._id), name: 'Corredor Editado', email: 'corredor.race64@racetrack.demo.invalid', role: 'corredor', avatar: null,
  });
  runner = await stored('corredor.race64@racetrack.demo.invalid');
  assert.equal(runner.name, 'Corredor Editado');

  // 5. Asignacion masiva rechazada sin escritura.
  for (const body of [
    { name: 'Intruso', role: 'organizador' },
    { passwordHash: 'hash-no-autorizado' },
    { email: 'cambio@racetrack.demo.invalid' },
    { active: false },
    { _id: new mongoose.Types.ObjectId().toString() },
    JSON.parse('{"name":"Intruso","__proto__":{"admin":true}}'),
    { name: { $ne: null } },
    { avatar: { url: 'https://res.cloudinary.com/x/image/upload/y.webp', publicId: 'ajeno' } },
    {},
  ]) {
    const response = await call('PATCH', '/me', body, token);
    assert.equal(response.status, 400, JSON.stringify(body));
  }
  // Cuerpo que no es objeto JSON.
  const arrayBody = await fetch(`${base}/me`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: '["name"]',
  });
  assert.equal(arrayBody.status, 400);

  runner = await stored('corredor.race64@racetrack.demo.invalid');
  assert.equal(runner.name, 'Corredor Editado');
  assert.equal(runner.email, 'corredor.race64@racetrack.demo.invalid');
  assert.equal(runner.active, true);
  assert.equal(runner.passwordHash, originalHash);
  assert.equal(runner.role, 'corredor'); // RACE-66: el rol enviado por el cliente se ignora.
  assert.equal(runner.admin, undefined);

  // 6. Un usuario no puede modificar perfiles ajenos.
  await call('POST', '/register', { name: 'Segundo Corredor', email: 'segundo.race64@racetrack.demo.invalid', password: 'clave-demo-race64' });
  const other = (await call('POST', '/login', { email: 'segundo.race64@racetrack.demo.invalid', password: 'clave-demo-race64' })).body.data.token;
  assert.equal((await call('PATCH', '/me', { id: String(runner._id), name: 'Secuestro' }, other)).status, 400);
  assert.equal((await call('PATCH', '/me', { name: 'Segundo Editado' }, other)).status, 200);
  assert.equal((await stored('corredor.race64@racetrack.demo.invalid')).name, 'Corredor Editado');
  assert.equal((await stored('segundo.race64@racetrack.demo.invalid')).name, 'Segundo Editado');

  // 7. Acceso no autorizado y sesion expirada.
  const claims = { subject: String(runner._id), issuer: 'racetrack-api', audience: 'racetrack-client', algorithm: 'HS256' };
  const expired = jwt.sign({ exp: Math.floor(Date.now() / 1000) - 60 }, secret, claims);
  const forged = jwt.sign({}, crypto.randomBytes(48).toString('hex'), claims);
  const tampered = `${token.slice(0, -2)}${token.endsWith('AA') ? 'BB' : 'AA'}`;
  for (const credential of [undefined, expired, forged, tampered, 'no-es-jwt']) {
    assert.equal((await call('GET', '/me', undefined, credential)).status, 401);
    assert.equal((await call('PATCH', '/me', { name: 'Sin Permiso' }, credential)).status, 401);
  }
  assert.equal((await stored('corredor.race64@racetrack.demo.invalid')).name, 'Corredor Editado');

  // 8. Cuenta desactivada: el JWT emitido deja de ser valido.
  await User.updateOne({ _id: runner._id }, { $set: { active: false } });
  assert.equal((await call('PATCH', '/me', { name: 'Cuenta Inactiva' }, token)).status, 401);
  await User.updateOne({ _id: runner._id }, { $set: { active: true } });

  // 9. Persistencia tras reconectar a la base de datos.
  await mongoose.disconnect();
  await mongoose.connect(mongo.getUri(), { dbName: 'racetrack_test_race64' });
  const reloaded = await call('GET', '/me', undefined, token);
  assert.equal(reloaded.status, 200);
  assert.equal(reloaded.body.data.user.name, 'Corredor Editado');
});

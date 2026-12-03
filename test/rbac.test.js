const { test } = require('node:test');
const assert = require('node:assert/strict');
const User = require('../src/models/userModel');
const cloudinaryService = require('../src/services/cloudinaryService');
const authorizeRoles = require('../src/middlewares/authorizeRoles');
const { effectiveRole } = require('../src/utils/roles');
const { publicUser } = require('../src/utils/publicUser');
const { images, fakeCloudinary, startStack, file } = require('./helpers/avatar');

// RACE-66: RBAC con JWT real y MongoDB en memoria (replica set para transacciones).
// El rol se consulta en MongoDB en cada peticion; el JWT no transporta privilegios.

test('RACE-66 authorizeRoles: 401 sin usuario, 403 con rol insuficiente o desconocido', () => {
  assert.throws(() => authorizeRoles(), /roles validos/);
  assert.throws(() => authorizeRoles('admin'), /roles validos/);

  const guard = authorizeRoles('organizador');
  const run = (user) => {
    let result;
    guard({ user }, {}, (error) => { result = error?.status ?? 'next'; });
    return result;
  };
  assert.equal(run(undefined), 401);
  assert.equal(run({ id: '1', role: 'corredor' }), 403);
  assert.equal(run({ id: '1' }), 403); // historico sin rol
  assert.equal(run({ id: '1', role: 'admin' }), 403); // desconocido
  assert.equal(run({ id: '1', role: 'ORGANIZADOR' }), 403);
  assert.equal(run({ id: '1', role: 'organizador' }), 'next');

  assert.equal(effectiveRole({}), 'corredor');
  assert.equal(effectiveRole({ role: 'admin' }), 'corredor');
  assert.equal(publicUser({ _id: 'x', name: 'N', email: 'e', role: 'superuser' }).role, 'corredor');
});

test('RACE-66 registro, escalamiento, permisos vigentes, propiedad y contrato de usuario', async (t) => {
  const stack = await startStack(t, 'racetrack_test_race66', { replSet: true });
  const provider = fakeCloudinary(t, cloudinaryService);
  const fixtures = await images();
  const { api } = stack;
  const role = async (id) => (await User.findById(id).lean()).role;
  const forbidden = ['passwordHash', 'password', 'publicId', 'api_secret', 'signature', '__v'];
  const assertClean = (text) => forbidden.forEach((word) => assert.equal(text.includes(word), false, word));

  // 1-2. Registro publico: siempre corredor, aunque el cliente pida otro rol.
  const signup = await stack.json('POST', '/register', {
    name: 'Corredor Escalador', email: 'escalador@racetrack.demo.invalid', password: 'clave-prueba-race66', role: 'organizador',
  });
  assert.equal(signup.status, 201);
  assert.equal(signup.body.data.role, 'corredor');
  const runner = await stack.account('Corredora Demo', 'corredora.race66@racetrack.demo.invalid');
  assert.equal(await role(signup.body.data.id), 'corredor');
  assert.equal(await role(runner.id), 'corredor');

  // Organizadores ficticios: el rol se asigna solo en esta BD aislada (RACE-68 hara la gestion).
  const owner = await stack.account('Organizadora Demo', 'organizadora.race66@racetrack.demo.invalid');
  const rival = await stack.account('Organizador Rival', 'rival.race66@racetrack.demo.invalid');
  await User.updateMany({ _id: { $in: [owner.id, rival.id] } }, { $set: { role: 'organizador' } });

  // 3. Escalamiento: ni el perfil ni el avatar aceptan el rol.
  assert.equal((await stack.json('PATCH', '/me', { role: 'organizador' }, runner.token)).status, 400);
  assert.equal((await stack.json('PATCH', '/me', { name: 'Corredora', role: 'organizador' }, runner.token)).status, 400);
  const avatarEscalation = await stack.upload(runner.token, (form) => { form.append('role', 'organizador'); file(form, fixtures.png); });
  assert.equal(avatarEscalation.status, 400);
  assert.equal(await role(runner.id), 'corredor');

  // 4. Rol invalido: el modelo lo rechaza.
  await assert.rejects(
    User.create({ name: 'Invalido', email: 'invalido@racetrack.demo.invalid', passwordHash: 'x', role: 'admin' }),
    { name: 'ValidationError' }
  );

  // 5. Usuario historico sin rol y documento con rol desconocido: minimo privilegio.
  const legacy = await stack.account('Historico Demo', 'historico.race66@racetrack.demo.invalid');
  await User.collection.updateOne({ _id: User.castObject({ _id: legacy.id })._id }, { $unset: { role: '' } });
  const unknown = await stack.account('Desconocido Demo', 'desconocido.race66@racetrack.demo.invalid');
  await User.collection.updateOne({ _id: User.castObject({ _id: unknown.id })._id }, { $set: { role: 'admin' } });
  for (const account of [legacy, unknown]) {
    const me = await stack.json('GET', '/me', undefined, account.token);
    assert.equal(me.status, 200);
    assert.equal(me.body.data.user.role, 'corredor');
    assert.equal((await api('POST', '/events', { name: 'X', date: '2030-01-01', location: 'L', distance: 5, capacity: 5 }, account.token)).status, 403);
    assert.equal((await api('GET', '/events/mine', undefined, account.token)).status, 403);
  }

  // 6. Organizador autorizado: operaciones permitidas.
  const futureDate = new Date(Date.now() + 30 * 86400000).toISOString();
  const created = await api('POST', '/events', { name: 'Carrera RBAC 10K', date: futureDate, location: 'Pista RBAC', distance: 10, capacity: 20 }, owner.token);
  assert.equal(created.status, 201, created.text);
  const eventId = created.body.data._id || created.body.data.id;
  const category = await api('POST', '/categories', { name: 'Abierta RBAC', description: 'Categoria de prueba' }, owner.token);
  assert.equal(category.status, 201, category.text);
  const categoryId = category.body.data._id || category.body.data.id;
  assert.equal((await api('PATCH', `/categories/${categoryId}`, { description: 'Actualizada' }, owner.token)).status, 200);
  const mine = await api('GET', '/events/mine', undefined, owner.token);
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.body.data.events.map((event) => event.name), ['Carrera RBAC 10K']);
  assertClean(mine.text);
  assert.equal(mine.text.includes('owner'), false);
  assert.equal((await api('GET', '/events/mine', undefined, rival.token)).body.data.events.length, 0);

  // El corredor se inscribe; el organizador no realiza inscripciones.
  const registration = await api('POST', '/registrations', { eventId, categoryId }, runner.token);
  assert.equal(registration.status, 201, registration.text);
  const registrationId = registration.body.data.id || registration.body.data._id;
  assert.equal((await api('POST', '/registrations', { eventId, categoryId }, owner.token)).status, 403);

  // 7. Corredor: rutas administrativas directas -> 403 (no solo oculto en React).
  const runnerAttempts = [
    ['POST', '/events', { name: 'Intruso', date: futureDate, location: 'X', distance: 5, capacity: 5 }],
    ['PATCH', `/events/${eventId}`, { name: 'Intruso' }],
    ['PATCH', `/events/${eventId}/cancel`, {}],
    ['GET', `/events/${eventId}/participants`, undefined],
    ['GET', '/events/mine', undefined],
    ['POST', '/categories', { name: 'Intrusa' }],
    ['PATCH', `/categories/${categoryId}`, { description: 'Intrusa' }],
    ['PATCH', `/categories/${categoryId}/deactivate`, {}],
    ['POST', '/results', { eventId, registrationId, timeMs: 1000 }],
  ];
  for (const [method, path, body] of runnerAttempts) {
    const response = await api(method, path, body, runner.token);
    assert.equal(response.status, 403, `${method} ${path}`);
    assert.equal(response.body.message, 'No tienes permisos para realizar esta operación');
  }

  // 8. Sin JWT, JWT expirado y usuario inactivo -> 401.
  for (const [method, path, body] of runnerAttempts.slice(0, 3)) {
    assert.equal((await api(method, path, body)).status, 401, `${method} ${path} sin JWT`);
    assert.equal((await api(method, path, body, stack.expiredToken(owner.id))).status, 401, `${method} ${path} expirado`);
  }
  const inactive = await stack.account('Organizador Inactivo', 'inactivo.race66@racetrack.demo.invalid');
  await User.updateOne({ _id: inactive.id }, { $set: { role: 'organizador', active: false } });
  assert.equal((await api('POST', '/events', runnerAttempts[0][2], inactive.token)).status, 401);

  // 9. Propiedad: un organizador no gestiona eventos ajenos.
  assert.equal((await api('PATCH', `/events/${eventId}`, { name: 'Ajeno' }, rival.token)).status, 403);
  assert.equal((await api('PATCH', `/events/${eventId}/cancel`, {}, rival.token)).status, 403);
  assert.equal((await api('GET', `/events/${eventId}/participants`, undefined, rival.token)).status, 403);
  assert.equal((await api('POST', '/results', { eventId, registrationId, timeMs: 1000 }, rival.token)).status, 403);
  assert.equal((await api('GET', `/events/${eventId}/participants`, undefined, owner.token)).status, 200);
  assert.equal((await api('POST', '/results', { eventId, registrationId, timeMs: 1500000 }, owner.token)).status, 201);

  // 10. Permisos vigentes: el mismo JWT refleja promociones y revocaciones.
  await User.updateOne({ _id: runner.id }, { $set: { role: 'organizador' } });
  assert.equal((await api('GET', '/events/mine', undefined, runner.token)).status, 200);
  await User.updateOne({ _id: runner.id }, { $set: { role: 'corredor' } });
  assert.equal((await api('GET', '/events/mine', undefined, runner.token)).status, 403);
  await User.updateOne({ _id: owner.id }, { $set: { role: 'corredor' } });
  assert.equal((await api('PATCH', `/events/${eventId}`, { name: 'Revocado' }, owner.token)).status, 403);
  await User.updateOne({ _id: owner.id }, { $set: { role: 'organizador' } });

  // 11. El rol se conserva al editar nombre y avatar, en /me y en un nuevo login.
  const renamed = await stack.json('PATCH', '/me', { name: 'Organizadora Renombrada' }, owner.token);
  assert.equal(renamed.body.data.user.role, 'organizador');
  const avatar = await stack.upload(owner.token, (form) => file(form, fixtures.png));
  assert.equal(avatar.status, 200);
  assert.equal(avatar.body.data.user.role, 'organizador');
  assert.equal(await role(owner.id), 'organizador');
  const me = await stack.json('GET', '/me', undefined, owner.token);
  assert.equal(me.body.data.user.role, 'organizador');
  const relogin = await stack.json('POST', '/login', { email: owner.email, password: owner.password });
  assert.equal(relogin.body.data.user.role, 'organizador');
  assert.deepEqual(Object.keys(relogin.body.data.user).sort(), ['avatar', 'email', 'id', 'name', 'role']);
  // El JWT no transporta el rol: la autorizacion siempre consulta MongoDB.
  const payload = JSON.parse(Buffer.from(relogin.body.data.token.split('.')[1], 'base64url').toString());
  assert.equal(payload.role, undefined);

  // 12. Sin informacion sensible en las respuestas.
  for (const response of [signup, renamed, me, relogin]) assertClean(JSON.stringify(response.body.data.user ?? response.body.data));
  assertClean(avatar.text);
  assert.equal(provider.upload.mock.callCount(), 1);
});

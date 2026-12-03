const { test } = require('node:test');
const assert = require('node:assert/strict');
const User = require('../src/models/userModel');
const { startStack } = require('./helpers/avatar');

// RACE-68: administración de usuarios y roles contra la API real (JWT real,
// MongoDB en memoria con replica set para las transacciones). Todas las
// cuentas son ficticias y existen solo en esta base aislada.

const SENSITIVE = ['passwordHash', 'password', 'publicId', 'token', '__v', 'createdAt', 'updatedAt', 'clave-prueba'];
const FAKE_AVATAR = { url: 'https://res.cloudinary.com/racetrack-prueba/image/upload/v1/avatar.webp', publicId: 'racetrack/avatars/secreto-interno' };

test('RACE-68 administración de usuarios: listado, edición, roles, escalamiento y concurrencia', async (t) => {
  const stack = await startStack(t, 'racetrack_test_race68', { replSet: true });
  const { api } = stack;
  const clean = (response, label) => {
    for (const word of SENSITIVE) assert.equal(response.text.includes(word), false, `${label} expone ${word}`);
  };
  const role = async (id) => (await User.findById(id).lean()).role;
  const setRole = (ids, value) => User.updateMany({ _id: { $in: ids } }, { $set: { role: value } });

  const ana = await stack.account('Ana Organizadora', 'ana.race68@racetrack.demo.invalid');
  const beto = await stack.account('Beto Organizador', 'beto.race68@racetrack.demo.invalid');
  const carla = await stack.account('Carla Corredora', 'carla.race68@racetrack.demo.invalid');
  const dario = await stack.account('Darío Corredor', 'dario.race68@racetrack.demo.invalid');
  const elena = await stack.account('Elena Inactiva', 'elena.race68@racetrack.demo.invalid');
  // Roles iniciales asignados solo en esta BD aislada.
  await setRole([ana.id, beto.id], 'organizador');
  await User.updateOne({ _id: carla.id }, { $set: { avatar: FAKE_AVATAR } });
  // Usuario histórico sin rol: debe tratarse como corredor.
  const legacy = await User.collection.insertOne({
    name: 'Histórico Sin Rol', email: 'historico.race68@racetrack.demo.invalid', passwordHash: 'x'.repeat(60), active: true,
  });
  const legacyId = String(legacy.insertedId);

  await t.test('28. el registro público ignora role y crea corredores', async () => {
    const registered = await stack.json('POST', '/register', {
      name: 'Intruso Registro', email: 'intruso.race68@racetrack.demo.invalid', password: 'clave-prueba-race68', role: 'organizador',
    });
    assert.equal(registered.status, 201);
    assert.equal(registered.body.data.role, 'corredor');
    assert.equal(await role(registered.body.data.id), 'corredor');
  });

  await t.test('1, 6, 7, 37. el organizador lista usuarios sin datos sensibles', async () => {
    const list = await api('GET', '/users', undefined, ana.token);
    assert.equal(list.status, 200, list.text);
    assert.deepEqual(Object.keys(list.body.data).sort(), ['limit', 'page', 'total', 'users']);
    assert.equal(list.body.data.total, 7);
    const carlaRow = list.body.data.users.find((user) => user.id === carla.id);
    assert.deepEqual(Object.keys(carlaRow).sort(), ['active', 'avatar', 'email', 'id', 'name', 'role']);
    assert.deepEqual(carlaRow.avatar, { url: FAKE_AVATAR.url });
    assert.equal(list.body.data.users.find((user) => user.id === legacyId).role, 'corredor');
    clean(list, 'GET /users');
    // Orden estable por nombre e _id.
    const names = list.body.data.users.map((user) => user.name);
    assert.deepEqual(names, [...names].sort((a, b) => (a < b ? -1 : 1)));
  });

  await t.test('2, 3, 4. corredor 403; sin token, JWT inválido, manipulado o expirado 401', async () => {
    assert.equal((await api('GET', '/users', undefined, carla.token)).status, 403);
    assert.equal((await api('GET', '/users')).status, 401);
    assert.equal((await api('GET', '/users', undefined, 'no-es-un-jwt')).status, 401);
    assert.equal((await api('GET', '/users', undefined, stack.expiredToken(ana.id))).status, 401);
    // Cambiar el payload (rol incluido) invalida la firma.
    const [header, , signature] = carla.token.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: carla.id, role: 'organizador', iss: 'racetrack-api', aud: 'racetrack-client', exp: 4102444800 })).toString('base64url');
    assert.equal((await api('GET', '/users', undefined, `${header}.${forged}.${signature}`)).status, 401);
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${forged}.`;
    assert.equal((await api('GET', '/users', undefined, none)).status, 401);
  });

  await t.test('8, 9. paginación válida, inválida y excesiva', async () => {
    const first = await api('GET', '/users?limit=2&page=1', undefined, ana.token);
    const second = await api('GET', '/users?limit=2&page=2', undefined, ana.token);
    assert.equal(first.body.data.users.length, 2);
    assert.equal(first.body.data.total, 7);
    assert.equal(second.body.data.page, 2);
    const ids = [...first.body.data.users, ...second.body.data.users].map((user) => user.id);
    assert.equal(new Set(ids).size, 4);
    for (const query of ['limit=0', 'limit=101', 'limit=-1', 'limit=abc', 'page=0', 'page=1.5', 'page=10001', 'limit=1&limit=2']) {
      assert.equal((await api('GET', `/users?${query}`, undefined, ana.token)).status, 400, query);
    }
    const empty = await api('GET', '/users?page=50', undefined, ana.token);
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.body.data.users, []);
  });

  await t.test('10, 11, 12. búsqueda, filtro por rol e intentos de inyección', async () => {
    const byName = await api('GET', `/users?search=${encodeURIComponent('carla')}`, undefined, ana.token);
    assert.deepEqual(byName.body.data.users.map((user) => user.id), [carla.id]);
    const byEmail = await api('GET', '/users?search=BETO.RACE68', undefined, ana.token);
    assert.deepEqual(byEmail.body.data.users.map((user) => user.id), [beto.id]);
    const organizers = await api('GET', '/users?role=organizador', undefined, ana.token);
    assert.deepEqual(organizers.body.data.users.map((user) => user.id).sort(), [ana.id, beto.id].sort());
    const runners = await api('GET', '/users?role=corredor', undefined, ana.token);
    assert.equal(runners.body.data.total, 5);
    assert.ok(runners.body.data.users.some((user) => user.id === legacyId), 'usuario sin rol listado como corredor');
    const combined = await api('GET', '/users?role=corredor&search=race68', undefined, ana.token);
    assert.equal(combined.body.data.total, 5);
    const none = await api('GET', '/users?search=no-existe-nadie', undefined, ana.token);
    assert.deepEqual([none.status, none.body.data.total], [200, 0]);

    // Metacaracteres como texto literal (sin ReDoS ni comodines).
    for (const literal of ['.*', '(a+)+$', '^', '[', '\\']) {
      const response = await api('GET', `/users?search=${encodeURIComponent(literal)}`, undefined, ana.token);
      assert.deepEqual([response.status, response.body.data.total], [200, 0], literal);
    }
    for (const query of [
      'role[$ne]=corredor', 'role=admin', 'role=', 'search[$regex]=.*', 'search=a&search=b',
      `search=${'a'.repeat(101)}`, 'sort=passwordHash', 'email=ana.race68@racetrack.demo.invalid', 'active=false',
    ]) {
      assert.equal((await api('GET', `/users?${query}`, undefined, ana.token)).status, 400, query);
    }
  });

  await t.test('13, 36. el organizador modifica el nombre y persiste', async () => {
    const updated = await api('PATCH', `/users/${dario.id}`, { name: '  Darío Renombrado  ' }, ana.token);
    assert.equal(updated.status, 200, updated.text);
    assert.equal(updated.body.data.user.name, 'Darío Renombrado');
    assert.equal(updated.body.data.user.role, 'corredor');
    clean(updated, 'PATCH /users/:id');
    const stored = await User.findById(dario.id).select('+passwordHash').lean();
    assert.equal(stored.name, 'Darío Renombrado');
    assert.equal(stored.email, dario.email);
    assert.ok(stored.passwordHash.startsWith('$2'), 'la contraseña no cambia');
  });

  await t.test('15-25. validaciones, lista blanca y asignación masiva', async () => {
    const before = await User.findById(dario.id).select('+passwordHash').lean();
    assert.equal((await api('PATCH', '/users/507f1f77bcf86cd799439099', { name: 'Nadie Existe' }, ana.token)).status, 404);
    for (const id of ['no-es-id', '123', '507f1f77bcf86cd79943909Z']) {
      assert.equal((await api('PATCH', `/users/${id}`, { name: 'Valido' }, ana.token)).status, 400, id);
    }
    const invalid = [
      {}, { name: '' }, { name: '   ' }, { name: 'A' }, { name: 'x'.repeat(101) }, { name: 42 }, { name: null },
      { role: 'admin' }, { role: 'superadmin' }, { role: 'Organizador' }, { role: null }, { role: ['organizador'] }, { role: { $ne: 'corredor' } },
      { passwordHash: 'hackeado' }, { password: 'nueva-clave-123' }, { active: false }, { email: 'otro@racetrack.demo.invalid' },
      { avatar: { url: 'https://evil.invalid/x.png', publicId: 'x' } }, { name: 'Valido', role: 'corredor', active: false },
      { $set: { role: 'organizador' } }, { _id: '507f1f77bcf86cd799439099' }, { id: '1', name: 'Valido' }, { createdAt: '2020-01-01' },
    ];
    for (const body of invalid) {
      const response = await api('PATCH', `/users/${dario.id}`, body, ana.token);
      assert.equal(response.status, 400, JSON.stringify(body));
    }
    const arrayBody = await api('PATCH', `/users/${dario.id}`, ['name'], ana.token);
    assert.equal(arrayBody.status, 400);
    const after = await User.findById(dario.id).select('+passwordHash').lean();
    assert.deepEqual(after, before, 'ninguna petición inválida modificó el usuario');
  });

  await t.test('5. un usuario inactivo no puede administrar y no se puede editar', async () => {
    await setRole([elena.id], 'organizador');
    await User.updateOne({ _id: elena.id }, { $set: { active: false } });
    assert.equal((await api('GET', '/users', undefined, elena.token)).status, 401);
    assert.equal((await api('PATCH', `/users/${carla.id}`, { name: 'Intento' }, elena.token)).status, 401);
    const edit = await api('PATCH', `/users/${elena.id}`, { name: 'Elena Editada' }, ana.token);
    assert.equal(edit.status, 409);
    assert.equal((await User.findById(elena.id).lean()).name, 'Elena Inactiva');
    const list = await api('GET', '/users?search=elena', undefined, ana.token);
    assert.equal(list.body.data.users[0].active, false);
  });

  await t.test('26, 27, 29. el corredor no puede promoverse ni modificar a otros', async () => {
    assert.equal((await api('PATCH', `/users/${carla.id}`, { role: 'organizador' }, carla.token)).status, 403);
    assert.equal((await api('PATCH', `/users/${dario.id}`, { name: 'Cambio Ajeno' }, carla.token)).status, 403);
    assert.equal((await api('PATCH', `/users/${ana.id}`, { role: 'corredor' }, carla.token)).status, 403);
    const profile = await stack.json('PATCH', '/me', { name: 'Carla', role: 'organizador' }, carla.token);
    assert.equal(profile.status, 400);
    const roleOnly = await stack.json('PATCH', '/me', { role: 'organizador' }, carla.token);
    assert.equal(roleOnly.status, 400);
    assert.equal(await role(carla.id), 'corredor');
    assert.equal(await role(ana.id), 'organizador');
    assert.equal((await User.findById(dario.id).lean()).name, 'Darío Renombrado');
  });

  await t.test('30, 31. un organizador no puede cambiar su propio rol', async () => {
    const self = await api('PATCH', `/users/${ana.id}`, { role: 'corredor' }, ana.token);
    assert.equal(self.status, 403);
    const sameRole = await api('PATCH', `/users/${ana.id}`, { role: 'organizador' }, ana.token);
    assert.equal(sameRole.status, 403);
    // El mismo identificador en mayúsculas apunta al mismo documento.
    const upper = await api('PATCH', `/users/${ana.id.toUpperCase()}`, { role: 'corredor' }, ana.token);
    assert.equal(upper.status, 403);
    assert.equal(await role(ana.id), 'organizador');
    // Su propio nombre sí puede cambiarlo (equivale a PATCH /users/me).
    const ownName = await api('PATCH', `/users/${ana.id}`, { name: 'Ana Organizadora Jefa' }, ana.token);
    assert.equal(ownName.status, 200);
    assert.equal((await stack.json('GET', '/me', undefined, ana.token)).body.data.user.name, 'Ana Organizadora Jefa');
  });

  await t.test('14, 33, 35. promoción aplicada con el mismo JWT y visible en /users/me', async () => {
    assert.equal((await api('GET', '/users', undefined, carla.token)).status, 403);
    const promoted = await api('PATCH', `/users/${carla.id}`, { role: 'organizador' }, ana.token);
    assert.equal(promoted.status, 200, promoted.text);
    assert.equal(promoted.body.data.user.role, 'organizador');
    assert.equal(await role(carla.id), 'organizador');
    // Mismo JWT emitido cuando Carla era corredora.
    assert.equal((await stack.json('GET', '/me', undefined, carla.token)).body.data.user.role, 'organizador');
    assert.equal((await api('GET', '/users', undefined, carla.token)).status, 200);
    assert.equal((await api('GET', '/events/mine', undefined, carla.token)).status, 200);
  });

  await t.test('34. revocación aplicada con el mismo JWT', async () => {
    const revoked = await api('PATCH', `/users/${beto.id}`, { role: 'corredor' }, ana.token);
    assert.equal(revoked.status, 200, revoked.text);
    assert.equal(await role(beto.id), 'corredor');
    assert.equal((await stack.json('GET', '/me', undefined, beto.token)).body.data.user.role, 'corredor');
    assert.equal((await api('GET', '/users', undefined, beto.token)).status, 403);
    assert.equal((await api('PATCH', `/users/${dario.id}`, { role: 'organizador' }, beto.token)).status, 403);
    assert.equal((await api('GET', '/events/mine', undefined, beto.token)).status, 403);
    // La sesión sigue válida para sus funciones de corredor.
    assert.equal((await api('GET', '/events?limit=5', undefined, beto.token)).status, 200);
  });

  await t.test('32. degradaciones mutuas simultáneas nunca dejan el sistema sin organizadores', async () => {
    for (let round = 0; round < 5; round += 1) {
      await setRole([ana.id, beto.id], 'organizador');
      await setRole([carla.id], 'corredor');
      const [first, second] = await Promise.all([
        api('PATCH', `/users/${beto.id}`, { role: 'corredor' }, ana.token),
        api('PATCH', `/users/${ana.id}`, { role: 'corredor' }, beto.token),
      ]);
      const statuses = [first.status, second.status].sort();
      assert.deepEqual(statuses, [200, 403], `ronda ${round}: ${first.text} | ${second.text}`);
      const organizers = await User.countDocuments({ role: 'organizador', active: true });
      assert.equal(organizers, 1, `ronda ${round}`);
    }

    // Promociones simultáneas del mismo usuario: idempotentes.
    await setRole([ana.id], 'organizador');
    const promotions = await Promise.all([1, 2, 3].map(() => api('PATCH', `/users/${dario.id}`, { role: 'organizador' }, ana.token)));
    assert.deepEqual(promotions.map((response) => response.status), [200, 200, 200]);
    assert.equal(await role(dario.id), 'organizador');
  });

  await t.test('10. el rol vigente sale siempre de MongoDB', async () => {
    // Un cambio directo en la BD (p. ej. por otro proceso) se aplica en la siguiente petición.
    await setRole([dario.id], 'corredor');
    assert.equal((await api('GET', '/users', undefined, dario.token)).status, 403);
    await User.collection.updateOne({ _id: new (require('mongoose').Types.ObjectId)(dario.id) }, { $set: { role: 'rol-desconocido' } });
    assert.equal((await api('GET', '/users', undefined, dario.token)).status, 403, 'un rol desconocido no recibe privilegios');
    assert.equal((await stack.json('GET', '/me', undefined, dario.token)).body.data.user.role, 'corredor');
  });
});

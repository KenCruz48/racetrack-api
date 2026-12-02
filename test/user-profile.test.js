const { test } = require('node:test');
const assert = require('node:assert/strict');

const User = require('../src/models/userModel');
const userService = require('../src/services/userService');
const authService = require('../src/services/authService');
const app = require('../src/app');

const USER_ID = '507f1f77bcf86cd799439011';
const OTHER_ID = '507f1f77bcf86cd799439012';

// TEST 1: Actualizar correctamente el nombre.
test('RACE-64 actualiza el nombre del usuario autenticado', async (t) => {
  t.mock.method(User, 'findOneAndUpdate', async (filter, update, options) => {
    assert.equal(filter._id, USER_ID);
    assert.equal(filter.active, true);
    assert.equal(update.$set.name, 'Alexis Erazo');
    assert.equal(options.runValidators, true);

    return {
      _id: USER_ID,
      name: 'Alexis Erazo',
      email: 'alexis@example.com',
    };
  });

  const result = await userService.updateProfile(
    USER_ID,
    { name: '  Alexis Erazo  ' }
  );

  assert.equal(result.id, USER_ID);
  assert.equal(result.name, 'Alexis Erazo');
});

// TEST 2: Rechazar nombres invalidos.
test('RACE-64 rechaza nombres invalidos con HTTP 400', async (t) => {
  const database = t.mock.method(
    User,
    'findOneAndUpdate',
    async () => null
  );

  const invalidNames = [
    '',
    'A',
    '   ',
    123,
    null,
    'A'.repeat(101),
  ];

  for (const name of invalidNames) {
    await assert.rejects(
      () => userService.updateProfile(USER_ID, { name }),
      { status: 400 }
    );
  }

  assert.equal(database.mock.callCount(), 0);
});

// TEST 3: Impedir modificaciones de roles.
test('RACE-64 impide modificar el rol desde el perfil', async (t) => {
  const database = t.mock.method(
    User,
    'findOneAndUpdate',
    async () => null
  );

  await assert.rejects(
    () => userService.updateProfile(USER_ID, {
      name: 'Alexis',
      role: 'organizador',
    }),
    { status: 400 }
  );

  assert.equal(database.mock.callCount(), 0);
});

// TEST 4: Proteger la contrasena.
test('RACE-64 impide modificar passwordHash', async (t) => {
  const database = t.mock.method(
    User,
    'findOneAndUpdate',
    async () => null
  );

  await assert.rejects(
    () => userService.updateProfile(USER_ID, {
      passwordHash: 'hash-no-autorizado',
    }),
    { status: 400 }
  );

  assert.equal(database.mock.callCount(), 0);
});

// TEST 5: Impedir modificar otro usuario.
test('RACE-64 rechaza identificadores ajenos en el cuerpo', async (t) => {
  const database = t.mock.method(
    User,
    'findOneAndUpdate',
    async () => null
  );

  await assert.rejects(
    () => userService.updateProfile(USER_ID, {
      id: OTHER_ID,
      name: 'Nombre modificado',
    }),
    { status: 400 }
  );

  assert.equal(database.mock.callCount(), 0);
});

// TEST 6: Proteger campos administrativos.
test('RACE-64 impide modificar campos administrativos', async (t) => {
  const database = t.mock.method(
    User,
    'findOneAndUpdate',
    async () => null
  );

  for (const data of [
    { active: false },
    { email: 'otro@example.com' },
    { _id: OTHER_ID },
    { $set: { role: 'organizador' } },
  ]) {
    await assert.rejects(
      () => userService.updateProfile(USER_ID, data),
      { status: 400 }
    );
  }

  assert.equal(database.mock.callCount(), 0);
});

// TEST 7: Rechazar usuarios no disponibles.
test('RACE-64 rechaza usuarios no disponibles', async (t) => {
  t.mock.method(
    User,
    'findOneAndUpdate',
    async () => null
  );

  await assert.rejects(
    () => userService.updateProfile(USER_ID, {
      name: 'Alexis',
    }),
    { status: 401 }
  );
});

// TEST 8: No devolver informacion sensible.
test('RACE-64 no devuelve passwordHash ni campos privados', async (t) => {
  t.mock.method(User, 'findOneAndUpdate', async () => ({
    _id: USER_ID,
    name: 'Alexis',
    email: 'alexis@example.com',
    passwordHash: 'hash-privado',
    active: true,
  }));

  const result = await userService.updateProfile(
    USER_ID,
    { name: 'Alexis' }
  );

  assert.deepEqual(
    Object.keys(result).sort(),
    ['avatar', 'email', 'id', 'name', 'role']
  );
  assert.equal(result.avatar, null);
});

// TEST 9: Integracion HTTP del endpoint protegido.
test('RACE-64 PATCH /users/me valida autenticacion y perfil', async (t) => {
  t.mock.method(authService, 'authenticate', async (token) => {
    if (token !== 'token-prueba-valido') {
      throw Object.assign(
        new Error('Token invalido'),
        { status: 401 }
      );
    }

    return {
      id: USER_ID,
      name: 'Alexis',
      email: 'alexis@example.com',
    };
  });

  const database = t.mock.method(
    User,
    'findOneAndUpdate',
    async (filter, update) => {
      assert.equal(filter._id, USER_ID);

      return {
        _id: USER_ID,
        name: update.$set.name,
        email: 'alexis@example.com',
      };
    }
  );

  const server = app.listen(0, '127.0.0.1');

  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  }));

  if (!server.listening) {
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
  }

  const url =
    `http://127.0.0.1:${server.address().port}/api/v1/users/me`;

  async function request(body, token) {
    const headers = {
      'Content-Type': 'application/json',
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    return fetch(url, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(body),
    });
  }

  // Sin autenticacion.
  const unauthorized = await request({
    name: 'Alexis',
  });

  assert.equal(unauthorized.status, 401);

  // Token invalido.
  const invalidToken = await request(
    { name: 'Alexis' },
    'token-invalido'
  );

  assert.equal(invalidToken.status, 401);

  // Intento de modificar privilegios.
  const forbidden = await request(
    { role: 'organizador' },
    'token-prueba-valido'
  );

  assert.equal(forbidden.status, 400);

  // Actualizacion autorizada.
  const response = await request(
    { name: 'Alexis Erazo' },
    'token-prueba-valido'
  );

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.status, 'success');
  assert.equal(body.data.user.name, 'Alexis Erazo');
  assert.equal(body.data.user.id, USER_ID);

  // Solo la peticion autorizada debe escribir.
  assert.equal(database.mock.callCount(), 1);
});

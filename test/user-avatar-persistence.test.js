const { test } = require('node:test');
const assert = require('node:assert/strict');
const User = require('../src/models/userModel');
const cloudinaryService = require('../src/services/cloudinaryService');
const { images, fakeCloudinary, startStack, file, FAKE_CLOUD } = require('./helpers/avatar');

// RACE-65: flujo completo con JWT real, MongoDB local en memoria y Cloudinary SIMULADO.
test('RACE-65 carga, persiste, reemplaza y protege el avatar del usuario autenticado', async (t) => {
  const stack = await startStack(t, 'racetrack_test_race65_persistence');
  const provider = fakeCloudinary(t, cloudinaryService);
  const fixtures = await images();
  const runner = await stack.account('Corredor Avatar', 'avatar.corredor@racetrack.demo.invalid');
  const other = await stack.account('Organizador Avatar', 'avatar.organizador@racetrack.demo.invalid');
  const stored = async (id) => (await User.findById(id).lean()).avatar;
  const sensitive = ['publicId', 'public_id', 'passwordHash', 'signature', 'api_secret', 'api_key'];
  const assertClean = (text) => sensitive.forEach((word) => assert.equal(text.includes(word), false, word));

  // 1. Carga valida (JPEG con EXIF): se recodifica y persiste URL + public_id.
  const first = await stack.upload(runner.token, (form) => file(form, fixtures.jpeg, 'yo.jpg', 'image/jpeg'));
  assert.equal(first.status, 200, first.text);
  assertClean(first.text);
  const firstAvatar = await stored(runner.id);
  assert.match(firstAvatar.publicId, new RegExp(`^racetrack/avatars/${runner.id}/[a-f0-9]{24}$`));
  assert.equal(firstAvatar.url, `https://res.cloudinary.com/${FAKE_CLOUD}/image/upload/v1/${firstAvatar.publicId}.webp`);
  assert.deepEqual(first.body.data.user, {
    id: runner.id, name: 'Corredor Avatar', email: runner.email, role: 'corredor', avatar: { url: firstAvatar.url },
  });
  const sent = provider.upload.mock.calls[0].arguments[0].buffer;
  assert.equal(sent.toString('latin1', 8, 12), 'WEBP');
  assert.equal(sent.includes('DATO-PERSONAL-EXIF'), false);

  // 2. Persistencia: GET /me, nuevo inicio de sesion y edicion del nombre.
  assert.deepEqual((await stack.json('GET', '/me', undefined, runner.token)).body.data.user.avatar, { url: firstAvatar.url });
  const relogin = await stack.json('POST', '/login', { email: runner.email, password: runner.password });
  assert.deepEqual(relogin.body.data.user.avatar, { url: firstAvatar.url });
  const renamed = await stack.json('PATCH', '/me', { name: 'Corredor Renombrado' }, runner.token);
  assert.equal(renamed.status, 200);
  assert.deepEqual(renamed.body.data.user.avatar, { url: firstAvatar.url });
  assert.deepEqual(await stored(runner.id), firstAvatar);

  // 3. Sustitucion: la imagen anterior se elimina despues de guardar la nueva.
  const second = await stack.upload(runner.token, (form) => file(form, fixtures.webp, 'b.webp', 'image/webp'));
  assert.equal(second.status, 200);
  const secondAvatar = await stored(runner.id);
  assert.notEqual(secondAvatar.publicId, firstAvatar.publicId);
  assert.deepEqual([...provider.resources.keys()], [secondAvatar.publicId]);

  // 4. Concurrencia: tres cargas simultaneas nunca borran la imagen vigente.
  provider.delayMs = 40;
  const parallel = await Promise.all([0, 1, 2].map(() =>
    stack.upload(runner.token, (form) => file(form, fixtures.png))));
  provider.delayMs = 0;
  parallel.forEach((response) => assert.equal(response.status, 200));
  const current = await stored(runner.id);
  assert.deepEqual([...provider.resources.keys()], [current.publicId]);

  // 5. Aislamiento: otro usuario solo modifica su propio avatar.
  const otherUpload = await stack.upload(other.token, (form) => file(form, fixtures.png));
  assert.equal(otherUpload.status, 200);
  assert.match((await stored(other.id)).publicId, new RegExp(`^racetrack/avatars/${other.id}/`));
  assert.deepEqual(await stored(runner.id), current);

  // Una referencia ajena (dato heredado) nunca se elimina al reemplazar.
  await User.updateOne({ _id: other.id }, { $set: { avatar: { url: current.url, publicId: current.publicId } } });
  assert.equal((await stack.upload(other.token, (form) => file(form, fixtures.png))).status, 200);
  assert.ok(provider.resources.has(current.publicId), 'el avatar del corredor sigue existiendo');
  assert.deepEqual(await stored(runner.id), current);

  // 6. Error de Cloudinary: 502 generico, sin cambios en MongoDB.
  const destroysBefore = provider.destroy.mock.callCount();
  provider.uploadFailure = Object.assign(new Error('No se pudo almacenar la imagen. Intenta nuevamente más tarde.'), { status: 502, expose: true });
  const providerDown = await stack.upload(runner.token, (form) => file(form, fixtures.png));
  assert.equal(providerDown.status, 502);
  assertClean(providerDown.text);
  assert.deepEqual(await stored(runner.id), current);
  assert.equal(provider.destroy.mock.callCount(), destroysBefore);

  // Respuesta invalida tras una posible carga: se limpia el recurso huerfano.
  provider.uploadFailure = Object.assign(new Error('respuesta invalida'), { status: 502, expose: true, mayExist: true });
  assert.equal((await stack.upload(runner.token, (form) => file(form, fixtures.png))).status, 502);
  assert.deepEqual([...provider.resources.keys()].filter((id) => id.includes(runner.id)), [current.publicId]);

  // 7. Error de MongoDB: 500 y compensacion eliminando la imagen nueva.
  const failure = t.mock.method(User, 'findOneAndUpdate', async () => { throw new Error('mongo caido'); });
  const dbDown = await stack.upload(runner.token, (form) => file(form, fixtures.png));
  failure.mock.restore();
  assert.equal(dbDown.status, 500);
  assert.equal(dbDown.body.message, 'Error interno del servidor');
  assert.deepEqual([...provider.resources.keys()].filter((id) => id.includes(runner.id)), [current.publicId]);
  assert.deepEqual(await stored(runner.id), current);

  // Usuario desactivado durante la carga: 401 y limpieza.
  const vanished = t.mock.method(User, 'findOneAndUpdate', async () => null);
  const gone = await stack.upload(runner.token, (form) => file(form, fixtures.png));
  vanished.mock.restore();
  assert.equal(gone.status, 401);
  assert.deepEqual([...provider.resources.keys()].filter((id) => id.includes(runner.id)), [current.publicId]);

  // 8. Fallo al limpiar la imagen anterior: la carga se confirma y el
  // incidente se registra sin secretos ni datos personales.
  const logs = t.mock.method(console, 'error', () => {});
  provider.destroyFailure = Object.assign(new Error('timeout'), { status: 502 });
  const cleanupFails = await stack.upload(runner.token, (form) => file(form, fixtures.png));
  provider.destroyFailure = null;
  assert.equal(cleanupFails.status, 200);
  assert.equal(logs.mock.callCount(), 1);
  const logged = JSON.stringify(logs.mock.calls[0].arguments);
  assert.ok(logged.includes(current.publicId));
  for (const word of [runner.email, 'Corredor', 'secret', 'api_key', 'Bearer']) {
    assert.equal(logged.includes(word), false, word);
  }
  logs.mock.restore();
  const latest = await stored(runner.id);
  assert.notEqual(latest.publicId, current.publicId);

  // 9. Persistencia final tras un nuevo inicio de sesion.
  const final = await stack.json('POST', '/login', { email: runner.email, password: runner.password });
  assert.deepEqual(final.body.data.user.avatar, { url: latest.url });
  assertClean(JSON.stringify(final.body.data.user));
});

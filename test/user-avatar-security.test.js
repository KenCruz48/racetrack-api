const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const User = require('../src/models/userModel');
const cloudinaryService = require('../src/services/cloudinaryService');
const { createAuthLimiter } = require('../src/middlewares/security');
const { MAX_AVATAR_BYTES } = require('../src/services/avatarImageService');
const { images, fakeCloudinary, startStack, file } = require('./helpers/avatar');

// RACE-65: rechazos de PATCH /api/v1/users/me/avatar con JWT real,
// MongoDB local en memoria y Cloudinary SIMULADO.
test('RACE-65 rechaza cargas sin sesion y archivos invalidos sin tocar Cloudinary ni MongoDB', async (t) => {
  const stack = await startStack(t, 'racetrack_test_race65_security');
  const provider = fakeCloudinary(t, cloudinaryService);
  const fixtures = await images();
  const runner = await stack.account('Corredor Avatar', 'avatar.seguridad@racetrack.demo.invalid');
  const valid = (form) => file(form, fixtures.png);

  // Autenticacion: sin JWT, invalido, firmado con otra clave y expirado.
  const forged = jwt.sign({}, crypto.randomBytes(48).toString('hex'), {
    subject: runner.id, issuer: 'racetrack-api', audience: 'racetrack-client', algorithm: 'HS256',
  });
  for (const token of [undefined, 'no-es-jwt', forged, stack.expiredToken(runner.id)]) {
    const response = await stack.upload(token, valid);
    assert.equal(response.status, 401, String(token));
  }

  // Usuario inactivo: el JWT emitido deja de ser valido.
  const inactive = await stack.account('Corredor Inactivo', 'avatar.inactivo@racetrack.demo.invalid');
  await User.updateOne({ _id: inactive.id }, { $set: { active: false } });
  assert.equal((await stack.upload(inactive.token, valid)).status, 401);

  // Contenido no multipart.
  const asJson = await fetch(`${stack.base}/me/avatar`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${runner.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ avatar: { url: 'https://res.cloudinary.com/x/image/upload/y.webp', publicId: 'ajeno' } }),
  });
  assert.equal(asJson.status, 415);

  const cases = [
    ['sin archivo', () => {}, 400],
    ['archivo vacio', (form) => file(form, Buffer.alloc(0)), 400],
    ['supera 5 MB por un byte', (form) => file(form, Buffer.alloc(MAX_AVATAR_BYTES + 1, 0xff)), 413],
    ['Content-Length excesivo', (form) => file(form, Buffer.alloc(MAX_AVATAR_BYTES + 512 * 1024, 0xff)), 413],
    ['extension falsa (ejecutable .png)', (form) => file(form, fixtures.exe, 'foto.png', 'image/png'), 415],
    ['MIME falso (SVG como image/png)', (form) => file(form, fixtures.svg, 'foto.png', 'image/png'), 415],
    ['SVG declarado', (form) => file(form, fixtures.svg, 'foto.svg', 'image/svg+xml'), 415],
    ['HTML', (form) => file(form, fixtures.html, 'foto.html', 'text/html'), 415],
    ['imagen corrupta', (form) => file(form, fixtures.corruptPng), 400],
    ['JPEG truncado', (form) => file(form, fixtures.truncatedJpeg, 'foto.jpg', 'image/jpeg'), 400],
    ['varios archivos', (form) => { file(form, fixtures.png); file(form, fixtures.jpeg, 'b.jpg', 'image/jpeg'); }, 400],
    ['campo distinto de avatar', (form) => file(form, fixtures.png, 'a.png', 'image/png', 'foto'), 400],
    ['campo adicional (public_id)', (form) => { form.append('public_id', 'racetrack/avatars/ajeno'); file(form, fixtures.png); }, 400],
  ];
  for (const [name, build, status] of cases) {
    const response = await stack.upload(runner.token, build);
    assert.equal(response.status, status, name);
    assert.equal(response.body.status, 'error', name);
    assert.equal(typeof response.body.message, 'string', name);
  }

  // El endpoint del nombre no admite el avatar (asignacion masiva de RACE-64).
  const massAssignment = await stack.json('PATCH', '/me', {
    name: 'Corredor', avatar: { url: 'https://evil.example/x.png', publicId: 'ajeno' },
  }, runner.token);
  assert.equal(massAssignment.status, 400);

  assert.equal(provider.upload.mock.callCount(), 0);
  assert.equal(provider.destroy.mock.callCount(), 0);
  const stored = await User.findById(runner.id).lean();
  assert.equal(stored.avatar, undefined);
});

test('RACE-65 el limitador de cargas tambien aplica a PATCH', () => {
  const limiter = createAuthLimiter({ limit: 1, methods: ['PATCH'] });
  const results = [];
  const response = {
    set() { return this; },
    status(code) { results.push(code); return this; },
    json() { return this; },
  };
  for (const method of ['PATCH', 'PATCH', 'GET']) {
    limiter({ method, ip: '127.0.0.1' }, response, () => results.push('next'));
  }
  assert.deepEqual(results, ['next', 429, 'next']);
});

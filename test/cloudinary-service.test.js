const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const cloudinaryService = require('../src/services/cloudinaryService');

// RACE-65: cliente firmado de Cloudinary con proveedor SIMULADO (sin red).
const env = {
  CLOUDINARY_CLOUD_NAME: 'racetrack-prueba',
  CLOUDINARY_API_KEY: 'clave-publica-prueba',
  CLOUDINARY_API_SECRET: 'secreto-ficticio-de-prueba-race65',
};
const USER = '507f1f77bcf86cd799439011';

function provider(reply) {
  const calls = [];
  const request = async (url, options) => {
    const fields = Object.fromEntries([...options.body.entries()].filter(([key]) => key !== 'file'));
    calls.push({ url, options, fields, file: options.body.get('file') });
    return reply(fields);
  };
  return { calls, request };
}

const ok = (body) => ({ ok: true, json: async () => body });

test('RACE-65 genera public_id del servidor y valida la propiedad', () => {
  const id = cloudinaryService.avatarPublicId(USER);
  assert.match(id, new RegExp(`^racetrack/avatars/${USER}/[a-f0-9]{24}$`));
  assert.notEqual(id, cloudinaryService.avatarPublicId(USER));
  assert.equal(cloudinaryService.ownsAvatar(USER, id), true);
  assert.equal(cloudinaryService.ownsAvatar('507f1f77bcf86cd799439012', id), false);
  assert.equal(cloudinaryService.ownsAvatar(USER, 'otra-carpeta/imagen'), false);
  assert.equal(cloudinaryService.ownsAvatar(USER, `racetrack/avatars/${USER}/../../x`), false);
  assert.throws(() => cloudinaryService.avatarPublicId('../../admin'));
});

test('RACE-65 sube con firma, sin enviar el secreto, y valida la respuesta', async () => {
  const publicId = cloudinaryService.avatarPublicId(USER);
  const { calls, request } = provider((fields) => ok({
    public_id: fields.public_id,
    resource_type: 'image',
    secure_url: `https://res.cloudinary.com/racetrack-prueba/image/upload/v1/${fields.public_id}.webp`,
  }));

  const result = await cloudinaryService.uploadImage({ buffer: Buffer.from('webp'), publicId }, { env, request });
  assert.deepEqual(result, {
    url: `https://res.cloudinary.com/racetrack-prueba/image/upload/v1/${publicId}.webp`,
    publicId,
  });

  const [call] = calls;
  assert.equal(call.url, 'https://api.cloudinary.com/v1_1/racetrack-prueba/image/upload');
  assert.equal(call.options.method, 'POST');
  assert.ok(call.options.signal instanceof AbortSignal);
  assert.equal(call.fields.api_key, env.CLOUDINARY_API_KEY);
  assert.equal(call.fields.public_id, publicId);
  assert.equal(call.fields.overwrite, 'false');
  assert.ok(call.file instanceof Blob);
  // El secreto nunca viaja: solo la firma derivada.
  assert.equal(JSON.stringify(call.fields).includes(env.CLOUDINARY_API_SECRET), false);
  const expected = crypto.createHash('sha1')
    .update(`overwrite=false&public_id=${publicId}&timestamp=${call.fields.timestamp}${env.CLOUDINARY_API_SECRET}`)
    .digest('hex');
  assert.equal(call.fields.signature, expected);
});

test('RACE-65 rechaza respuestas del proveedor inesperadas o inseguras', async () => {
  const publicId = cloudinaryService.avatarPublicId(USER);
  const bodies = [
    { public_id: 'otro', resource_type: 'image', secure_url: `https://res.cloudinary.com/racetrack-prueba/image/upload/${publicId}` },
    { public_id: publicId, resource_type: 'image', secure_url: `http://res.cloudinary.com/racetrack-prueba/image/upload/${publicId}` },
    { public_id: publicId, resource_type: 'image', secure_url: `https://evil.example/image/upload/${publicId}` },
    { public_id: publicId, resource_type: 'raw', secure_url: `https://res.cloudinary.com/racetrack-prueba/image/upload/${publicId}` },
    null,
  ];
  for (const body of bodies) {
    const { request } = provider(() => ok(body));
    await assert.rejects(
      cloudinaryService.uploadImage({ buffer: Buffer.from('x'), publicId }, { env, request }),
      { status: 502, mayExist: true }
    );
  }
});

test('RACE-65 maneja errores del proveedor sin reflejar su respuesta', async () => {
  const publicId = cloudinaryService.avatarPublicId(USER);
  const failing = [
    async () => ({ ok: false, status: 401, json: async () => ({ error: { message: `firma invalida ${env.CLOUDINARY_API_SECRET}` } }) }),
    async () => { throw new Error('ECONNRESET'); },
    async () => ({ ok: true, json: async () => { throw new SyntaxError('json'); } }),
  ];
  for (const request of failing) {
    const error = await cloudinaryService.uploadImage({ buffer: Buffer.from('x'), publicId }, { env, request })
      .then(() => null, (failure) => failure);
    assert.equal(error.status, 502);
    assert.equal(error.message.includes(env.CLOUDINARY_API_SECRET), false);
    assert.equal(error.message.includes('firma'), false);
  }
});

test('RACE-65 responde 503 si Cloudinary no esta configurado, sin llamar a la red', async () => {
  let called = false;
  await assert.rejects(
    cloudinaryService.uploadImage({ buffer: Buffer.from('x'), publicId: 'x' }, { env: {}, request: async () => { called = true; } }),
    { status: 503 }
  );
  assert.equal(called, false);
});

test('RACE-65 elimina recursos con solicitud firmada', async () => {
  const publicId = cloudinaryService.avatarPublicId(USER);
  const { calls, request } = provider(() => ok({ result: 'ok' }));
  assert.equal(await cloudinaryService.destroyImage(publicId, { env, request }), 'ok');
  assert.equal(calls[0].url, 'https://api.cloudinary.com/v1_1/racetrack-prueba/image/destroy');
  assert.equal(calls[0].fields.public_id, publicId);
  assert.equal(calls[0].fields.invalidate, 'true');
  assert.equal(calls[0].file, null);

  const notFound = provider(() => ok({ result: 'not found' }));
  assert.equal(await cloudinaryService.destroyImage(publicId, { env, request: notFound.request }), 'not found');

  const failure = provider(() => ok({ result: 'error' }));
  await assert.rejects(cloudinaryService.destroyImage(publicId, { env, request: failure.request }), { status: 502 });
});

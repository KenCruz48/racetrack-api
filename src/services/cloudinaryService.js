const crypto = require('node:crypto');
const { cloudinaryConfig } = require('../config/cloudinary');

// RACE-65: cargas firmadas a Cloudinary realizadas exclusivamente por el backend.
// Reutiliza cloudinaryConfig (RACE-63). El secreto solo se usa para firmar y
// nunca viaja en la solicitud, en las respuestas ni en los registros.
const AVATAR_FOLDER = 'racetrack/avatars';
const REQUEST_TIMEOUT_MS = 20000;
const OBJECT_ID = /^[a-f0-9]{24}$/i;

function providerError(message = 'No se pudo almacenar la imagen. Intenta nuevamente más tarde.') {
  return Object.assign(new Error(message), { status: 502, expose: true });
}

function configuration(env) {
  try {
    return cloudinaryConfig(env);
  } catch {
    throw Object.assign(new Error('El servicio de imágenes no está disponible.'), { status: 503, expose: true });
  }
}

// Firma de la API de Cloudinary: parametros ordenados + secreto (SHA-1).
function sign(params, secret) {
  const payload = Object.keys(params).sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return crypto.createHash('sha1').update(payload + secret).digest('hex');
}

// El servidor decide el identificador; el cliente nunca envia public_id.
function avatarPublicId(userId) {
  if (!OBJECT_ID.test(String(userId))) throw new Error('Identificador de usuario invalido');
  return `${AVATAR_FOLDER}/${String(userId).toLowerCase()}/${crypto.randomBytes(12).toString('hex')}`;
}

// Solo se eliminan recursos creados por RaceTrack para ese mismo usuario.
function ownsAvatar(userId, publicId) {
  return typeof publicId === 'string'
    && OBJECT_ID.test(String(userId))
    && new RegExp(`^${AVATAR_FOLDER}/${String(userId).toLowerCase()}/[a-f0-9]{24}$`).test(publicId);
}

async function signedRequest(action, params, { env, request, file }) {
  const config = configuration(env);
  const signed = { ...params, timestamp: Math.floor(Date.now() / 1000) };
  const form = new FormData();
  if (file) form.append('file', new Blob([file], { type: 'image/webp' }), 'avatar.webp');
  for (const [key, value] of Object.entries(signed)) form.append(key, String(value));
  form.append('api_key', config.api_key);
  form.append('signature', sign(signed, config.api_secret));

  let response;
  try {
    response = await request(`https://api.cloudinary.com/v1_1/${config.cloud_name}/image/${action}`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw Object.assign(providerError(), { mayExist: Boolean(file) });
  }
  // No se reenvia el cuerpo de error del proveedor: puede reflejar datos privados.
  if (!response.ok) throw providerError();
  try {
    return { body: await response.json(), config };
  } catch {
    throw Object.assign(providerError(), { mayExist: Boolean(file) });
  }
}

async function uploadImage({ buffer, publicId }, { env = process.env, request = fetch } = {}) {
  const { body, config } = await signedRequest('upload', { overwrite: 'false', public_id: publicId }, { env, request, file: buffer });
  const prefix = `https://res.cloudinary.com/${config.cloud_name}/image/upload/`;
  if (
    !body
    || body.public_id !== publicId
    || body.resource_type !== 'image'
    || typeof body.secure_url !== 'string'
    || !body.secure_url.startsWith(prefix)
    || body.secure_url.length > 500
  ) {
    throw Object.assign(providerError(), { mayExist: true });
  }
  return { url: body.secure_url, publicId: body.public_id };
}

async function destroyImage(publicId, { env = process.env, request = fetch } = {}) {
  const { body } = await signedRequest('destroy', { invalidate: 'true', public_id: publicId }, { env, request });
  if (!['ok', 'not found'].includes(body?.result)) throw providerError();
  return body.result;
}

module.exports = {
  uploadImage,
  destroyImage,
  avatarPublicId,
  ownsAvatar,
  sign,
  AVATAR_FOLDER,
};

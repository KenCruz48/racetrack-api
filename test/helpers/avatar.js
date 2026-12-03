// RACE-65: utilidades de prueba. Las imagenes son ficticias y se generan en memoria.
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const sharp = require('sharp');
const { MongoMemoryServer, MongoMemoryReplSet } = require('mongodb-memory-server');

const FAKE_CLOUD = 'racetrack-prueba';

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body));
  return Buffer.concat([length, body, crc]);
}

function pngDeclaring(width, height) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // profundidad
  header[9] = 0; // escala de grises
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(Buffer.alloc(width + 1))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function images() {
  const base = sharp({ create: { width: 240, height: 160, channels: 3, background: '#2a7a4f' } });
  const jpeg = await base.clone().jpeg()
    .withMetadata({ exif: { IFD0: { Copyright: 'DATO-PERSONAL-EXIF', Artist: 'Ubicacion privada' } } })
    .toBuffer();
  const png = await base.clone().png().toBuffer();
  const webp = await base.clone().webp().toBuffer();
  return {
    jpeg,
    png,
    webp,
    gif: await base.clone().gif().toBuffer(),
    tiny: await sharp({ create: { width: 8, height: 8, channels: 3, background: '#000' } }).png().toBuffer(),
    // Bomba de descompresion: PNG diminuto que declara 10000 x 10000 pixeles.
    bomb: pngDeclaring(10000, 10000),
    truncatedJpeg: jpeg.subarray(0, Math.floor(jpeg.length * 0.6)),
    truncatedPng: png.subarray(0, Math.floor(png.length * 0.7)),
    corruptPng: Buffer.concat([png.subarray(0, 8), Buffer.alloc(300, 7)]),
    svg: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
    html: Buffer.from('<!DOCTYPE html><html><script>alert(1)</script></html>'),
    exe: Buffer.concat([Buffer.from('MZ'), Buffer.alloc(1024, 0x90)]),
    polyglot: Buffer.concat([png, Buffer.from('<script>alert("poliglota")</script>')]),
  };
}

// Proveedor Cloudinary SIMULADO: guarda recursos en memoria y permite inyectar fallos.
function fakeCloudinary(t, cloudinaryService, { delayMs = 0 } = {}) {
  const state = { resources: new Map(), uploadFailure: null, destroyFailure: null, delayMs };
  state.upload = t.mock.method(cloudinaryService, 'uploadImage', async ({ buffer, publicId }) => {
    if (state.delayMs) await new Promise((resolve) => setTimeout(resolve, state.delayMs));
    if (state.uploadFailure) {
      const failure = state.uploadFailure;
      state.uploadFailure = null;
      if (failure.mayExist) state.resources.set(publicId, { url: 'parcial', buffer });
      throw failure;
    }
    const url = `https://res.cloudinary.com/${FAKE_CLOUD}/image/upload/v1/${publicId}.webp`;
    state.resources.set(publicId, { url, buffer });
    return { url, publicId };
  });
  state.destroy = t.mock.method(cloudinaryService, 'destroyImage', async (publicId) => {
    if (state.destroyFailure) throw state.destroyFailure;
    return state.resources.delete(publicId) ? 'ok' : 'not found';
  });
  return state;
}

// replSet: RACE-66 necesita transacciones (inscripciones) en algunas pruebas.
async function startStack(t, dbName, { replSet = false } = {}) {
  const previousSecret = process.env.JWT_SECRET;
  const secret = crypto.randomBytes(48).toString('hex');
  process.env.JWT_SECRET = secret;
  const mongo = replSet
    ? await MongoMemoryReplSet.create({ binary: { version: '7.0.14' }, replSet: { count: 1 } })
    : await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(mongo.getUri(), { dbName });
  const app = require('../../src/app');
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    await mongo.stop();
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  const base = `http://127.0.0.1:${server.address().port}/api/v1/users`;

  async function json(method, path, body, token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(base + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json(), text: null };
  }

  async function upload(token, build) {
    const form = new FormData();
    build(form);
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const response = await fetch(`${base}/me/avatar`, { method: 'PATCH', headers, body: form });
    const text = await response.text();
    return { status: response.status, text, body: JSON.parse(text) };
  }

  async function account(name, email, password = 'clave-prueba-race65') {
    assert201(await json('POST', '/register', { name, email, password }));
    const login = await json('POST', '/login', { email, password });
    return { token: login.body.data.token, id: login.body.data.user.id, email, password };
  }

  function expiredToken(userId) {
    return jwt.sign({ exp: Math.floor(Date.now() / 1000) - 60 }, secret, {
      subject: String(userId), issuer: 'racetrack-api', audience: 'racetrack-client', algorithm: 'HS256',
    });
  }

  // Peticion JSON a cualquier ruta de la API (RACE-66).
  async function api(method, path, body, token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(base.replace('/users', '') + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, text, body: text ? JSON.parse(text) : null };
  }

  return { base, json, upload, account, expiredToken, api };
}

function assert201(response) {
  if (response.status !== 201) throw new Error(`Registro de prueba fallido: HTTP ${response.status}`);
}

function file(form, buffer, name = 'avatar.png', type = 'image/png', field = 'avatar') {
  form.append(field, new Blob([buffer], { type }), name);
}

module.exports = { images, fakeCloudinary, startStack, file, FAKE_CLOUD };

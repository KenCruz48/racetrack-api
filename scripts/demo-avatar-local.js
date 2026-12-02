// RACE-65: demostracion LOCAL del avatar con Cloudinary SIMULADO.
// - MongoDB real en memoria (se destruye al cerrar).
// - El proveedor de imagenes se sustituye en este proceso por un almacen en memoria
//   servido en /cloudinary-simulado/. No contacta Cloudinary ni usa credenciales.
// - Toda la validacion, autenticacion y persistencia del backend es la real.
// Uso: npm --prefix frontend run build && node scripts/demo-avatar-local.js
const crypto = require('node:crypto');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

if (process.env.NODE_ENV === 'production') {
  throw new Error('La demo con proveedor simulado no puede ejecutarse en produccion.');
}

const PORT = Number(process.env.DEMO_AVATAR_PORT || 3100);
const PREFIX = '/cloudinary-simulado/';

async function main() {
  process.env.NODE_ENV = 'development';
  process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
  const mongo = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(mongo.getUri(), { dbName: 'racetrack_demo_avatar_local' });

  const cloudinaryService = require('../src/services/cloudinaryService');
  const images = new Map();
  cloudinaryService.uploadImage = async ({ buffer, publicId }) => {
    images.set(publicId, buffer);
    return { url: `http://localhost:${PORT}${PREFIX}${publicId}.webp`, publicId };
  };
  cloudinaryService.destroyImage = async (publicId) => (images.delete(publicId) ? 'ok' : 'not found');

  const outer = express();
  outer.get(/^\/cloudinary-simulado\/(.+)\.webp$/, (req, res) => {
    const image = images.get(req.params[0]);
    if (!image) return res.sendStatus(404);
    res.type('image/webp').set('X-Proveedor', 'cloudinary-simulado').send(image);
  });
  outer.get('/demo-simulada/estado', (req, res) => res.json({ proveedor: 'cloudinary-simulado', imagenes: [...images.keys()] }));
  outer.use(require('../src/app'));

  const server = outer.listen(PORT, () => {
    console.log(`DEMO RACE-65 (Cloudinary SIMULADO) en http://localhost:${PORT}/app/. BD: racetrack_demo_avatar_local (memoria).`);
  });

  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => {
    server.closeAllConnections();
    server.close();
    await mongoose.disconnect();
    await mongo.stop();
    process.exit(0);
  });
}

main().catch((error) => {
  console.error(`No se pudo iniciar la demo de avatar: ${error.message}`);
  process.exitCode = 1;
});

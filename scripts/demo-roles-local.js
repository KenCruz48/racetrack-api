// RACE-66: demostracion LOCAL de roles con API y frontend en origenes separados
// (como el Web Service y el Static Site de Render).
// - MongoDB real en memoria (replica set, se destruye al cerrar).
// - Cuentas ficticias corredor y organizador con contraseñas aleatorias guardadas
//   solo en evidence/private/ (ignorado por Git). No se imprimen.
// - Cloudinary SIMULADO en memoria para el avatar. No usa credenciales reales.
// Uso: node scripts/demo-roles-local.js  (API en :3200, CORS para :4173)
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

if (process.env.NODE_ENV === 'production') {
  throw new Error('La demo local no puede ejecutarse en produccion.');
}

const PORT = Number(process.env.DEMO_ROLES_PORT || 3200);
const STATIC_ORIGIN = process.env.DEMO_STATIC_ORIGIN || 'http://localhost:4173';
const privateFile = path.join(__dirname, '..', 'evidence', 'private', 'race66-demo-accounts.json');

async function main() {
  process.env.NODE_ENV = 'development';
  process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
  process.env.ALLOWED_ORIGINS = STATIC_ORIGIN;
  process.env.MONGODB_DB = 'racetrack_demo_roles_local';

  const mongo = await MongoMemoryReplSet.create({ binary: { version: '7.0.14' }, replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri(), { dbName: process.env.MONGODB_DB });

  const User = require('../src/models/userModel');
  const Event = require('../src/models/eventModel');
  const Category = require('../src/models/categoryModel');
  const Registration = require('../src/models/registrationModel');
  const Result = require('../src/models/resultModel');
  await Promise.all([User.init(), Event.init(), Category.init(), Registration.init(), Result.init()]);
  const userService = require('../src/services/userService');

  const accounts = {
    corredor: { name: 'Carla Corredora Demo', email: 'corredora@racetrack.demo.invalid', password: crypto.randomBytes(12).toString('base64url') },
    organizador: { name: 'Oscar Organizador Demo', email: 'organizador@racetrack.demo.invalid', password: crypto.randomBytes(12).toString('base64url') },
  };
  for (const account of Object.values(accounts)) account.id = String((await userService.registerUser(account)).id);
  // Asignacion explicita y controlada del rol, solo en esta BD desechable (RACE-68 hara la gestion).
  await User.updateOne({ _id: accounts.organizador.id }, { $set: { role: 'organizador' } });

  await Category.create({ name: 'Abierta Demo', description: 'Categoría de demostración' });
  const day = 86400000;
  await Event.create([
    { name: 'Circuito Nocturno 5K', date: new Date(Date.now() + 20 * day), location: 'Pista universitaria', distance: 5, capacity: 60, owner: accounts.organizador.id },
    { name: 'Media Maratón Demo 21K', date: new Date(Date.now() + 45 * day), location: 'Parque central', distance: 21, capacity: 120, owner: accounts.organizador.id },
  ]);

  fs.mkdirSync(path.dirname(privateFile), { recursive: true });
  fs.writeFileSync(privateFile, JSON.stringify({ api: `http://localhost:${PORT}`, accounts }, null, 2), { mode: 0o600 });

  // Cloudinary SIMULADO.
  const cloudinaryService = require('../src/services/cloudinaryService');
  const images = new Map();
  cloudinaryService.uploadImage = async ({ buffer, publicId }) => {
    images.set(publicId, buffer);
    return { url: `http://localhost:${PORT}/cloudinary-simulado/${publicId}.webp`, publicId };
  };
  cloudinaryService.destroyImage = async (publicId) => (images.delete(publicId) ? 'ok' : 'not found');

  const outer = express();
  outer.get(/^\/cloudinary-simulado\/(.+)\.webp$/, (req, res) => {
    const image = images.get(req.params[0]);
    if (!image) return res.sendStatus(404);
    res.type('image/webp').set('X-Proveedor', 'cloudinary-simulado').send(image);
  });
  outer.use(require('../src/app'));

  const server = outer.listen(PORT, () => {
    console.log(`DEMO RACE-66 API en http://localhost:${PORT} (BD ${process.env.MONGODB_DB} en memoria, Cloudinary SIMULADO, CORS ${STATIC_ORIGIN}).`);
  });

  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => {
    server.closeAllConnections();
    server.close();
    await mongoose.disconnect();
    await mongo.stop();
    fs.rmSync(privateFile, { force: true });
    process.exit(0);
  });
}

main().catch((error) => {
  console.error(`No se pudo iniciar la demo de roles: ${error.message}`);
  process.exitCode = 1;
});

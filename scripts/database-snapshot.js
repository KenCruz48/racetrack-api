const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const { EJSON } = mongoose.mongo.BSON;

function validDatabase(name) {
  if (!/^racetrack(?:_[a-z0-9]+)*$/.test(name || '')) throw new Error('Selecciona explícitamente una base racetrack.');
}
function digest(documents) { return crypto.createHash('sha256').update(EJSON.stringify(documents, { relaxed: false })).digest('hex'); }

async function backup(db, filename) {
  validDatabase(db.databaseName);
  const collections = await db.listCollections({}, { nameOnly: false }).toArray();
  const snapshot = { format: 'racetrack-logical-backup/v1', createdAt: new Date().toISOString(), database: db.databaseName, collections: [] };
  for (const item of collections) {
    if (item.type !== 'collection' || item.name.startsWith('system.') || item.name.startsWith('restorecheck_')) continue;
    const collection = db.collection(item.name);
    const documents = await collection.find({}, { promoteValues: false }).sort({ _id: 1 }).limit(100001).toArray();
    if (documents.length > 100000) throw new Error('Usa MongoDB Database Tools para respaldos mayores.');
    snapshot.collections.push({ name: item.name, options: item.options, indexes: await collection.indexes(), documents });
  }
  await fs.mkdir(path.dirname(filename), { recursive: true });
  await fs.writeFile(filename, EJSON.stringify(snapshot, { relaxed: false }), { mode: 0o600, flag: 'wx' });
  return { status: 'passed', operation: 'backup', checkedAt: snapshot.createdAt, database: snapshot.database,
    collections: snapshot.collections.map(c => ({ name: c.name, count: c.documents.length, sha256: digest(c.documents) })) };
}

async function restoreCheck(db, filename) {
  validDatabase(db.databaseName);
  if (!/^racetrack_(?:qa|test)(?:_[a-z0-9]+)*$/.test(db.databaseName)) throw new Error('La restauración de prueba exige una base racetrack_qa* o racetrack_test*.');
  const snapshot = EJSON.parse(await fs.readFile(filename, 'utf8'), { relaxed: false });
  if (snapshot.format !== 'racetrack-logical-backup/v1' || !Array.isArray(snapshot.collections)) throw new Error('Formato de respaldo inválido.');
  const prefix = 'restorecheck_' + crypto.randomBytes(8).toString('hex') + '_';
  const created = [];
  const checks = [];
  try {
    for (const item of snapshot.collections) {
      if (!/^[a-zA-Z0-9_-]+$/.test(item.name) || !Array.isArray(item.documents) || !Array.isArray(item.indexes)) throw new Error('Colección inválida.');
      const name = prefix + item.name;
      const options = {};
      for (const key of ['validator', 'validationLevel', 'validationAction', 'collation']) if (item.options?.[key] !== undefined) options[key] = item.options[key];
      const collection = await db.createCollection(name, options); created.push(name);
      if (item.documents.length) await collection.insertMany(item.documents);
      for (const index of item.indexes.filter(i => i.name !== '_id_')) {
        const options = { name: index.name };
        for (const key of ['unique', 'sparse', 'partialFilterExpression', 'expireAfterSeconds', 'collation', 'hidden', 'wildcardProjection']) if (index[key] !== undefined) options[key] = index[key];
        await collection.createIndex(index.key, options);
      }
      const restored = await collection.find({}, { promoteValues: false }).sort({ _id: 1 }).toArray();
      if (digest(restored) !== digest(item.documents)) throw new Error('La restauración no coincide con el respaldo.');
      if ((await collection.indexes()).length !== item.indexes.length) throw new Error('Los índices no coinciden.');
      checks.push({ collection: item.name, count: restored.length, indexes: item.indexes.length, sha256: digest(restored), passed: true });
    }
  } finally {
    // Drop only the random collections created by this invocation. Never drop the database.
    for (const name of created) await db.collection(name).drop();
  }
  return { status: 'passed', operation: 'restore-check', checkedAt: new Date().toISOString(), sourceDatabase: snapshot.database,
    targetDatabase: db.databaseName, scope: 'Restauración aislada con prefijo aleatorio; sin sobrescribir colecciones existentes', cleaned: true, checks };
}

async function main() {
  const [mode, envFile, snapshotFile, targetDatabase] = process.argv.slice(2);
  if (!['backup', 'restore-check'].includes(mode) || !envFile || !snapshotFile) throw new Error('Uso: backup|restore-check ARCHIVO_ENV ARCHIVO_RESPALDO [BD_QA_DESTINO]');
  const env = require('dotenv').parse(await fs.readFile(path.resolve(envFile)));
  const database = mode === 'restore-check' ? targetDatabase : env.MONGODB_DB;
  validDatabase(database);
  if (!env.MONGODB_URI) throw new Error('Completa MONGODB_URI en el archivo privado.');
  const client = new mongoose.mongo.MongoClient(env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  try {
    await client.connect(); const db = client.db(database);
    const filename = path.resolve(snapshotFile);
    const report = mode === 'backup' ? await backup(db, filename) : await restoreCheck(db, filename);
    const output = path.resolve('evidence/generated/sprint4'); await fs.mkdir(output, { recursive: true });
    await fs.writeFile(path.join(output, mode + '.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2));
  } finally { await client.close(); }
}
if (require.main === module) main().catch(() => { console.error('No se pudo completar el respaldo/restauración. Revisa parámetros, conexión, permisos y el archivo privado. No se muestran documentos ni credenciales.'); process.exitCode = 1; });
module.exports = { backup, restoreCheck };

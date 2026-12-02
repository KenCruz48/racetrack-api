const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { backup, restoreCheck } = require('../scripts/database-snapshot');

test('respaldo BSON recuperable conserva datos e índices y protege las colecciones existentes', async t => {
  const mongo = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  const client = new mongoose.mongo.MongoClient(mongo.getUri());
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'racetrack-snapshot-'));
  t.after(async () => {
    await client.close(); await mongo.stop();
    assert(path.resolve(folder).startsWith(path.resolve(os.tmpdir()) + path.sep));
    await fs.rm(folder, { recursive: true, force: true });
  });
  await client.connect();
  const source = client.db('racetrack_test_source');
  const qa = client.db('racetrack_qa_restore');
  await source.collection('records').insertOne({ _id: new mongoose.Types.ObjectId(), time: new Date('2026-12-02T00:00:00Z'), number: new mongoose.mongo.BSON.Double(5), name: 'reserved-qa-record', active: true });
  await source.collection('records').createIndex({ name: 1 }, { unique: true, partialFilterExpression: { active: true } });
  await qa.collection('existing').insertOne({ marker: 'preserve' });
  const file = path.join(folder, 'snapshot.ejson');
  assert.equal((await backup(source, file)).status, 'passed');
  await assert.rejects(backup(source, file), { code: 'EEXIST' });
  const report = await restoreCheck(qa, file);
  assert.equal(report.status, 'passed'); assert.equal(report.checks[0].indexes, 2);
  assert.deepEqual((await qa.listCollections().toArray()).map(x => x.name), ['existing']);
  assert.equal((await qa.collection('existing').findOne({})).marker, 'preserve');
  await assert.rejects(restoreCheck(client.db('racetrack_production'), file), /exige una base/);
});

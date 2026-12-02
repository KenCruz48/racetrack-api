const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { MongoMemoryServer } = require('mongodb-memory-server');

async function main() {
  const mongo = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  const children = [];
  const checks = [];
  let proxy, active;
  async function launch(uri) {
    const child = spawn(process.execPath, [path.resolve('src/server.js')], { cwd: path.resolve('.'),
      env: { ...process.env, NODE_ENV: 'production', PORT: '0', MONGODB_URI: uri, MONGODB_DB: 'racetrack_qa_release', JWT_SECRET: crypto.randomBytes(48).toString('hex') }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    children.push(child);
    return new Promise((resolve, reject) => {
      let output = '';
      const timeout = setTimeout(() => { child.kill(); reject(new Error('Tiempo de arranque excedido.')); }, 25000);
      child.stdout.on('data', chunk => {
        output += chunk.toString();
        const port = output.match(/escuchando en el puerto (\d+)/)?.[1];
        if (port) { clearTimeout(timeout); resolve({ child, port: Number(port) }); }
      });
      child.stderr.resume();
      child.once('error', () => { clearTimeout(timeout); reject(new Error('No se pudo arrancar la versión candidata.')); });
      child.once('exit', code => { clearTimeout(timeout); resolve({ child, exitCode: code }); });
    });
  }
  const ready = async port => (await fetch(`http://127.0.0.1:${port}/ready`, { signal: AbortSignal.timeout(3000) })).status;
  try {
    const stable = await launch(mongo.getUri());
    if (!stable.port || await ready(stable.port) !== 200) throw new Error('La versión estable no está lista.');
    active = stable.port;
    proxy = http.createServer(async (req, res) => {
      try { const upstream = await fetch(`http://127.0.0.1:${active}/ready`, { signal: AbortSignal.timeout(2000) }); res.writeHead(upstream.status, { 'Content-Type': 'application/json' }); res.end(await upstream.text()); }
      catch { res.writeHead(503, { 'Content-Type': 'application/json' }); res.end('{"status":"unavailable"}'); }
    });
    proxy.listen(0, '127.0.0.1'); await once(proxy, 'listening');
    const publicReady = () => ready(proxy.address().port);
    const invalid = await launch('mongodb://127.0.0.1:1/?directConnection=true');
    if (invalid.port || invalid.exitCode === 0 || await publicReady() !== 200) throw new Error('La candidata inválida no fue aislada.');
    checks.push({ check: 'Candidata sin MongoDB rechazada; versión estable conserva tráfico', passed: true });
    const candidate = await launch(mongo.getUri());
    if (!candidate.port || await ready(candidate.port) !== 200) throw new Error('Candidata válida no disponible.');
    active = candidate.port;
    if (await publicReady() !== 200) throw new Error('Promoción local fallida.');
    checks.push({ check: 'Promoción solo después de readiness 200', passed: true });
    candidate.child.kill(); await once(candidate.child, 'exit');
    const detectedAt = new Date().toISOString();
    if (await publicReady() !== 503) throw new Error('No se detectó el fallo simulado.');
    active = stable.port;
    if (await publicReady() !== 200) throw new Error('Rollback local fallido.');
    const recoveredAt = new Date().toISOString();
    checks.push({ check: 'Fallo simulado detectado, reversión a estable y smoke posterior 200', passed: true });
    const report = { status: 'passed', checkedAt: recoveredAt, scope: 'Ensayo local aislado con dos procesos de la API y un proxy de prueba; no es un despliegue ni un incidente de Render', simulated: true,
      detectedAt, recoveredAt, recoveryMilliseconds: Date.parse(recoveredAt) - Date.parse(detectedAt), mttrProduction: null, checks };
    const output = path.resolve('evidence/generated/sprint4'); await fs.mkdir(output, { recursive: true });
    await fs.writeFile(path.join(output, 'release-rehearsal.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2));
  } finally {
    if (proxy) { proxy.closeAllConnections(); await new Promise(resolve => proxy.close(resolve)); }
    for (const child of children) if (child.exitCode === null && child.signalCode === null) { const stopped = once(child, 'exit'); child.kill(); await stopped; }
    await mongo.stop();
  }
}
if (require.main === module) main().catch(() => { console.error('No se completó el ensayo aislado de publicación/reversión.'); process.exitCode = 1; });

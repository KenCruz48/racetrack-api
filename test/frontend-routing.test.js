
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let server;
let baseURL;
let frontendDir;

const html = '<!DOCTYPE html><html><body><div id="root">RaceTrack SPA</div></body></html>';

// RACE-57: preparar un frontend aislado para las pruebas.
before(async () => {
  frontendDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'racetrack-frontend-')
  );

  fs.writeFileSync(
    path.join(frontendDir, 'index.html'),
    html,
    'utf8'
  );

  process.env.FRONTEND_TEST_DIR = frontendDir;

  const app = require('../src/app');

  await new Promise((resolve, reject) => {
    server = app.listen(0, '127.0.0.1', resolve);
    server.once('error', reject);
  });

  baseURL = `http://127.0.0.1:${server.address().port}`;
});

// Cerrar el servidor y eliminar los archivos temporales.
after(async () => {
  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close(error => {
          if (error) reject(error);
          else resolve();
        });
      });
    }
  } finally {
    delete process.env.FRONTEND_TEST_DIR;

    if (frontendDir) {
      fs.rmSync(frontendDir, {
        recursive: true,
        force: true,
      });
    }
  }
});

test('RACE-57: entrega el HTML del frontend', async () => {
  const response = await fetch(`${baseURL}/app/`, {
    headers: { Accept: 'text/html' },
  });

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.equal(await response.text(), html);
});

test('RACE-57: permite acceder directamente a la ruta de login', async () => {
  const response = await fetch(`${baseURL}/app/ingresar`, {
    headers: { Accept: 'text/html' },
  });

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.equal(await response.text(), html);
});

test('RACE-57: entrega el HTML para gestionar una ruta inexistente', async () => {
  const response = await fetch(`${baseURL}/app/prueba-inexistente`, {
    headers: { Accept: 'text/html' },
  });

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.equal(await response.text(), html);
});

test('RACE-57: conserva el error 404 de la API', async () => {
  const response = await fetch(
    `${baseURL}/api/v1/prueba-inexistente`
  );

  assert.equal(response.status, 404);

  const body = await response.json();

  assert.equal(body.status, 'error');
  assert.equal(body.message, 'Ruta no encontrada');
});

test('RACE-57: un archivo estatico inexistente no devuelve HTML', async () => {
  const response = await fetch(
    `${baseURL}/app/assets/inexistente.js`
  );

  assert.equal(response.status, 404);
  assert.match(
    response.headers.get('content-type'),
    /application\/json/
  );
});

test('RACE-57: una solicitud JSON no activa el fallback SPA', async () => {
  const response = await fetch(`${baseURL}/app/prueba-json`, {
    headers: { Accept: 'application/json' },
  });

  assert.equal(response.status, 404);
  assert.match(
    response.headers.get('content-type'),
    /application\/json/
  );
});

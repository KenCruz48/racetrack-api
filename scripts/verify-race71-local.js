/**
 * RACE-71 - Validación LOCAL de la integración React + Express y de la accesibilidad.
 *
 *   node scripts/verify-race71-local.js
 *
 * Reproduce la separación de Render: el frontend compilado y la API están en
 * orígenes distintos, y el frontend usa la CSP declarada en render.yaml.
 *   :4173 frontend compilado   :3201 pasarela   :3200 API (demo-roles-local.js)
 * La pasarela reenvía todo a la API real y solo altera la respuesta cuando un
 * caso de error lo pide (502, 500, 422 y corte de conexión).
 *
 * Solo usa la base en memoria y las cuentas ficticias de demo-roles-local.js.
 * Cloudinary está SIMULADO. No contacta Render, Atlas ni Cloudinary.
 *
 * Variables opcionales:
 *   RACE71_DIST  carpeta de una compilación ya hecha (comparar "antes" y "después")
 *   RACE71_OUT   carpeta de salida (por defecto evidence/generated/RACE-71/local)
 */
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const { Builder, By, Key, Select, until } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');

const root = path.resolve(__dirname, '..');
const out = path.resolve(process.env.RACE71_OUT || path.join(root, 'evidence/generated/RACE-71/local'));
const WEB = 'http://localhost:4173';
const GATE = 'http://localhost:3201';
const API = 'http://localhost:3200';
const WAIT = 15000;
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'race71-'));

if (fs.existsSync(out)) throw new Error(`Ya existe ${out}. Muévela antes de repetir para no sobrescribir evidencias.`);
fs.mkdirSync(out, { recursive: true });

/* ---------- Servidores ---------- */

function buildFrontend() {
  if (process.env.RACE71_DIST) return path.resolve(process.env.RACE71_DIST);
  const dist = path.join(temp, 'dist');
  const vite = path.join(root, 'frontend/node_modules/vite/bin/vite.js');
  const build = spawnSync(process.execPath, [vite, 'build', '--outDir', dist, '--emptyOutDir'], {
    cwd: path.join(root, 'frontend'), encoding: 'utf8',
    env: { ...process.env, VITE_BASE_PATH: '/', VITE_API_URL: `${GATE}/api/v1` },
  });
  if (build.status !== 0) throw new Error(`No compiló el frontend: ${build.stderr}`);
  return dist;
}

function serveFrontend(dist) {
  // CSP real del Static Site; solo cambian los orígenes locales.
  const csp = /Content-Security-Policy\s+value: "([^"]+)"/.exec(fs.readFileSync(path.join(root, 'render.yaml'), 'utf8'))[1]
    .replace('https://racetrack-api-e832.onrender.com', GATE)
    .replace('https://res.cloudinary.com', API);
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  return http.createServer((req, res) => {
    let file = path.join(dist, path.normalize(new URL(req.url, WEB).pathname));
    if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html');
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Security-Policy': csp, 'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(file).pipe(res);
  }).listen(4173);
}

// null: respuesta real. { match, status, type, body } o { match, drop: true }.
let fault = null;
const requests = [];
function serveGateway() {
  return http.createServer((req, res) => {
    if (fault && req.method !== 'OPTIONS' && req.url.includes(fault.match)) {
      if (fault.drop) return req.socket.destroy();
      res.writeHead(fault.status, { 'Content-Type': fault.type, 'Access-Control-Allow-Origin': WEB });
      return res.end(fault.body);
    }
    const upstream = http.request(`${API}${req.url}`, { method: req.method, headers: { ...req.headers, host: 'localhost:3200' } }, (answer) => {
      // Solo método, ruta y estado: nunca cabeceras ni cuerpos.
      if (req.method !== 'OPTIONS') requests.push(`${req.method} ${req.url.replace(/\?.*/, '').replace(/[a-f0-9]{24}/g, ':id')} ${answer.statusCode}`);
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    upstream.on('error', () => res.destroy());
    req.pipe(upstream);
  }).listen(3201);
}

async function startApi() {
  const child = spawn(process.execPath, [path.join(root, 'scripts/demo-roles-local.js')], {
    cwd: root, env: { ...process.env, DEMO_STATIC_ORIGIN: WEB }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (chunk) => { log += chunk; });
  child.stderr.on('data', (chunk) => { log += chunk; });
  for (let attempt = 0; attempt < 120; attempt++) {
    if (child.exitCode !== null) throw new Error(`La demo terminó: ${log}`);
    const ready = log.includes('DEMO RACE-66') && await fetch(`${API}/ready`).then((r) => r.ok).catch(() => false);
    if (ready) return child;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('La demo no inició en 60 s.');
}

/* ---------- Registro de resultados ---------- */

const results = [];
let driver;

async function check(id, name, steps) {
  const record = { id, name, result: 'aprobado', observed: [], evidence: [], requests: [], startedAt: new Date().toISOString() };
  const from = requests.length;
  const note = (value) => record.observed.push(String(value));
  const shot = async (label) => {
    const file = `${id}-${record.evidence.length + 1}-${label}.png`;
    fs.writeFileSync(path.join(out, file), await driver.takeScreenshot(), 'base64');
    record.evidence.push(file);
  };
  try {
    await steps({ note, shot });
  } catch (error) {
    record.result = 'fallido';
    record.error = String(error.message).split('\n').filter(Boolean).slice(0, 3).join(' | ');
    await shot('fallo').catch(() => {});
  }
  fault = null;
  record.url = await driver.getCurrentUrl().catch(() => null);
  record.requests = [...new Set(requests.slice(from))];
  record.finishedAt = new Date().toISOString();
  results.push(record);
  console.log(`${record.result === 'aprobado' ? 'OK      ' : 'FALLIDO '} ${id} ${name}${record.error ? `\n          ${record.error}` : ''}`);
}

/* ---------- Ayudas de navegador ---------- */

const js = (code, ...args) => driver.executeScript(code, ...args);
const open = (route) => driver.get(`${WEB}${route}`);
const css = async (selector) => {
  const element = await driver.wait(until.elementLocated(By.css(selector)), WAIT, `No apareció ${selector}`);
  return driver.wait(until.elementIsVisible(element), WAIT, `No es visible ${selector}`);
};
const click = async (selector) => {
  const element = await css(selector);
  await driver.wait(until.elementIsEnabled(element), WAIT, `Deshabilitado: ${selector}`);
  await js('arguments[0].scrollIntoView({block:"center"})', element);
  await element.click();
};
const type = async (selector, value) => {
  const element = await css(selector);
  await element.sendKeys(Key.chord(Key.CONTROL, 'a'), Key.BACK_SPACE, value);
};
const seeText = (selector, expected) => driver.wait(async () => {
  const texts = await js('return [...document.querySelectorAll(arguments[0])].map(e => e.textContent.trim())', selector);
  return texts.find((text) => text.includes(expected));
}, WAIT, `No apareció "${expected}" en ${selector}`);
const heading = (value) => seeText('h1', value);
const route = async () => new URL(await driver.getCurrentUrl()).pathname;
const atRoute = (value) => driver.wait(async () => (await route()) === value, WAIT, `No llegó a ${value}`);
const focused = () => js('const e = document.activeElement; return e.id || e.getAttribute("aria-label") || e.textContent.trim().slice(0, 40) || e.tagName');
const choose = async (selector, label) => {
  const element = await css(selector);
  await driver.wait(async () => js('return [...arguments[0].options].some(o => o.text.startsWith(arguments[1]))', element, label), WAIT, `Sin opción ${label}`);
  const text = await js('return [...arguments[0].options].find(o => o.text.startsWith(arguments[1])).text', element, label);
  await new Select(element).selectByVisibleText(text);
};
const menu = () => js('return [...document.querySelectorAll("#main-menu a, #main-menu button")].map(e => e.innerText.trim().split("\\n").pop())');
const signOut = async () => {
  await open('/');
  await js('sessionStorage.clear()');
  await driver.navigate().refresh();
  await heading('Carreras');
};
const submitLogin = async ({ email, password }) => {
  await type('#email', email);
  await type('#password', password);
  await click('#login');
};
const signIn = async (account, home) => {
  await signOut();
  await open('/ingresar');
  await submitLogin(account);
  await atRoute(home);
};
const viewport = (width, height) => (width
  ? driver.sendDevToolsCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true })
  : driver.sendDevToolsCommand('Emulation.clearDeviceMetricsOverride', {}));

// Contraste WCAG 2.1 AA del texto visible (se excluyen controles deshabilitados).
const CONTRAST = `
  const parse = c => (c.match(/[\\d.]+/g) || []).map(Number);
  const lum = c => { const [r,g,b] = c.map(v => { v /= 255; return v <= .03928 ? v/12.92 : ((v+.055)/1.055)**2.4 }); return .2126*r+.7152*g+.0722*b };
  const background = e => { for (; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.length === 3 || c[3] === 1) return c.slice(0,3) } return [255,255,255] };
  const bad = [], walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let total = 0, min = 21;
  while (walker.nextNode()) {
    const e = walker.currentNode.parentElement;
    if (!walker.currentNode.textContent.trim() || e.closest(':disabled, .visually-hidden') || !e.getClientRects().length) continue;
    const s = getComputedStyle(e), a = lum(parse(s.color).slice(0,3)), b = lum(background(e));
    const ratio = (Math.max(a,b)+.05)/(Math.min(a,b)+.05), size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.66 && s.fontWeight >= 700);
    total++; min = Math.min(min, ratio);
    if (ratio < (large ? 3 : 4.5)) bad.push(e.textContent.trim().slice(0,30) + ' ' + ratio.toFixed(2));
  }
  return { total, min: Number(min.toFixed(2)), bad }`;

// Elementos que se salen del ancho visible y no están en una zona desplazable.
const OVERFLOW = `
  const width = document.documentElement.clientWidth;
  return [...document.querySelectorAll('main *, header *, .modal *')].filter(e => e.getClientRects().length
    && !e.closest('.table-scroll, .visually-hidden, .skip-link') && e.getBoundingClientRect().right > width + 1)
    .map(e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + ' ' + Math.round(e.getBoundingClientRect().right) + '>' + width).slice(0, 5)`;

async function unnamed() {
  const missing = [];
  for (const element of await driver.findElements(By.css('a[href], button, input, select, textarea, [role=img], [role=dialog], img:not([alt=""])'))) {
    if (!(await element.isDisplayed())) continue;
    if (!(await element.getAccessibleName())) missing.push(await js('return arguments[0].outerHTML.slice(0, 90)', element));
  }
  return missing;
}

/* ---------- Casos ---------- */

async function flows(accounts, files) {
  const { corredor, organizador } = accounts;
  const suffix = crypto.randomBytes(3).toString('hex');
  const rita = { name: `Rita Prueba ${suffix}`, email: `rita.${suffix}@racetrack.demo.invalid`, password: crypto.randomBytes(9).toString('base64url') };
  const eventName = `Carrera integración ${suffix}`;
  const categoryName = `Categoría ${suffix}`;

  const register = async (data) => {
    await open('/registro');
    await type('#register-name', data.name);
    await type('#register-email', data.email);
    await type('#register-password', data.password);
    await type('#register-confirmation', data.password);
    await click('form button[type=submit]');
  };

  await check('F01', 'Registro de usuario', async ({ note, shot }) => {
    await register(rita);
    await atRoute('/ingresar');
    note(await seeText('[role=status]', 'Cuenta creada correctamente'));
    await shot('registro-correcto');
    await register(rita);
    note(`Correo repetido: ${await seeText('[role=alert]', 'Ya existe un usuario con ese correo')}`);
    await shot('correo-repetido');
  });

  await check('F02', 'Inicio de sesión', async ({ note, shot }) => {
    await open('/ingresar');
    await submitLogin({ email: rita.email, password: 'clave-incorrecta' });
    note(`Clave incorrecta: ${await seeText('[role=alert]', 'Credenciales')}`);
    await shot('credenciales-rechazadas');
    await submitLogin(rita);
    await atRoute('/mi-cuenta');
    await seeText('#account-name', rita.name);
    await driver.navigate().refresh();
    note(`Sesión restaurada al recargar: ${await seeText('#account-name', rita.name)}`);
    await shot('sesion-iniciada');
  });

  await check('F03', 'Consulta de perfil', async ({ note, shot }) => {
    await open('/mi-perfil');
    await heading('Mi perfil');
    assert.equal(await (await css('#profile-name')).getAttribute('value'), rita.name);
    assert.equal(await (await css('#profile-email')).getAttribute('value'), rita.email);
    note('Nombre y correo coinciden con los registrados.');
    await shot('perfil');
  });

  await check('F04', 'Edición de perfil', async ({ note, shot }) => {
    await open('/mi-perfil');
    await type('#profile-name', 'A');
    await click('#profile-save');
    note(`Nombre corto: ${await seeText('#profile-error', 'entre 2 y 100')}`);
    rita.name = `Rita Editada ${suffix}`;
    await type('#profile-name', rita.name);
    await click('#profile-save');
    note(await seeText('[role=status]', 'Perfil actualizado correctamente'));
    await driver.navigate().refresh();
    assert.equal(await (await css('#profile-name')).getAttribute('value'), rita.name);
    note('El nombre nuevo persiste al recargar.');
    await shot('perfil-editado');
  });

  await check('F05', 'Avatar (Cloudinary simulado)', async ({ note, shot }) => {
    await open('/mi-perfil');
    await (await css('#avatar-file')).sendKeys(files.text);
    note(`Archivo de texto: ${await seeText('#avatar-error', 'Formato no permitido')}`);
    await (await css('#avatar-file')).sendKeys(files.fake);
    note(`Texto renombrado a .png: ${await seeText('#avatar-error', 'No pudimos leer la imagen')}`);
    await (await css('#avatar-file')).sendKeys(files.image);
    await css('#avatar-preview');
    await shot('vista-previa');
    await click('#avatar-save');
    note(await seeText('#avatar-status', 'Fotografía actualizada'));
    await driver.navigate().refresh();
    await driver.wait(async () => js('const i = document.querySelector("img.avatar-large"); return i && i.complete && i.naturalWidth > 0'), WAIT, 'La imagen guardada no cargó');
    note('La URL persiste y la imagen carga al recargar, con la CSP del Static Site.');
    await shot('avatar-persistente');
  });

  await check('F06', 'Navegación por rol', async ({ note, shot }) => {
    const runner = await menu();
    assert(runner.includes('Mis inscripciones') && !runner.includes('Panel de organización'), runner.join());
    note(`Corredor: ${runner.join(' · ')}`);
    await signOut();
    const visitor = await menu();
    assert(visitor.includes('Registrarse') && !visitor.includes('Mi perfil'), visitor.join());
    note(`Visitante: ${visitor.join(' · ')}`);
    await signIn(organizador, '/organizacion');
    const organizer = await menu();
    assert(organizer.includes('Panel de organización') && !organizer.includes('Mis inscripciones'), organizer.join());
    note(`Organizador: ${organizer.join(' · ')}`);
    await shot('menu-organizador');
    await open('/');
    await css('.event');
    const links = await js('return [...document.querySelectorAll(".event a")].map(e => e.textContent)');
    await shot('catalogo-organizador');
    assert(!links.includes('Inscribirme'), 'El catálogo ofrece "Inscribirme" al organizador, pero su rol no puede abrir esa página');
  });

  await check('F07', 'Rutas protegidas', async ({ note, shot }) => {
    await signOut();
    for (const target of ['/mi-cuenta', '/mi-perfil', '/organizacion']) {
      await open(target);
      await atRoute('/ingresar');
    }
    note('Sin sesión, las tres rutas privadas llevan a /ingresar.');
    await open('/mi-perfil');
    await atRoute('/ingresar');
    await submitLogin(corredor);
    await atRoute('/mi-perfil');
    note('Tras ingresar vuelve a la ruta pedida.');
    await open('/organizacion');
    await heading('Acceso no autorizado');
    await shot('acceso-denegado');
    const statuses = await js(`const h = { Authorization: 'Bearer ' + sessionStorage.getItem('racetrack.jwt') };
      return Promise.all(['/users', '/events/mine'].map(p => fetch('${GATE}/api/v1' + p, { headers: h }).then(r => r.status)))`);
    assert.deepEqual(statuses, [403, 403]);
    note('El backend también responde 403 a esas consultas con el token del corredor.');
    await open('/mi-cuenta?evento=');
    await heading('Mi cuenta');
  });

  await check('F08', 'AdminDashboard', async ({ note, shot }) => {
    await signIn(organizador, '/organizacion');
    await seeText('#organizer-events', 'Circuito Nocturno 5K');
    await css('#admin-categories');
    await css('#admin-users');
    note(`Resumen: ${(await js('return [...document.querySelectorAll("#organizer-summary .stat")].map(e => e.innerText.replace("\\n", " ")).join(" · ")'))}`);
    await shot('panel');
  });

  await check('F09', 'Gestión deportiva', async ({ note, shot }) => {
    await click('#category-create');
    await type('#category-name', categoryName);
    await click('#category-save');
    note(await seeText('#categories-status', 'creada'));

    await click('#event-create');
    await type('#event-name', eventName);
    await js(`const e = document.getElementById('event-date'), d = new Date(Date.now() + 30 * 864e5);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, d.toISOString().slice(0, 16)); e.dispatchEvent(new Event('input', { bubbles: true }))`);
    await type('#event-location', 'Parque de pruebas');
    await type('#event-distance', '10');
    await type('#event-capacity', '25');
    await click('#event-save');
    note(await seeText('#events-status', 'creada y publicada'));
    await click(`button[aria-label="Editar ${eventName}"]`);
    await type('#event-capacity', '30');
    await click('#event-save');
    note(await seeText('#events-status', 'guardados'));
    await driver.navigate().refresh();
    await seeText(`#organizer-events`, eventName);
    await seeText('#organizer-events tr', '0 / 30');
    note('La carrera y su cupo nuevo persisten al recargar.');
    await shot('carrera-creada-y-editada');

    await signIn(rita, '/mi-cuenta');
    await choose('#event', eventName);
    await choose('#category', categoryName);
    await click('#join');
    note(await seeText('[role=status]', 'Inscripción confirmada'));
    await shot('inscripcion');
    await click('#join');
    note(`Inscripción repetida: ${await seeText('[role=alert]', 'inscripcion activa')}`);

    await signIn(organizador, '/organizacion');
    await seeText('#organizer-events', eventName);
    await click(`button[aria-label="Participantes de ${eventName}"]`);
    await click(`button[aria-label="Registrar tiempo de ${rita.name}"]`);
    await type('#result-minutes', '48');
    await type('#result-seconds', '12.5');
    await click('#result-save');
    note(await seeText('#results-status', '0:48:12.500'));
    await shot('tiempo-registrado');
    const id = await js('return document.querySelector("#results-event").value');
    await open(`/clasificacion/${id}`);
    note(`Clasificación pública: ${await seeText('tbody tr', rita.name)}`);
    await shot('clasificacion');

    await open('/organizacion');
    await click(`button[aria-label="Desactivar ${categoryName}"]`);
    await click('#category-deactivate-dialog [data-confirm]');
    note(await seeText('#categories-status', 'inactiva'));
    await click(`button[aria-label="Cancelar ${eventName}"]`);
    await shot('confirmar-cancelacion');
    await click('#event-cancel-dialog [data-confirm]');
    note(await seeText('#events-status', 'cancelada'));
    await open('/');
    await css('.event');
    assert(!(await js('return document.querySelector("main").textContent')).includes(eventName));
    note('La carrera cancelada ya no aparece en el catálogo.');
  });

  const changeRole = async (value) => {
    await open('/organizacion');
    await css('#admin-users');
    await type('#user-search', rita.email);
    await click('#user-search-submit');
    await seeText('#users-count', '1 usuario');
    await click(`button[aria-label="Editar usuario ${rita.name}"]`);
    await new Select(await css('#user-role')).selectByValue(value);
    await click('#user-save');
    await css('#user-role-dialog');
  };

  await check('F10', 'Administración de usuarios y roles', async ({ note, shot }) => {
    await changeRole('organizador');
    await shot('confirmar-cambio-de-rol');
    await click('#user-role-confirm');
    note(await seeText('#users-status', 'Organizador'));
    await shot('rol-cambiado');
    await signIn(rita, '/organizacion');
    note('La persona promovida entra directamente al panel de organización.');
    await signIn(organizador, '/organizacion');
    await changeRole('corredor');
    await click('#user-role-confirm');
    note(await seeText('#users-status', 'Corredor'));
  });

  // No es un defecto de integración: falta un endpoint para listar las propias inscripciones.
  let limited = false;
  await check('L01', 'Limitación: cancelar una inscripción desde otra sesión', async ({ note, shot }) => {
    const race = 'Circuito Nocturno 5K';
    await signIn(corredor, '/mi-cuenta');
    await choose('#event', race);
    await choose('#category', 'Abierta Demo');
    await click('#join');
    await seeText('[role=status]', 'Inscripción confirmada');
    assert(await js('return Boolean(document.getElementById("cancel"))'));
    await signIn(corredor, '/mi-cuenta');
    await choose('#event', race);
    const kept = await js('return Boolean(document.getElementById("cancel"))');
    note(`Al volver a ingresar ${kept ? 'sí' : 'no'} se ofrece «Cancelar inscripción».`);
    await shot('sin-boton-cancelar');
    if (!kept) limited = true;
  });
  if (limited) results.at(-1).result = 'limitación';

  return { rita, changeRole };
}

async function accessibility({ organizador }, { rita, changeRole }) {
  const pages = [['/', 'Carreras'], ['/ingresar', 'Iniciar sesión'], ['/registro', 'Crear cuenta'], ['/mi-perfil', 'Mi perfil'], ['/organizacion', 'Panel de organización']];
  const visit = async ([target, title]) => {
    await open(target);
    await heading(title);
    if (target === '/organizacion') { await css('#admin-users'); await css('#organizer-events'); await css('#admin-categories'); }
    if (target === '/') await css('.event');
  };
  // Público primero y después las páginas con sesión de organizador.
  const everyPage = async (action) => {
    for (const page of pages.slice(0, 3)) { await visit(page); await action(page[0]); }
    await js('sessionStorage.setItem("racetrack.jwt", arguments[0])', token);
    for (const page of pages.slice(3)) { await visit(page); await action(page[0]); }
    await js('sessionStorage.clear()');
  };
  await signIn(organizador, '/organizacion');
  const token = await js('return sessionStorage.getItem("racetrack.jwt")');
  await js('sessionStorage.clear()');

  await check('A01', 'Nombre accesible en enlaces, botones, campos e imágenes', async ({ note }) => {
    const missing = [];
    await everyPage(async (page) => { for (const item of await unnamed()) missing.push(`${page}: ${item}`); });
    assert.deepEqual(missing, []);
    note(`Sin elementos anónimos en ${pages.length} páginas.`);
  });

  await check('A02', 'Estructura: idioma, un h1 por página e identificadores únicos', async ({ note }) => {
    await everyPage(async (page) => {
      const state = await js('const ids = [...document.querySelectorAll("[id]")].map(e => e.id); return { lang: document.documentElement.lang, h1: document.querySelectorAll("h1").length, main: document.querySelectorAll("main").length, repeated: ids.filter((id, i) => ids.indexOf(id) !== i) }');
      assert.deepEqual(state, { lang: 'es', h1: 1, main: 1, repeated: [] }, page);
    });
    note('lang="es", un main y un h1 por página, sin id repetidos.');
  });

  await check('A03', 'Contraste de texto AA (4,5:1 o 3:1 en texto grande)', async ({ note }) => {
    const bad = [];
    await everyPage(async (page) => {
      const { total, min, bad: low } = await js(CONTRAST);
      note(`${page}: ${total} textos, mínimo ${min}:1`);
      low.forEach((item) => bad.push(`${page}: ${item}`));
    });
    assert.deepEqual(bad, []);
  });

  await check('A04', 'Enlace para saltar al contenido', async ({ note, shot }) => {
    await open('/');
    await css('.event');
    await driver.actions().sendKeys(Key.TAB).perform();
    const first = await focused();
    await shot('primer-tab');
    assert.equal(first, 'Saltar al contenido');
    await driver.actions().sendKeys(Key.ENTER).perform();
    assert.equal(await js('return document.activeElement.tagName'), 'MAIN');
    note('El primer Tab muestra el enlace y Enter lleva el foco al contenido.');
  });

  await check('A05', 'Título y foco al cambiar de página', async ({ note }) => {
    const titles = new Set();
    await open('/');
    await css('.event');
    titles.add(await driver.getTitle());
    for (const [label, title] of [['Iniciar sesión', 'Iniciar sesión'], ['Registrarse', 'Crear cuenta']]) {
      await driver.findElement(By.linkText(label)).click();
      await heading(title);
      titles.add(await driver.getTitle());
      assert.equal(await js('return document.activeElement.tagName'), 'MAIN', 'El foco se queda en el menú al cambiar de página');
    }
    assert.equal(titles.size, 3, `Títulos repetidos: ${[...titles].join(' / ')}`);
    note([...titles].join(' · '));
  });

  await check('A06', 'Orden de tabulación y foco visible en el registro', async ({ note, shot }) => {
    await open('/registro');
    await (await css('#register-name')).click();
    const order = [];
    for (let i = 0; i < 5; i++) {
      order.push(await focused());
      const outline = await js('return getComputedStyle(document.activeElement).outlineStyle');
      assert.notEqual(outline, 'none', `Sin foco visible en ${order.at(-1)}`);
      if (i < 4) await driver.actions().sendKeys(Key.TAB).perform();
    }
    assert.deepEqual(order, ['register-name', 'register-email', 'register-password', 'register-confirmation', 'Crear cuenta']);
    note(order.join(' > '));
    await shot('foco-visible');
  });

  await check('A07', 'Errores del registro asociados a su campo', async ({ note, shot }) => {
    await open('/registro');
    await type('#register-name', 'Ana Prueba');
    await type('#register-email', 'ana@racetrack.demo.invalid');
    await type('#register-password', 'clave-segura-1');
    await type('#register-confirmation', 'clave-distinta-1');
    await click('form button[type=submit]');
    await seeText('[role=alert]', 'no coinciden');
    const state = await js('const e = document.getElementById("register-confirmation"); return { invalid: e.getAttribute("aria-invalid"), text: (e.getAttribute("aria-describedby") || "").split(" ").map(id => document.getElementById(id)?.textContent || "").join(" ").trim(), focus: document.activeElement.id }');
    await shot('error-asociado');
    assert.equal(state.invalid, 'true', 'El campo con error no está marcado como inválido');
    assert.match(state.text, /no coinciden/);
    assert.equal(state.focus, 'register-confirmation');
    note('aria-invalid, aria-describedby y foco en el campo que hay que corregir.');
  });

  await check('A08', 'Error del inicio de sesión asociado a los campos', async ({ note }) => {
    await open('/ingresar');
    await submitLogin({ email: rita.email, password: 'clave-incorrecta' });
    await seeText('[role=alert]', 'Credenciales');
    const described = await js('return ["email", "password"].map(id => { const e = document.getElementById(id); return document.getElementById(e.getAttribute("aria-describedby"))?.textContent || "" })');
    assert(described.every((text) => text.includes('Credenciales')), 'El error no está asociado a los campos');
    note('Ambos campos describen el error.');
  });

  await check('A09', 'Modal: el foco va al primer campo inválido', async ({ note, shot }) => {
    await js('sessionStorage.setItem("racetrack.jwt", arguments[0])', token);
    await open('/organizacion');
    await click('#event-create');
    await type('#event-name', 'Carrera válida');
    await click('#event-save');
    await css('#event-date-error');
    await driver.sleep(150);
    const current = await focused();
    await shot('campo-invalido');
    assert.equal(current, 'event-date');
    note('Con el nombre correcto y lo demás vacío, el foco pasa a la fecha.');
  });

  await check('A10', 'Modal: tras un error del servidor el teclado sigue dentro y Escape cierra', async ({ note, shot }) => {
    await open('/organizacion');
    await click('#category-create');
    await type('#category-name', 'Abierta Demo');
    await (await css('#category-save')).sendKeys(Key.ENTER);
    note(await seeText('#category-form-error', 'Ya existe una categoría'));
    await driver.sleep(150);
    await shot('conflicto-409');
    assert(await js('return document.querySelector("#category-modal").contains(document.activeElement)'), 'El foco salió del modal después del error');
    await driver.actions().sendKeys(Key.ESCAPE).perform();
    await driver.wait(async () => !(await js('return Boolean(document.querySelector("#category-modal"))')), 3000, 'Escape no cierra el modal');
    assert.equal(await focused(), 'category-create');
    note('Escape cierra y el foco vuelve a «Nueva categoría».');
  });

  await check('A11', 'Cambio de rol: el foco entra en la confirmación', async ({ note }) => {
    await changeRole('organizador');
    await driver.sleep(150);
    assert(await js('return document.querySelector("#user-role-dialog").contains(document.activeElement)'), 'El foco no entra en la confirmación');
    assert.equal(await focused(), 'Volver');
    await driver.actions().sendKeys(Key.ESCAPE).perform();
    await driver.wait(async () => !(await js('return Boolean(document.querySelector("#user-role-dialog"))')), 3000, 'Escape no cierra la confirmación');
    note('El foco empieza en «Volver» y Escape cierra sin cambiar el rol.');
    await js('sessionStorage.clear()');
  });

  await check('A12', 'Móvil de 320 px: sin contenido cortado', async ({ note, shot }) => {
    const cut = [];
    await js('sessionStorage.clear()');
    await viewport(320, 640);
    try {
      await everyPage(async (page) => {
        for (const item of await js(OVERFLOW)) cut.push(`${page}: ${item}`);
        await shot(page === '/' ? 'carreras' : page.slice(1));
      });
    } finally { await viewport(); }
    assert.deepEqual(cut, []);
    note('Ningún elemento se sale del ancho; las tablas anchas se desplazan dentro de su zona.');
  });

  await check('A13', 'Móvil: menú con teclado', async ({ note, shot }) => {
    await viewport(320, 640);
    try {
      await open('/');
      await css('.event');
      const toggle = await css('.menu-toggle');
      await toggle.sendKeys(Key.ENTER);
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
      await shot('menu-abierto');
      await driver.actions().sendKeys(Key.ESCAPE).perform();
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
      note('Enter abre, Escape cierra y aria-expanded cambia.');
    } finally { await viewport(); }
  });
}

async function errors({ corredor }) {
  await js('sessionStorage.clear()');
  const html = { type: 'text/html', body: '<html><body><h1>Bad gateway</h1><p>upstream 10.0.0.7</p></body></html>' };
  const catalogError = async (next, note, shot) => {
    fault = { match: '/events', ...next };
    await open('/');
    const message = await seeText('[role=alert]', ' ');
    note(message);
    await shot('mensaje');
    return message;
  };

  await check('E01', 'Conexión cortada', async ({ note, shot }) => {
    assert.match(await catalogError({ drop: true }, note, shot), /No pudimos conectar/);
    fault = null;
    await click('[role=alert] button');
    await css('.event');
    note('Reintentar recupera el catálogo.');
  });
  await check('E02', '502 sin JSON (página de la plataforma)', async ({ note, shot }) => {
    const message = await catalogError({ status: 502, ...html }, note, shot);
    assert.match(message, /servidor no está disponible/, 'Un 502 se presenta como falta de conexión');
    assert.doesNotMatch(message, /10\.0\.0\.7|gateway/i);
  });
  await check('E03', '500 de la API', async ({ note, shot }) => {
    assert.match(await catalogError({ status: 500, type: 'application/json', body: '{"status":"error","message":"Error interno del servidor"}' }, note, shot), /Error interno del servidor/);
  });
  await check('E04', '422 sin JSON', async ({ note, shot }) => {
    assert.match(await catalogError({ status: 422, ...html }, note, shot), /Revisa los datos/, 'Un 422 se presenta como falta de conexión');
  });
  await check('E05', '404: clasificación inexistente y ruta desconocida', async ({ note, shot }) => {
    await open('/clasificacion/ffffffffffffffffffffffff');
    note(await seeText('[role=alert]', 'no encontrado'));
    await shot('clasificacion-inexistente');
    await open('/no-existe');
    note(await heading('Página no encontrada'));
  });
  await check('E06', '400: identificador inválido', async ({ note, shot }) => {
    await open('/clasificacion/abc');
    note(await seeText('[role=alert]', 'ID de evento'));
    await shot('identificador-invalido');
  });
  await check('E07', '401: sesión rechazada mientras se usa la página', async ({ note, shot }) => {
    await signIn(corredor, '/mi-cuenta');
    await open('/mi-perfil');
    await type('#profile-name', 'Nombre Nuevo');
    await js('sessionStorage.setItem("racetrack.jwt", sessionStorage.getItem("racetrack.jwt").slice(0, -4) + "AAAA")');
    await click('#profile-save');
    await atRoute('/ingresar');
    note(await seeText('#session-expired', 'Tu sesión expiró'));
    assert.equal(await js('return sessionStorage.getItem("racetrack.jwt")'), null);
    await shot('sesion-expirada');
  });
  await check('E08', 'Botón Atrás después de cerrar sesión', async ({ note, shot }) => {
    await signIn(corredor, '/mi-cuenta');
    await open('/mi-perfil');
    await heading('Mi perfil');
    await open('/');
    await css('.event');
    await driver.findElement(By.xpath('//button[normalize-space()="Cerrar sesión"]')).click();
    await driver.findElement(By.linkText('Iniciar sesión'));
    await driver.navigate().back();
    await driver.sleep(1500);
    const visible = await js('return document.getElementById("profile-email")?.value || ""');
    await shot('despues-de-atras');
    assert.equal(visible, '', 'El navegador vuelve a mostrar el perfil de la sesión cerrada');
    note(`Ruta final: ${await route()}`);
  });
  await check('E09', '429 real: demasiados intentos de ingreso', async ({ note, shot }) => {
    await signOut();
    let message = '';
    await open('/ingresar');
    for (let i = 0; i < 25 && !message.includes('Demasiados'); i++) {
      await submitLogin({ email: 'nadie@racetrack.demo.invalid', password: 'clave-incorrecta' });
      await driver.wait(async () => js('return !document.getElementById("login").disabled'), WAIT);
      message = await seeText('[role=alert]', ' ');
    }
    assert.match(message, /Demasiados intentos/);
    note(message);
    await shot('limite-de-intentos');
  });
}

async function main() {
  const dist = buildFrontend();
  const servers = [serveFrontend(dist), serveGateway()];
  let api;
  try {
    api = await startApi();
    const { accounts } = JSON.parse(fs.readFileSync(path.join(root, 'evidence/private/race66-demo-accounts.json'), 'utf8'));
    const files = { text: path.join(temp, 'nota.txt'), fake: path.join(temp, 'falsa.png'), image: path.join(temp, 'foto.png') };
    fs.writeFileSync(files.text, 'texto');
    fs.writeFileSync(files.fake, 'esto no es una imagen');
    await sharp({ create: { width: 320, height: 240, channels: 3, background: '#2f7a4d' } }).png().toFile(files.image);

    driver = await new Builder().forBrowser('chrome')
      .setChromeOptions(new chrome.Options().addArguments('--headless=new', '--window-size=1280,900', '--lang=es-CO')).build();
    const context = await flows(accounts, files);
    await accessibility(accounts, context);
    await errors(accounts);
    const capabilities = await driver.getCapabilities();
    const passed = results.filter((item) => item.result === 'aprobado').length;
    const failed = results.filter((item) => item.result === 'fallido').length;
    const report = {
      ticket: 'RACE-71', environment: 'Local: frontend :4173, API :3200 (pasarela :3201), MongoDB en memoria, Cloudinary simulado',
      date: new Date().toISOString(), browser: `${capabilities.getBrowserName()} ${capabilities.getBrowserVersion()}`, node: process.version,
      total: results.length, passed, failed, limitations: results.length - passed - failed, results: [...results],
    };
    fs.writeFileSync(path.join(out, 'resultados.json'), JSON.stringify(report, null, 2));
    console.log(`\n${passed} aprobados, ${failed} fallidos, ${results.length - passed - failed} limitación. Evidencias: ${out}`);
    if (failed) process.exitCode = 1;
  } finally {
    await driver?.quit();
    servers.forEach((server) => { server.closeAllConnections(); server.close(); });
    api?.kill();
    fs.rmSync(path.join(root, 'evidence/private/race66-demo-accounts.json'), { force: true });
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

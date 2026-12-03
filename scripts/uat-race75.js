/**
 * RACE-75 - Ejecución asistida de casos UAT con capturas por ID.
 *
 *   node scripts/uat-race75.js produccion   Solo casos sin cuenta: no crea ni cambia datos.
 *   node scripts/uat-race75.js local        Requiere `npm run demo:local` en otra terminal.
 *
 * La ejecución local es una comprobación previa: no aprueba casos de la matriz.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Builder, By, Select, logging, until } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');

const root = path.resolve(__dirname, '..');
const mode = process.argv[2];
const TARGETS = {
  produccion: [
    { key: 'app', base: 'https://racetrack-api-e832.onrender.com/app' },
    { key: 'web', base: 'https://racetrack-web.onrender.com' },
  ],
  local: [{ key: 'local', base: 'http://localhost:3000/app' }],
};
if (!TARGETS[mode]) throw new Error('Usa: node scripts/uat-race75.js produccion|local');

// El segundo argumento permite guardar otra ejecución sin mover la anterior.
const folderName = process.argv[3] || mode;
if (!/^[\w.-]+$/.test(folderName)) throw new Error('Nombre de carpeta no válido.');
const output = path.join(root, 'evidence/sprint4/RACE-75', folderName);
if (fs.existsSync(output)) throw new Error(`Ya existe ${output}. Muévelo antes de repetir para no sobrescribir evidencias.`);

const EVENT = 'Circuito universitario 5K · Inscripciones';
const RESULTS = 'Encuentro universitario 5K · Resultados';
const CATEGORY = 'Abierta Demo';
const WAIT = 60000;
const results = [];

async function newDriver() {
  const options = new chrome.Options().addArguments('--headless=new', '--window-size=1280,860', '--lang=es-CO');
  const preferences = new logging.Preferences();
  preferences.setLevel(logging.Type.PERFORMANCE, logging.Level.ALL);
  options.setLoggingPrefs(preferences);
  return new Builder().forBrowser('chrome').setChromeOptions(options).build();
}

// Solo método y dirección: nunca cabeceras ni cuerpos.
async function apiRequests(driver) {
  const entries = await driver.manage().logs().get(logging.Type.PERFORMANCE);
  return entries.map(entry => JSON.parse(entry.message).message)
    .filter(message => message.method === 'Network.requestWillBeSent' && message.params.request.url.includes('/api/v1'))
    .map(({ params }) => `${params.request.method} ${new URL(params.request.url).pathname}`)
    .filter(line => !line.startsWith('OPTIONS'));
}

function suite(driver, target) {
  const { base, key } = target;
  const open = route => driver.get(`${base}${route}`);
  const css = selector => driver.wait(until.elementLocated(By.css(selector)), WAIT, `No apareció ${selector}`);
  const text = async selector => (await css(selector)).getText();
  const exists = async selector => (await driver.findElements(By.css(selector))).length > 0;
  const route = async () => new URL(await driver.getCurrentUrl()).pathname.replace(new URL(base).pathname.replace(/\/$/, ''), '') || '/';
  const heading = value => driver.wait(async () => {
    const [element] = await driver.findElements(By.css('h1'));
    return element && (await element.getText()) === value;
  }, WAIT, `No se abrió "${value}"`);
  const menu = async () => (await text('.nav-links')).split('\n').map(item => item.trim()).filter(Boolean);
  const type = async (id, value) => {
    const input = await css(`#${id}`);
    await input.clear();
    await input.sendKeys(value);
  };
  const submitLogin = async (email, password) => {
    await type('email', email);
    await type('password', password);
    await driver.findElement(By.id('login')).click();
  };
  const signOut = async () => {
    await open('/');
    await driver.executeScript('sessionStorage.clear()');
    await driver.navigate().refresh();
    await heading('Carreras');
  };
  const signIn = async account => {
    await signOut();
    await open('/ingresar');
    await submitLogin(account.email, account.password);
    await css('#account-name');
  };
  const card = async name => driver.wait(until.elementLocated(
    By.xpath(`//article[.//h2[normalize-space()="${name}"]]`)), WAIT, `No aparece la carrera ${name}`);
  const seats = async name => {
    await open('/');
    return Number((await (await card(name)).getText()).match(/(\d+) cupos/)[1]);
  };
  const choose = async (id, label) => {
    const select = await css(`#${id}`);
    await driver.wait(async () => (await select.findElements(By.css('option'))).length > 1, WAIT);
    await new Select(select).selectByVisibleText(label);
  };
  const ranking = async name => {
    await open('/');
    await (await card(name)).findElement(By.linkText('Ver clasificación')).click();
    await heading('Clasificación');
  };
  const rows = async () => {
    await css('tbody tr');
    return driver.executeScript("return [...document.querySelectorAll('tbody tr')].map(r => [...r.cells].map(c => c.textContent))");
  };
  const invalid = id => driver.executeScript('return document.getElementById(arguments[0]).validationMessage', id);

  const created = { name: 'Corredor Prueba UAT', email: `uat-${Date.now()}@example.com`, password: 'Clave-ficticia-75' };
  const fillRegister = async data => {
    await type('register-name', data.name);
    await type('register-email', data.email);
    await type('register-password', data.password);
    await type('register-confirmation', data.confirmation ?? data.password);
    await driver.findElement(By.css('form button')).click();
  };

  async function run(id, name, steps) {
    await driver.manage().logs().get(logging.Type.PERFORMANCE);
    const folder = path.join(output, id);
    fs.mkdirSync(folder, { recursive: true });
    const record = { id, name, target: key, base, startedAt: new Date().toISOString(), outcome: 'coincide', observed: [], evidence: [], apiRequests: [] };
    const shot = async label => {
      const file = `${id}_${key}_${record.evidence.length + 1}-${label}.png`;
      fs.writeFileSync(path.join(folder, file), await driver.takeScreenshot(), 'base64');
      record.evidence.push(`${id}/${file}`);
    };
    const note = value => record.observed.push(value);
    try {
      await steps({ shot, note });
    } catch (error) {
      record.outcome = 'no coincide';
      record.error = String(error.message).split('\n')[0];
      await shot('diferencia');
    }
    record.url = await driver.getCurrentUrl();
    record.apiRequests = await apiRequests(driver);
    record.finishedAt = new Date().toISOString();
    results.push(record);
    console.log(`${record.outcome === 'coincide' ? 'OK   ' : 'REVISAR'} ${key} ${id} ${name}${record.error ? `\n      ${record.error}` : ''}`);
  }

  // Casos públicos: no necesitan cuenta ni cambian datos.
  async function publicCases() {
    await run('COR-06', 'Campos vacíos', async ({ shot, note }) => {
      await open('/ingresar');
      await (await css('#login')).click();
      const first = await invalid('email');
      assert.ok(first, 'El correo vacío no se señaló');
      note(`Con los dos campos vacíos, el navegador avisa en el correo: "${first}".`);
      await type('email', 'uat@example.com');
      await driver.findElement(By.id('login')).click();
      const second = await invalid('password');
      assert.ok(second, 'La contraseña vacía no se señaló');
      note(`Solo con el correo, avisa en la contraseña: "${second}".`);
      assert.equal(await route(), '/ingresar');
      await shot('contrasena-vacia');
      const sent = await driver.executeScript("return performance.getEntriesByType('resource').filter(r => r.name.endsWith('/users/login')).length");
      assert.equal(sent, 0, 'El formulario se envió');
      note('El formulario no se envió.');
    });

    await run('COR-08', 'Consulta del catálogo de carreras', async ({ shot, note }) => {
      await open('/');
      const element = await card(EVENT);
      const content = await element.getText();
      assert.match(content, /\d+ km · \d+ de \w+ de \d{4}/);
      assert.match(content, /\d+ cupos disponibles/);
      await element.findElement(By.linkText('Ver clasificación'));
      await element.findElement(By.linkText('Inscribirme'));
      note(`La tarjeta muestra: ${content.split('\n').join(' | ')}.`);
      await shot('catalogo');
    });

    await run('COR-13', 'Consulta de la clasificación', async ({ shot, note }) => {
      await ranking(RESULTS);
      const table = await rows();
      const times = table.map(row => Number(row[2].replace(/\./g, '').replace(',', '.')));
      assert.ok(times.every((time, index) => index === 0 || times[index - 1] <= time), 'Los tiempos no están ordenados');
      table.forEach((row, index) => assert.equal(Number(row[0]), times.indexOf(times[index]) + 1, 'Un puesto no corresponde a su tiempo'));
      assert.ok(new Set(times).size < times.length, 'No hay un empate que comprobar');
      note(`Filas observadas: ${table.map(row => row.join(' | ')).join('; ')}.`);
      await shot('clasificacion');
    });

    await run('COR-14', 'Carrera sin resultados', async ({ shot, note }) => {
      await ranking(EVENT);
      await driver.wait(until.elementLocated(By.xpath('//p[normalize-space()="Todavía no hay resultados."]')), WAIT, 'No apareció el aviso');
      assert.equal(await exists('table'), false);
      note('Se mostró "Todavía no hay resultados." y ninguna tabla.');
      await shot('sin-resultados');
    });

    await run('COR-21', 'Correo no registrado', async ({ shot, note }) => {
      await open('/ingresar');
      await submitLogin('uat-race75-no-existe@example.com', 'clave-ficticia-uat');
      const message = await text('.form-panel [role="alert"]');
      assert.equal(message, 'Credenciales invalidas');
      assert.equal(await route(), '/ingresar');
      assert.equal(await exists('#account-name'), false);
      assert.equal(await driver.findElement(By.id('login')).isEnabled(), true);
      note(`Se mostró "${message}", no se abrió ninguna cuenta y el botón quedó disponible para reintentar.`);
      await shot('credenciales');
    });

    await run('ACC-01', 'Ruta privada sin sesión', async ({ shot, note }) => {
      await open('/mi-cuenta');
      await heading('Iniciar sesión');
      assert.equal(await route(), '/ingresar');
      assert.equal(await exists('#account-name'), false);
      note(`Se abrió "Iniciar sesión". Menú: ${(await menu()).join(', ')}.`);
      await shot('redireccion');
    });

    await run('ACC-12', 'Sesión con un token no válido', async ({ shot, note }) => {
      await open('/');
      await driver.executeScript("sessionStorage.setItem('racetrack.jwt', 'token-no-valido-uat')");
      await open('/mi-cuenta');
      await heading('Iniciar sesión');
      assert.equal(await driver.executeScript("return sessionStorage.getItem('racetrack.jwt')"), null);
      note('Se abrió "Iniciar sesión" y el token no válido se eliminó del navegador.');
      await shot('token-rechazado');
    });
  }

  // Deja constancia de qué pantallas de RACE-64 existen en el ambiente.
  async function availability() {
    for (const [id, page] of [['DISP-registro', '/registro'], ['DISP-perfil', '/mi-perfil']]) {
      await run(id, `Disponibilidad de ${page}`, async ({ shot, note }) => {
        await open(page);
        await driver.wait(async () => (await driver.findElements(By.css('h1'))).length > 0, WAIT);
        note(`${page} muestra "${await text('h1')}".`);
        await shot('pantalla');
      });
    }
  }

  async function localCases() {
    const { accounts } = JSON.parse(fs.readFileSync(path.join(root, '.demo-credentials.json'), 'utf8'));
    const account = role => accounts.find(item => item.role === role);
    const runner = account('corredor');
    const organizer = account('organizador');
    const api = async (method, route_, body, token) => {
      const response = await fetch(`http://localhost:3000/api/v1${route_}`, {
        method,
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body && JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    };
    const token = () => driver.executeScript("return sessionStorage.getItem('racetrack.jwt')");
    await signOut();
    await run('COR-01', 'Registro con datos válidos', async ({ shot, note }) => {
      await open('/registro');
      await fillRegister(created);
      await heading('Iniciar sesión');
      const message = await text('[role="status"]');
      assert.equal(message, 'Cuenta creada correctamente. Ya puedes iniciar sesión.');
      await shot('cuenta-creada');
      await submitLogin(created.email, created.password);
      assert.equal(await text('#account-name'), created.name);
      note(`Se mostró "${message}" y la cuenta nueva inició sesión como "${created.name}".`);
      await shot('primer-ingreso');
    });

    await run('COR-15', 'Consulta del perfil', async ({ shot, note }) => {
      await driver.findElement(By.linkText('Mi perfil')).click();
      await heading('Mi perfil');
      assert.equal(await (await css('#profile-name')).getAttribute('value'), created.name);
      assert.equal(await (await css('#profile-email')).getAttribute('value'), created.email);
      assert.ok(await (await css('#profile-email')).getAttribute('readonly'));
      assert.equal(await exists('input[type="password"]'), false);
      note('El perfil muestra el nombre y el correo de la cuenta. El correo es de solo lectura y no aparece la contraseña.');
      await shot('perfil');
    });

    await run('COR-17', 'Edición con datos inválidos', async ({ shot, note }) => {
      await type('profile-name', 'A');
      await driver.findElement(By.id('profile-save')).click();
      const message = await text('#profile-error');
      assert.equal(message, 'El nombre debe tener entre 2 y 100 caracteres.');
      await shot('nombre-corto');
      await driver.navigate().refresh();
      assert.equal(await (await css('#profile-name')).getAttribute('value'), created.name);
      note(`Se mostró "${message}" y, al recargar, se conservó el nombre anterior.`);
    });

    await run('COR-16', 'Edición del perfil', async ({ shot, note }) => {
      const changed = 'Corredor Editado UAT';
      const save = async value => {
        await type('profile-name', value);
        await driver.findElement(By.id('profile-save')).click();
        assert.equal(await text('[role="status"]'), 'Perfil actualizado correctamente.');
        await driver.navigate().refresh();
        assert.equal(await (await css('#profile-name')).getAttribute('value'), value);
      };
      await save(changed);
      await shot('nombre-nuevo-tras-recargar');
      note(`Se mostró "Perfil actualizado correctamente." y "${changed}" se conservó al recargar.`);
      await save(created.name);
      note('Después se restauró el nombre original.');
    });

    await signOut();
    await run('COR-02', 'Registro con un correo ya registrado', async ({ shot, note }) => {
      await open('/registro');
      await fillRegister({ name: 'Otra Persona', email: created.email, password: 'Otra-clave-75' });
      const message = await text('[role="alert"]');
      assert.equal(message, 'Ya existe un usuario con ese correo');
      assert.equal(await route(), '/registro');
      note(`Se mostró "${message}" y el formulario siguió abierto.`);
      await shot('correo-repetido');
    });

    await run('COR-05', 'Contraseña incorrecta', async ({ shot, note }) => {
      await open('/ingresar');
      await submitLogin(runner.email, 'clave-incorrecta-uat');
      const message = await text('.form-panel [role="alert"]');
      assert.equal(message, 'Credenciales invalidas');
      assert.equal(await exists('#account-name'), false);
      note(`Se mostró "${message}" y no se abrió la cuenta.`);
      await shot('rechazo');
    });

    await run('ACC-02', 'Acceso autorizado después de iniciar sesión', async ({ shot, note }) => {
      await open('/mi-cuenta');
      await heading('Iniciar sesión');
      await submitLogin(runner.email, runner.password);
      const name = await text('#account-name');
      assert.equal(await route(), '/mi-cuenta');
      note(`Después de ingresar se abrió "Mi cuenta" de "${name}".`);
      await shot('mi-cuenta');
    });

    await run('COR-07', 'La sesión se conserva al recargar', async ({ shot, note }) => {
      const before = await text('#account-name');
      await driver.navigate().refresh();
      assert.equal(await text('#account-name'), before);
      note(`Al recargar se mantuvo "${before}" sin pedir la contraseña.`);
      await shot('tras-recargar');
    });

    let before;
    await run('COR-09', 'Inscripción en una carrera con cupos', async ({ shot, note }) => {
      before = await seats(EVENT);
      await (await card(EVENT)).findElement(By.linkText('Inscribirme')).click();
      await choose('category', CATEGORY);
      await driver.wait(until.elementIsEnabled(await css('#join')), WAIT);
      await driver.findElement(By.id('join')).click();
      await driver.wait(until.elementLocated(By.xpath('//p[@role="status"][normalize-space()="Inscripción confirmada."]')), WAIT, 'No se confirmó');
      assert.equal(await exists('#cancel'), true);
      await shot('confirmada');
      assert.equal(await seats(EVENT), before - 1);
      note(`Se mostró "Inscripción confirmada.", apareció "Cancelar inscripción" y los cupos pasaron de ${before} a ${before - 1}.`);
      await shot('cupos');
    });

    await run('COR-10', 'Rechazo de una inscripción duplicada', async ({ shot, note }) => {
      await open('/mi-cuenta');
      await choose('event', EVENT);
      await choose('category', CATEGORY);
      await driver.findElement(By.id('join')).click();
      const message = await text('[role="alert"]');
      assert.equal(message, 'El participante ya tiene una inscripcion activa en este evento');
      await shot('duplicada');
      assert.equal(await seats(EVENT), before - 1);
      note(`Se mostró "${message}" y los cupos siguieron en ${before - 1}.`);
    });

    await run('COR-11', 'Cancelación de la inscripción propia', async ({ shot, note }) => {
      await open('/mi-cuenta');
      await choose('event', EVENT);
      await (await css('#cancel')).click();
      await driver.wait(until.elementLocated(By.xpath('//p[@role="status"][normalize-space()="Inscripción cancelada."]')), WAIT, 'No se canceló');
      assert.equal(await exists('#cancel'), false);
      await shot('cancelada');
      assert.equal(await seats(EVENT), before);
      note(`Se mostró "Inscripción cancelada.", desapareció el botón y los cupos volvieron a ${before}.`);
    });

    await run('EXP-01', 'Cancelar la inscripción desde una sesión nueva', async ({ shot, note }) => {
      const categoryId = (await api('GET', '/categories?status=active')).body.data[0]._id;
      const eventId = (await api('GET', '/events?status=active')).body.data.events.find(item => item.name === EVENT)._id;
      const runnerToken = await token();
      const registration = await api('POST', '/registrations', { eventId, categoryId }, runnerToken);
      assert.equal(registration.status, 201);
      try {
        // Una pestaña nueva conserva la cuenta, pero no los datos de la pestaña anterior.
        await driver.executeScript("for (const key of Object.keys(sessionStorage)) if (key !== 'racetrack.jwt') sessionStorage.removeItem(key)");
        await open('/mi-cuenta');
        await choose('event', EVENT);
        const visible = await exists('#cancel');
        await shot('mi-cuenta');
        note(`Con una inscripción activa hecha en otra sesión, "Cancelar inscripción" ${visible ? 'sí' : 'no'} aparece.`);
        assert.equal(visible, true, 'El corredor no puede cancelar desde la pantalla una inscripción hecha en otra sesión');
      } finally {
        assert.equal((await api('DELETE', `/registrations/${registration.body.data.id}`, undefined, runnerToken)).status, 200);
      }
    });

    await run('EXP-02', 'Un corredor modifica una categoría ajena (API)', async ({ note, shot }) => {
      const runnerToken = await token();
      const organizerToken = (await api('POST', '/users/login', { email: organizer.email, password: organizer.password })).body.data.token;
      const category = (await api('POST', '/categories', { name: 'Categoría UAT del organizador' }, organizerToken)).body.data;
      const { status } = await api('PATCH', `/categories/${category._id}/deactivate`, undefined, runnerToken);
      note(`La cuenta de corredor intentó desactivar una categoría creada por el organizador y la API respondió ${status}.`);
      await shot('sesion-del-corredor');
      assert.equal(status, 403, `La API respondió ${status} en lugar de 403`);
    });

    await run('COR-12', 'Carrera sin cupos', async ({ shot, note }) => {
      const login = await api('POST', '/users/login', { email: organizer.email, password: organizer.password });
      const organizerToken = login.body.data.token;
      const name = 'UAT · Carrera sin cupos';
      const event = await api('POST', '/events', { name, date: new Date(Date.now() + 864e5 * 10).toISOString(), location: 'Mocoa', distance: 5, capacity: 1 }, organizerToken);
      const categoryId = (await api('GET', '/categories?status=active')).body.data[0]._id;
      assert.equal((await api('POST', '/registrations', { eventId: event.body.data.id, categoryId }, organizerToken)).status, 201);
      await open('/');
      const element = await card(name);
      assert.match(await element.getText(), /\b0 cupos disponibles/);
      assert.equal((await element.findElements(By.linkText('Inscribirme'))).length, 0);
      await shot('catalogo');
      await open('/mi-cuenta');
      await choose('event', EVENT);
      const options = await driver.executeScript("return [...document.querySelectorAll('#event option')].map(o => o.textContent)");
      assert.equal(options.includes(name), false);
      note('La carrera muestra 0 cupos, no ofrece "Inscribirme" y no aparece en la lista de "Mi cuenta".');
      await shot('lista');
    });

    await run('ACC-03', 'Cierre de sesión', async ({ shot, note }) => {
      await open('/mi-cuenta');
      await css('#account-name');
      await driver.findElement(By.xpath('//nav//button[normalize-space()="Cerrar sesión"]')).click();
      await heading('Iniciar sesión');
      await open('/mi-cuenta');
      await heading('Iniciar sesión');
      assert.equal(await exists('#account-name'), false);
      note('Al salir y al abrir la dirección directamente se mostró "Iniciar sesión".');
      await shot('sin-sesion');
    });

    await run('COR-04', 'Inicio de sesión del corredor', async ({ shot, note }) => {
      await open('/ingresar');
      await submitLogin(runner.email, runner.password);
      const name = await text('#account-name');
      const items = await menu();
      assert.ok(items.includes('Cerrar sesión'));
      note(`Se abrió "Mi cuenta" de "${name}". Menú: ${items.join(', ')}.`);
      await shot('mi-cuenta');
    });

    await run('ACC-04', 'Botón Atrás después de cerrar sesión', async ({ shot, note }) => {
      await open('/');
      await heading('Carreras');
      await open('/mi-cuenta');
      await css('#account-name');
      await driver.findElement(By.xpath('//nav//button[normalize-space()="Cerrar sesión"]')).click();
      await heading('Iniciar sesión');
      await driver.navigate().back();
      await driver.sleep(1500);
      const items = await menu();
      note(`Después de salir y pulsar Atrás, el menú muestra: ${items.join(', ')}.`);
      await shot('tras-atras');
      const links = await driver.findElements(By.linkText('Mi cuenta'));
      if (links.length) {
        await links[0].click();
        await driver.sleep(1500);
        const shown = await exists('#account-name');
        note(shown ? `Al abrir "Mi cuenta" se ve el nombre "${await text('#account-name')}".` : 'Al abrir "Mi cuenta" no se ve ninguna cuenta.');
        await shot('mi-cuenta-tras-atras');
      }
      assert.equal(items.includes('Cerrar sesión'), false, 'Reapareció la sesión anterior');
    });

    await signOut();
    await run('ACC-05', 'Sesión vencida', async ({ shot, note }) => {
      // Token real de la cuenta de demostración, firmado con la clave local y ya vencido.
      const env = require('dotenv').parse(fs.readFileSync(path.join(root, '.env.demo.local')));
      const jwt = require('jsonwebtoken');
      const login = await api('POST', '/users/login', { email: runner.email, password: runner.password });
      const { sub } = jwt.decode(login.body.data.token);
      const expired = jwt.sign({}, env.JWT_SECRET, { algorithm: 'HS256', subject: sub, issuer: 'racetrack-api', audience: 'racetrack-client', expiresIn: -5 });
      await driver.executeScript("sessionStorage.setItem('racetrack.jwt', arguments[0])", expired);
      await open('/mi-cuenta');
      await heading('Iniciar sesión');
      assert.equal(await exists('#account-name'), false);
      note('Con un token vencido se abrió "Iniciar sesión" y no se mostraron datos. No se esperó la hora real.');
      await shot('sesion-vencida');
    });

    await run('ORG-01', 'Inicio de sesión del organizador', async ({ shot, note }) => {
      await signIn(organizer);
      const items = await menu();
      note(`Se abrió "Mi cuenta" de "${await text('#account-name')}". Menú: ${items.join(', ')}.`);
      await shot('mi-cuenta');
    });

    await run('ORG-11', 'Consulta de resultados publicados', async ({ shot, note }) => {
      await ranking(RESULTS);
      note(`Filas observadas: ${(await rows()).map(row => row.join(' | ')).join('; ')}.`);
      await shot('clasificacion');
    });
  }

  // Registro y perfil publicados (RACE-64). No crean cuentas: el formulario rechaza los datos.
  async function formCases() {
    await run('COR-03', 'Registro con datos inválidos', async ({ shot, note }) => {
      await open('/registro');
      await fillRegister({ ...created, password: 'corta' });
      const short = await invalid('register-password');
      assert.ok(short);
      note(`Contraseña de 5 caracteres: "${short}".`);
      await fillRegister({ ...created, name: 'A' });
      const name = await invalid('register-name');
      assert.ok(name);
      note(`Nombre de un carácter: "${name}".`);
      await fillRegister({ ...created, email: 'sin-formato' });
      const email = await invalid('register-email');
      assert.ok(email);
      note(`Correo sin formato: "${email}".`);
      await fillRegister({ ...created, confirmation: 'Otra-clave-75' });
      assert.equal(await text('[role="alert"]'), 'Las contraseñas no coinciden.');
      note('Confirmación distinta: "Las contraseñas no coinciden.".');
      assert.equal(await route(), '/registro');
      await shot('confirmacion-distinta');
    });

    await run('ACC-13', 'Perfil sin sesión', async ({ shot, note }) => {
      await open('/mi-perfil');
      await heading('Iniciar sesión');
      assert.equal(await exists('#profile-name'), false);
      note('Se abrió "Iniciar sesión" y no se mostró ningún perfil.');
      await shot('redireccion');
    });
  }

  return { availability, formCases, localCases, publicCases };
}

(async () => {
  if (mode === 'local') {
    const ready = await (await fetch('http://localhost:3000/ready')).json();
    assert.equal(ready.demonstration, true, 'El servidor local no usa la base de demostración');
  }
  const startedAt = new Date().toISOString();
  let browser;
  for (const target of TARGETS[mode]) {
    const driver = await newDriver();
    try {
      const capabilities = await driver.getCapabilities();
      browser = `${capabilities.getBrowserName()} ${capabilities.getBrowserVersion()} (sin ventana, 1280x860)`;
      const { availability, formCases, localCases, publicCases } = suite(driver, target);
      await availability();
      await publicCases();
      await formCases();
      if (mode === 'local') await localCases();
    } finally { await driver.quit(); }
  }
  const unexpected = mode === 'produccion'
    ? results.flatMap(item => item.apiRequests).filter(line => !line.startsWith('GET ') && line !== 'POST /api/v1/users/login') : [];
  const report = {
    ticket: 'RACE-75', mode, startedAt, finishedAt: new Date().toISOString(), browser,
    executedBy: 'Ejecución automatizada con asistencia de Claude Code, a solicitud de Vanessa Ruiz',
    note: mode === 'produccion' ? 'Sin cuentas. No se crearon ni modificaron datos.' : 'Comprobación previa en la demo local. No aprueba casos UAT.',
    unexpectedRequests: unexpected, results,
  };
  fs.writeFileSync(path.join(output, 'resultados.json'), JSON.stringify(report, null, 2));
  console.log(`${results.length} registros, ${results.filter(item => item.outcome !== 'coincide').length} por revisar. Solicitudes inesperadas: ${unexpected.length}.`);
})().catch(error => { console.error(error); process.exitCode = 1; });

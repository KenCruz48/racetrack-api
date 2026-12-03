const assert = require('node:assert/strict');
const { Builder } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');
const DashboardPage = require('./pages/DashboardPage.cjs');
const LoginPage = require('./pages/LoginPage.cjs');
const ProfilePage = require('./pages/ProfilePage.cjs');
const RegisterPage = require('./pages/RegisterPage.cjs');
const CatalogPage = require('./support/catalog.cjs');
const buildRoleCases = require('./cases/roles.cjs');
const Report = require('./support/report.cjs');
const { checkDemoServer, loadConfig, outputFolder } = require('./support/config.cjs');
const { interceptLogin, setOffline } = require('./support/network.cjs');

const DUPLICATE = 'El participante ya tiene una inscripcion activa en este evento';
const WRONG_PASSWORD = 'credencial-incorrecta-de-qa';

async function openBrowser() {
  const options = new chrome.Options().addArguments('--headless=new', '--disable-dev-shm-usage', '--window-size=1280,900');
  if (process.env.CHROME_BINARY) options.setChromeBinaryPath(process.env.CHROME_BINARY);
  const builder = new Builder().forBrowser('chrome').setChromeOptions(options);
  if (process.env.CHROMEDRIVER_PATH) builder.setChromeService(new chrome.ServiceBuilder(process.env.CHROMEDRIVER_PATH));
  return builder.build();
}

function buildSuite(driver, config, report) {
  const { base, origin, local, email, password, event, category, rankingEvent } = config;
  const login = new LoginPage(driver);
  const dashboard = new DashboardPage(driver);
  const catalog = new CatalogPage(driver);
  const profile = new ProfilePage(driver);
  const register = new RegisterPage(driver);
  const run = { capacity: null, eventId: null, registrationId: null };

  const token = () => driver.executeScript("return sessionStorage.getItem('racetrack.jwt')");
  const currentPath = async () => new URL(await driver.getCurrentUrl()).pathname;
  const readCapacity = async () => { await driver.get(`${base}/`); return catalog.readCapacity(event); };

  async function openOwnRegistration() {
    await driver.get(`${base}/mi-cuenta?evento=${run.eventId}`);
    await dashboard.waitForAccount();
    await dashboard.waitForSelected('event', event);
    await dashboard.waitForCancelButton(true);
  }

  // Solo se cancela si el id coincide con el que creó esta ejecución.
  async function cancelOwnRegistration() {
    const own = await dashboard.ownRegistrations();
    assert(run.registrationId && own[run.eventId] === run.registrationId, 'La inscripción visible no es la creada por esta ejecución.');
    await dashboard.cancel();
    await dashboard.waitForText('status', 'Inscripción cancelada.');
    await dashboard.waitForCancelButton(false);
    assert.deepEqual(await dashboard.ownRegistrations(), {});
    run.registrationId = null;
  }

  // `historical` numera los cinco flujos de RACE-58. `needs` omite un caso si falló el que lo prepara.
  const cases = [
    { id: 'catalogo', historical: 1, name: 'Catálogo público y clasificación con resultados.', run: async () => {
      run.capacity = await readCapacity();
      assert(run.capacity > 0, 'La carrera de prueba no tiene cupos.');
      const rows = await catalog.openRanking(rankingEvent);
      assert(rows.length > 0);
      assert.match(await rows[0].getText(), /^1\s/, 'La primera fila no corresponde al puesto 1.');
    } },
    { id: 'ruta-sin-sesion', name: 'Ruta protegida sin sesión redirige al inicio de sesión.', run: async () => {
      await driver.get(`${base}/mi-cuenta`);
      await login.waitForRedirect();
      assert.equal(await dashboard.isOpen(), false);
      assert.equal(await token(), null);
    } },
    { id: 'sesion-invalida', name: 'Una sesión con token inválido se descarta y redirige.', run: async () => {
      await login.open(base);
      await driver.executeScript("sessionStorage.setItem('racetrack.jwt', 'token-invalido-de-qa')");
      await driver.get(`${base}/mi-cuenta`);
      await login.waitForRedirect();
      assert.equal(await dashboard.isOpen(), false);
      assert.equal(await token(), null);
    } },
    { id: 'campos-vacios', name: 'El formulario no se envía con campos vacíos.', run: async () => {
      await login.open(base);
      await login.submit('', '');
      assert.deepEqual(await login.missingFields(), ['email', 'password']);
      await login.submit(email, '');
      assert.deepEqual(await login.missingFields(), ['password']);
      await login.submit('', WRONG_PASSWORD);
      assert.deepEqual(await login.missingFields(), ['email']);
      const requests = await driver.executeScript(
        "return performance.getEntriesByType('resource').filter(r => r.name.endsWith('/users/login')).length");
      assert.equal(requests, 0, 'Se envió una solicitud de login con campos vacíos.');
      assert.equal(await login.hasError(), false);
    } },
    { id: 'error-conexion', localOnly: true, name: 'Sin conexión se muestra el error de conexión, no el de credenciales (simulado).', run: async () => {
      await login.open(base);
      await setOffline(driver, true);
      try {
        await login.submit(email, WRONG_PASSWORD);
        await login.waitForError('connection');
      } finally { await setOffline(driver, false); }
      await login.waitUntilReady();
    } },
    { id: 'error-servidor-limite', localOnly: true, name: 'Los errores 500 y 429 no se confunden con credenciales inválidas (simulado).', run: async () => {
      await login.open(base);
      const network = await interceptLogin(driver, origin);
      try {
        network.respond(500, 'Error interno del servidor');
        await login.submit(email, WRONG_PASSWORD);
        await login.waitForError('server');
        await assert.rejects(login.waitForError('credentials'), /apareció "server"/);
        network.respond(429, 'Demasiados intentos. Intenta de nuevo más tarde.');
        await login.submit(email, WRONG_PASSWORD);
        await login.waitForError('limit');
        assert.equal(network.count(), 2, 'Las respuestas simuladas no se usaron.');
      } finally { await network.stop(); }
    } },
    { id: 'correo-inexistente', name: 'Un correo inexistente recibe el mismo mensaje que una contraseña incorrecta.', run: async () => {
      await login.open(base);
      await login.submit(`inexistente-${Date.now()}@racetrack.demo.invalid`, WRONG_PASSWORD);
      await login.waitForError('credentials');
      assert.equal(await token(), null);
    } },
    { id: 'perfil-sin-sesion', name: 'El perfil sin sesión redirige al inicio de sesión.', run: async () => {
      await driver.get(`${base}/mi-perfil`);
      await login.waitForRedirect();
      assert.equal(await token(), null);
    } },
    // Crea una cuenta que la API no permite borrar: solo se ejecuta en la base desechable.
    { id: 'registro', localOnly: true, name: 'El registro exige confirmar la contraseña y luego crea la cuenta.', run: async () => {
      const account = {
        name: 'Registro de QA', email: `registro-${Date.now()}@racetrack.demo.invalid`,
        password: 'clave-ficticia-de-qa', confirmation: 'otra-clave-de-qa',
      };
      await register.open(base);
      await register.submit(account);
      await dashboard.waitForText('alert', 'Las contraseñas no coinciden.');
      await register.submit({ ...account, confirmation: account.password });
      await login.waitForRedirect();
      await dashboard.waitForText('status', 'Cuenta creada correctamente.');
      assert.equal(await token(), null);
    } },
    { id: 'credenciales', historical: 2, name: 'Ruta privada redirige y credenciales inválidas son rechazadas.', run: async () => {
      await driver.get(`${base}/mi-cuenta`);
      await login.waitForRedirect();
      await login.submit(email, WRONG_PASSWORD);
      await login.waitForError('credentials');
      assert.equal(await token(), null);
      assert.match(await currentPath(), /\/ingresar$/);
      return { screenshot: 'selenium-credenciales' };
    } },
    { id: 'recuperacion', needs: 'credenciales', name: 'Tras un intento fallido, el mismo formulario permite ingresar.', run: async () => {
      await login.waitUntilReady();
      await login.submit(email, password);
      assert((await dashboard.waitForAccount()).length > 0, 'La cuenta no muestra el nombre.');
      assert.match(await currentPath(), /\/mi-cuenta$/);
      assert.equal(await login.hasError(), false);
    } },
    { id: 'sesion', historical: 3, needs: 'recuperacion', name: 'Inicio de sesión y restauración tras recargar.', run: async () => {
      const name = await dashboard.waitForAccount();
      await driver.navigate().refresh();
      assert.equal(await dashboard.waitForAccount(), name);
    } },
    { id: 'perfil', needs: 'sesion', localOnly: true, name: 'El nombre del perfil se edita, persiste al recargar y se restaura.', run: async () => {
      await profile.open(base);
      const original = await profile.value('name');
      assert.equal(await profile.value('email'), email);
      const edited = 'Perfil editado por QA';
      try {
        await profile.saveName(edited);
        await dashboard.waitForText('status', 'Perfil actualizado correctamente.');
        await profile.open(base);
        assert.equal(await profile.value('name'), edited);
      } finally {
        await profile.open(base);
        if (await profile.value('name') !== original) {
          await profile.saveName(original);
          await dashboard.waitForText('status', 'Perfil actualizado correctamente.');
        }
      }
      await profile.open(base);
      assert.equal(await profile.value('name'), original);
      return { screenshot: 'selenium-perfil' };
    } },
    // La carga real depende de Cloudinary; aquí se comprueba el rechazo previo.
    { id: 'avatar-invalido', needs: 'sesion', name: 'El perfil rechaza un archivo que no es imagen sin enviarlo.', run: async () => {
      await profile.open(base);
      assert.equal(await profile.canSaveAvatar(), false);
      await profile.chooseAvatar(__filename);
      assert.match(await profile.avatarError(), /Formato no permitido/);
      assert.equal(await profile.canSaveAvatar(), false);
      const requests = await driver.executeScript(
        "return performance.getEntriesByType('resource').filter(r => r.name.endsWith('/users/me/avatar')).length");
      assert.equal(requests, 0, 'Se envió un archivo no permitido.');
    } },
    { id: 'inscripcion', historical: 4, needs: 'sesion', name: 'Inscripción y rechazo del duplicado.', run: async () => {
      assert.notEqual(run.capacity, null, 'No se conoce el cupo inicial.');
      await driver.get(`${base}/`);
      await catalog.openRegistration(event);
      await dashboard.waitForSelected('event', event);
      assert.deepEqual(await dashboard.ownRegistrations(), {}, 'La sesión ya tenía inscripciones.');
      await dashboard.choose('category', category);
      await dashboard.register();
      await dashboard.waitForText('status', 'Inscripción confirmada.');
      [[run.eventId, run.registrationId]] = Object.entries(await dashboard.ownRegistrations());
      await dashboard.register();
      await dashboard.waitForText('alert', DUPLICATE);
      assert.equal((await dashboard.ownRegistrations())[run.eventId], run.registrationId);
    } },
    { id: 'inscripcion-visible', needs: 'inscripcion', name: 'La inscripción aparece en la cuenta y descuenta un cupo.', run: async () => {
      if (local) assert.equal(await readCapacity(), run.capacity - 1);
      await openOwnRegistration();
      return { screenshot: 'selenium-inscripcion' };
    } },
    { id: 'cancelacion', historical: 5, needs: 'inscripcion', name: 'Cancelación y cierre de sesión.', run: async () => {
      await openOwnRegistration();
      await cancelOwnRegistration();
      await report.screenshot(driver, 'selenium');
      await dashboard.logout();
      await login.waitForRedirect();
      assert.equal(await token(), null);
      return { screenshot: 'selenium' };
    } },
    { id: 'ruta-tras-salir', needs: 'cancelacion', name: 'Tras cerrar sesión la ruta protegida deja de estar disponible.', run: async () => {
      for (const route of ['/mi-cuenta', `/mi-cuenta?evento=${run.eventId}`]) {
        await driver.get(`${base}${route}`);
        await login.waitForRedirect();
        assert.equal(await dashboard.isOpen(), false);
      }
    } },
  ];
  const roleCases = buildRoleCases({ driver, config, login, dashboard, profile, catalog, token });

  // Deshace lo que esta ejecución haya dejado activo y comprueba el cupo.
  async function cleanup() {
    const result = { status: 'not-needed', cancelledByCleanup: 0 };
    // Una confirmación puede llegar después de agotarse la espera del caso.
    await dashboard.waitUntilIdle();
    const own = Object.entries(await dashboard.ownRegistrations());
    if (own.length) {
      [[run.eventId, run.registrationId]] = own;
      await openOwnRegistration();
      await cancelOwnRegistration();
      result.status = 'done';
      result.cancelledByCleanup = 1;
    }
    if (run.capacity !== null) {
      result.capacityBefore = run.capacity;
      result.capacityAfter = await readCapacity();
      // En un servidor compartido otras personas pueden cambiar el cupo.
      if (local) assert.equal(result.capacityAfter, run.capacity, 'El cupo no volvió a su valor inicial.');
    }
    return result;
  }

  return { cases, roleCases, cleanup };
}

async function runCases(driver, config, report) {
  const { cases, roleCases, cleanup } = buildSuite(driver, config, report);
  const passed = new Set();
  const runCase = async ({ id, name, historical, needs, localOnly, needsOrganizer, run }) => {
    const result = { id, name, ...(historical && { historical }), status: 'passed' };
    const started = Date.now();
    if (needs && !passed.has(needs)) Object.assign(result, { status: 'skipped', reason: `Depende de "${needs}".` });
    else if (needsOrganizer && !(config.organizerEmail && config.organizerPassword)) {
      Object.assign(result, { status: 'skipped', reason: 'Falta una cuenta de organizador (E2E_ORGANIZER_EMAIL y E2E_ORGANIZER_PASSWORD).' });
    } else if (localOnly && !config.local) Object.assign(result, { status: 'skipped', reason: 'Solo se ejecuta en local.' });
    else {
      try {
        const { screenshot } = await run() || {};
        // "selenium" se captura antes de cerrar la sesión.
        if (screenshot) result.screenshot = screenshot === 'selenium' ? 'selenium.png' : await report.screenshot(driver, screenshot);
        passed.add(id);
      } catch (error) {
        Object.assign(result, { status: 'failed', error: error.message });
        try { result.screenshot = await report.screenshot(driver, `selenium-fallo-${id}`); } catch { /* el navegador ya no responde */ }
      }
      result.durationMs = Date.now() - started;
    }
    await report.add(result);
    console.log(`${{ passed: 'OK     ', failed: 'FALLO  ', skipped: 'OMITIDO' }[result.status]} ${name}${result.error ? `\n        ${result.error}` : ''}`);
  };

  for (const item of cases) await runCase(item);
  // La limpieza necesita la sesión del corredor: va antes de los casos que la cambian.
  try { report.data.cleanup = await cleanup(); }
  catch (error) { report.data.cleanup = { status: 'failed', error: report.redact(error.message) }; }
  for (const item of roleCases) await runCase(item);
}

async function main() {
  const report = new Report(outputFolder(process.env.E2E_REPORT_FOLDER));
  report.secrets = ['E2E_PASSWORD', 'E2E_EMAIL', 'E2E_ORGANIZER_PASSWORD', 'E2E_ORGANIZER_EMAIL'].map(name => process.env[name]).filter(Boolean);
  await report.start();
  let driver;
  try {
    const config = loadConfig();
    report.data.base = config.base;
    await checkDemoServer(config);
    driver = await openBrowser();
    await runCases(driver, config, report);
  } catch (error) {
    report.data.error = report.redact(error.message);
    console.error(report.data.error);
  } finally {
    if (driver) await driver.quit();
  }
  const ok = await report.finish();
  const { status, summary, cleanup } = report.data;
  console.log(JSON.stringify({ status, summary, cleanup }, null, 2));
  if (!ok) process.exitCode = 1;
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });

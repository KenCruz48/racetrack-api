const assert = require('node:assert/strict');
const { By } = require('selenium-webdriver');
const AdminPage = require('../pages/AdminPage.cjs');
const MenuPage = require('../pages/MenuPage.cjs');

// Roles, panel de organización y usuarios (RACE-66 a RACE-68 y RACE-71).
// Los casos que crean carreras o cambian roles solo corren en la base desechable:
// la API no permite borrar lo que crean.
function buildRoleCases({ driver, config, login, dashboard, profile, catalog, token }) {
  const { base, email, password, organizerEmail, organizerPassword } = config;
  const admin = new AdminPage(driver);
  const menu = new MenuPage(driver);
  const stamp = Date.now();
  const own = { event: `Carrera Selenium ${stamp}`, category: `Categoría Selenium ${stamp}` };
  const runner = {};

  // Se parte del catálogo y sin sesión: recargar /ingresar conserva la ruta que se
  // pidió antes, y un caso fallido puede haber dejado una cuenta abierta.
  async function signIn(user, secret) {
    await driver.get(`${base}/`);
    await driver.executeScript("sessionStorage.removeItem('racetrack.jwt')");
    await login.open(base);
    await login.submit(user, secret);
  }

  async function signInAsOrganizer() {
    await signIn(organizerEmail, organizerPassword);
    await admin.waitUntilLoaded();
  }

  return [
    { id: 'atras-tras-salir', name: 'El botón Atrás no vuelve a mostrar una sesión cerrada (RACE-71).', run: async () => {
      await signIn(email, password);
      await dashboard.waitForAccount();
      await profile.open(base);
      // Con una carga completa, el navegador puede guardar la página del perfil en memoria.
      await driver.get(`${base}/`);
      await menu.waitForRole('corredor');
      await menu.logout();
      await driver.navigate().back();
      await menu.waitForRole('visitante');
      assert.equal((await driver.findElements(By.id('profile-email'))).length, 0);
      assert.equal(await token(), null);
    } },
    { id: 'menu-corredor', name: 'El corredor ve su menú y no puede abrir el panel de organización.', run: async () => {
      await signIn(email, password);
      runner.name = await dashboard.waitForAccount();
      await menu.waitForRole('corredor');
      assert.deepEqual(await menu.links(), ['Carreras', 'Mis inscripciones', 'Mi perfil']);
      await driver.get(`${base}/organizacion`);
      await admin.waitForDenied();
      assert.notEqual(await token(), null, 'Un acceso denegado no debe cerrar la sesión.');
      await menu.logout();
    } },
    { id: 'menu-organizador', needsOrganizer: true, name: 'El organizador llega a su panel y no se le ofrece inscribirse.', run: async () => {
      await signInAsOrganizer();
      assert.deepEqual(await menu.links(), ['Carreras', 'Panel de organización', 'Mi perfil']);
      const result = { screenshot: 'selenium-panel' };
      await driver.get(`${base}/mi-cuenta`);
      await admin.waitForDenied();
      await driver.get(`${base}/`);
      await catalog.findEvent(config.event);
      assert.equal((await driver.findElements(By.linkText('Inscribirme'))).length, 0);
      await admin.open(base);
      return result;
    } },
    { id: 'rol-propio', needs: 'menu-organizador', name: 'El organizador encuentra su cuenta y no puede cambiar su propio rol.', run: async () => {
      await admin.open(base);
      await admin.searchUser(organizerEmail);
      const row = await driver.findElement(By.css('#admin-users tbody tr'));
      assert.match(await row.getText(), /Tu cuenta/);
      await row.findElement(By.css('button')).click();
      assert.equal(await driver.findElement(By.id('user-role')).isEnabled(), false);
    } },
    { id: 'panel-crear', needs: 'menu-organizador', localOnly: true, name: 'El organizador valida, crea y edita una carrera y una categoría.', run: async () => {
      await admin.open(base);
      await admin.click('category-create');
      await admin.fill({ 'category-name': own.category });
      await admin.click('category-save');
      await admin.waitForStatus('categories-status', `Categoría «${own.category}» creada.`);

      await admin.click('event-create');
      await admin.click('event-save');
      await admin.waitForText(By.id('event-name-error'), 'El nombre debe tener entre 2 y 150 caracteres.');
      await admin.fill({
        'event-name': own.event, 'event-date': '2031-03-15T08:00', 'event-location': 'Pista de QA', 'event-distance': '5', 'event-capacity': '10',
      });
      await admin.click('event-save');
      await admin.waitForStatus('events-status', `Carrera «${own.event}» creada`);

      await admin.clickAction(`Editar ${own.event}`);
      await admin.fill({ 'event-capacity': '12' });
      await admin.click('event-save');
      await admin.waitForStatus('events-status', `Cambios de «${own.event}» guardados.`);
      await admin.open(base);
      assert.match(await admin.rowText('organizer-events', own.event), /0 \/ 12/);
    } },
    { id: 'rol-cambio', needs: 'panel-crear', localOnly: true, name: 'Un cambio de rol exige confirmación, se guarda y se puede revertir.', run: async () => {
      await admin.open(base);
      await admin.searchUser(email);
      await admin.changeRole(runner.name, 'organizador');
      try {
        await admin.open(base);
        await admin.searchUser(email);
        assert.match(await admin.rowText('admin-users', email), /Organizador/);
      } finally {
        await admin.open(base);
        await admin.searchUser(email);
        await admin.changeRole(runner.name, 'corredor');
      }
      await menu.logout();
    } },
    { id: 'resultado', needs: 'rol-cambio', localOnly: true, name: 'Un corredor se inscribe, el organizador registra su tiempo y aparece en la clasificación.', run: async () => {
      await signIn(email, password);
      await dashboard.waitForAccount();
      await driver.get(`${base}/`);
      await catalog.openRegistration(own.event);
      await dashboard.waitForSelected('event', own.event);
      await dashboard.choose('category', own.category);
      await dashboard.register();
      await dashboard.waitForText('status', 'Inscripción confirmada.');
      // Esta inscripción conserva un resultado: la limpieza de la otra carrera no debe cancelarla.
      await driver.executeScript("Object.keys(sessionStorage).filter(key => key.startsWith('racetrack.registrations.')).forEach(key => sessionStorage.removeItem(key))");
      await menu.logout();

      await signInAsOrganizer();
      await admin.clickAction(`Participantes de ${own.event}`);
      await admin.clickAction(`Registrar tiempo de ${runner.name}`);
      await admin.fill({ 'result-minutes': '21', 'result-seconds': '30.5' });
      await admin.click('result-save');
      await admin.waitForStatus('results-status', `Tiempo 0:21:30.500 registrado para ${runner.name}.`);
      await driver.get(`${base}/`);
      const [row] = await catalog.openRanking(own.event);
      assert.match(await row.getText(), /^1\s.*1\.290,500$/s);
      return { screenshot: 'selenium-clasificacion' };
    } },
    { id: 'panel-cancelar', needs: 'resultado', localOnly: true, name: 'Cancelar la carrera y desactivar la categoría pide confirmación y las retira del catálogo.', run: async () => {
      await admin.open(base);
      await admin.clickAction(`Cancelar ${own.event}`);
      await admin.confirm();
      await admin.waitForStatus('events-status', `La carrera «${own.event}» quedó cancelada.`);
      assert.equal(await admin.hasAction(`Editar ${own.event}`), false);
      await admin.clickAction(`Desactivar ${own.category}`);
      await admin.confirm();
      await admin.waitForStatus('categories-status', `La categoría «${own.category}» quedó inactiva.`);

      await driver.get(`${base}/`);
      await catalog.findEvent(config.event);
      assert.equal((await driver.findElements(By.xpath(`//h2[normalize-space()="${own.event}"]`))).length, 0);
    } },
    { id: 'salida-organizador', needs: 'menu-organizador', name: 'El organizador cierra sesión y el panel vuelve a pedir ingreso.', run: async () => {
      await driver.get(`${base}/`);
      await menu.waitForRole('organizador');
      await menu.logout();
      await driver.get(`${base}/organizacion`);
      await login.waitForRedirect();
      assert.equal(await token(), null);
    } },
  ];
}

module.exports = buildRoleCases;

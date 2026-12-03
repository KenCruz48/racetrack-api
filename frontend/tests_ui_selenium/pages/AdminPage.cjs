const { By, until } = require('selenium-webdriver');

const WAIT = 35000;

// Panel de organización (RACE-67 y RACE-68).
class AdminPage {
  constructor(driver) { this.driver = driver; }

  async open(base) {
    await this.driver.get(`${base}/organizacion`);
    await this.waitUntilLoaded();
  }

  async waitUntilLoaded() {
    for (const id of ['organizer-summary', 'admin-categories', 'admin-users']) {
      await this.driver.wait(until.elementLocated(By.id(id)), WAIT, `El panel no mostró ${id}.`);
    }
  }

  async waitForDenied() {
    await this.driver.wait(until.elementLocated(By.id('denied-title')), WAIT, 'No apareció el aviso de acceso no autorizado.');
  }

  // React lee el valor con su propio setter; el formato de fecha depende del idioma de Chrome.
  async fill(values) {
    for (const [id, value] of Object.entries(values)) {
      const field = await this.driver.wait(until.elementLocated(By.id(id)), WAIT, `No apareció el campo ${id}.`);
      await this.driver.executeScript(`
        const [field, value] = arguments;
        const type = { SELECT: HTMLSelectElement, TEXTAREA: HTMLTextAreaElement }[field.tagName] || HTMLInputElement;
        Object.getOwnPropertyDescriptor(type.prototype, 'value').set.call(field, value);
        field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));`, field, value);
    }
  }

  async click(id) {
    const button = await this.driver.wait(until.elementLocated(By.id(id)), WAIT, `No apareció el botón ${id}.`);
    await button.click();
  }

  // Los botones de cada fila se distinguen por su nombre accesible.
  async clickAction(name) {
    const button = await this.driver.wait(until.elementLocated(By.css(`button[aria-label="${name}"]`)), WAIT, `No apareció la acción "${name}".`);
    await this.driver.executeScript("arguments[0].scrollIntoView({ block: 'center' })", button);
    await this.driver.wait(until.elementIsEnabled(button), WAIT);
    await button.click();
  }

  async hasAction(name) {
    return (await this.driver.findElements(By.css(`button[aria-label="${name}"]`))).length > 0;
  }

  async confirm() {
    await this.driver.wait(until.elementLocated(By.css('[data-confirm]')), WAIT, 'No apareció la confirmación.').click();
  }

  async waitForStatus(id, text) {
    await this.waitForText(By.id(id), text);
    await this.driver.wait(async () => (await this.driver.findElements(By.css('[role="dialog"]'))).length === 0, WAIT, 'El diálogo no se cerró.');
  }

  async waitForText(locator, text) {
    await this.driver.wait(async () => {
      const [element] = await this.driver.findElements(locator);
      return element && (await element.getText()).includes(text);
    }, WAIT, `No apareció el texto: ${text}`);
  }

  async rowText(table, text) {
    for (const row of await this.driver.findElements(By.css(`#${table} tbody tr`))) {
      const content = await row.getText();
      if (content.includes(text)) return content;
    }
    return null;
  }

  async searchUser(email) {
    await this.fill({ 'user-search': email });
    await this.click('user-search-submit');
    await this.waitForText(By.id('users-count'), '1 usuario');
  }

  async changeRole(name, role) {
    await this.clickAction(`Editar usuario ${name}`);
    await this.fill({ 'user-role': role });
    await this.click('user-save');
    await this.click('user-role-confirm');
    await this.waitForStatus('users-status', `${name}: ${role === 'organizador' ? 'Organizador' : 'Corredor'}`);
  }
}

module.exports = AdminPage;

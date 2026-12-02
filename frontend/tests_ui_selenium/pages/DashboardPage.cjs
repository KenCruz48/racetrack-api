const { By, Select, until } = require('selenium-webdriver');

class DashboardPage {
  constructor(driver) { this.driver = driver; }

  async waitForAccount() {
    const name = await this.driver.wait(until.elementLocated(By.id('account-name')), 35000, 'No se abrió la cuenta.');
    return name.getText();
  }

  async isOpen() {
    return (await this.driver.findElements(By.id('account-name'))).length > 0;
  }

  async choose(id, name) {
    const select = await this.driver.wait(until.elementLocated(By.id(id)), 35000);
    await this.driver.wait(async () =>
      (await select.findElements(By.css('option'))).length > 1, 35000, `La lista ${id} no cargó opciones.`);
    await new Select(select).selectByVisibleText(name);
  }

  async waitForSelected(id, name) {
    await this.driver.wait(async () => await this.driver.executeScript(
      'return document.getElementById(arguments[0])?.selectedOptions[0]?.text', id) === name,
    35000, `La lista ${id} no quedó en "${name}".`);
  }

  async clickWhenEnabled(id) {
    const button = await this.driver.wait(until.elementLocated(By.id(id)), 35000, `No apareció el botón ${id}.`);
    await this.driver.wait(until.elementIsEnabled(button), 35000, `El botón ${id} no se habilitó.`);
    await button.click();
  }

  async register() { await this.clickWhenEnabled('join'); }
  async cancel() { await this.clickWhenEnabled('cancel'); }

  // La lista de carreras se bloquea mientras hay una solicitud en curso.
  async waitUntilIdle() {
    await this.driver.wait(() => this.driver.executeScript("return !document.querySelector('#event:disabled')"),
      35000, 'La solicitud de inscripción no terminó.');
  }

  async waitForCancelButton(visible) {
    await this.driver.wait(async () =>
      ((await this.driver.findElements(By.id('cancel'))).length > 0) === visible,
    35000, visible ? 'La inscripción no aparece en la cuenta.' : 'La inscripción sigue apareciendo en la cuenta.');
  }

  // Inscripciones creadas en esta sesión del navegador: { idCarrera: idInscripcion }.
  async ownRegistrations() {
    return this.driver.executeScript(`
      const own = {};
      for (const key of Object.keys(sessionStorage)) {
        if (key.startsWith('racetrack.registrations.')) Object.assign(own, JSON.parse(sessionStorage.getItem(key)));
      }
      return own;`);
  }

  async logout() {
    await this.driver.findElement(By.xpath('//nav//button[normalize-space()="Cerrar sesión"]')).click();
  }

  async waitForText(role, text) {
    await this.driver.wait(async () => {
      const messages = await this.driver.findElements(By.css(`[role="${role}"]`));
      for (const message of messages) if ((await message.getText()).includes(text)) return true;
      return false;
    }, 35000, `No apareció el mensaje: ${text}`);
  }
}

module.exports = DashboardPage;

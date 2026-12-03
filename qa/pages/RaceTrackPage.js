const { By, Key, until } = require('selenium-webdriver');

class RaceTrackPage {
  constructor(driver) { this.driver = driver; }
  async open(baseUrl) {
    await this.driver.get(baseUrl);
    await this.waitForCatalog();
    await this.driver.wait(async () => (await this.driver.findElements(By.css('#category option'))).length > 1, 15000);
  }
  async waitForCatalog() {
    // Las tarjetas anteriores permanecen visibles durante el fetch y se reemplazan
    // al completarlo. Esperar solo su existencia permite conservar un nodo obsoleto.
    await this.driver.wait(() => this.driver.executeScript(`
      return document.getElementById('events')?.getAttribute('aria-busy') === 'false'
        && document.querySelectorAll('.event-card').length > 0;
    `), 15000, 'El catálogo no terminó de actualizarse.');
  }
  async fill(id, value) {
    const field = await this.driver.findElement(By.id(id));
    // Use keyboard deletion so the browser emits input, as an actual user does.
    await field.sendKeys(Key.chord(Key.CONTROL, 'a'), Key.BACK_SPACE);
    if (value) await field.sendKeys(value);
  }
  async click(id) {
    const control = await this.driver.findElement(By.id(id));
    // Center real controls before clicking: a sticky header and smooth scrolling
    // must not leave WebDriver targeting a moving/off-screen position.
    await this.driver.executeScript("arguments[0].scrollIntoView({block:'center', inline:'nearest', behavior:'instant'})", control);
    await this.driver.wait(until.elementIsVisible(control), 5000);
    await control.click();
  }
  async waitText(id, text) {
    const field = await this.driver.findElement(By.id(id));
    await this.driver.wait(until.elementTextContains(field, text), 15000); return field.getText();
  }
  async login(email, password) {
    await this.fill('email', email); await this.fill('password', password); await this.click('login');
  }
  async select(id, value) {
    await this.driver.findElement(By.css(`#${id} option[value="${value}"]`)).click();
  }
  async register(event, category) {
    await this.select('event', String(event)); await this.select('category', String(category));
    await this.click('submit-registration');
  }
}
module.exports = RaceTrackPage;

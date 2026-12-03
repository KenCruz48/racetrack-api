const { By, Key, until } = require('selenium-webdriver');

class RegisterPage {
  constructor(driver) { this.driver = driver; }

  async open(base) {
    await this.driver.get(`${base}/registro`);
    await this.driver.wait(until.elementLocated(By.id('register-name')), 30000, 'No apareció el formulario de registro.');
  }

  async submit(account) {
    for (const field of ['name', 'email', 'password', 'confirmation']) {
      await this.driver.findElement(By.id(`register-${field}`)).sendKeys(Key.chord(Key.CONTROL, 'a'), account[field]);
    }
    await this.driver.findElement(By.css('.form-panel button[type="submit"]')).click();
  }
}

module.exports = RegisterPage;

const { By, until } = require('selenium-webdriver');

// Menú principal (RACE-66).
class MenuPage {
  constructor(driver) { this.driver = driver; }

  async waitForRole(role) {
    await this.driver.wait(until.elementLocated(By.css(`#main-menu[data-role="${role}"]`)), 35000, `El menú no corresponde al rol ${role}.`);
  }

  async links() {
    const links = await this.driver.findElements(By.css('#main-menu a'));
    return Promise.all(links.map(async link => (await link.getText()).trim().split('\n').at(-1)));
  }

  async logout() {
    await this.driver.findElement(By.xpath('//div[@id="main-menu"]//button[normalize-space()="Cerrar sesión"]')).click();
    await this.waitForRole('visitante');
  }
}

module.exports = MenuPage;

const { By } = require('selenium-webdriver');
const CatalogPage = require('../pages/CatalogPage.cjs');

// Amplía el Page Object existente sin modificarlo.
class CatalogWithCapacity extends CatalogPage {
  async findEvent(eventName) {
    return this.driver.wait(async () => {
      for (const event of await this.driver.findElements(By.css('.event'))) {
        if (await event.findElement(By.css('h2')).getText() === eventName) return event;
      }
      return null;
    }, 35000, 'No se encontró la carrera en la primera página del catálogo.');
  }

  async readCapacity(eventName) {
    const text = await (await this.findEvent(eventName)).getText();
    const match = text.match(/(\d+) cupos disponibles/);
    if (!match) throw new Error('La carrera no muestra los cupos disponibles.');
    return Number(match[1]);
  }

  async openRegistration(eventName) {
    await (await this.findEvent(eventName)).findElement(By.linkText('Inscribirme')).click();
  }
}

module.exports = CatalogWithCapacity;

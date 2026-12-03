const { By, Key, until } = require('selenium-webdriver');

class ProfilePage {
  constructor(driver) { this.driver = driver; }

  async open(base) {
    await this.driver.get(`${base}/mi-perfil`);
    await this.driver.wait(until.elementLocated(By.id('profile-name')), 35000, 'No se abrió el perfil.');
  }

  async value(field) {
    return this.driver.findElement(By.id(`profile-${field}`)).getAttribute('value');
  }

  async saveName(name) {
    await this.driver.findElement(By.id('profile-name')).sendKeys(Key.chord(Key.CONTROL, 'a'), name);
    await this.driver.findElement(By.id('profile-save')).click();
  }

  async chooseAvatar(file) {
    await this.driver.findElement(By.id('avatar-file')).sendKeys(file);
  }

  async avatarError() {
    return this.driver.wait(until.elementLocated(By.id('avatar-error')), 30000, 'No se rechazó el archivo.').getText();
  }

  async canSaveAvatar() {
    return this.driver.findElement(By.id('avatar-save')).isEnabled();
  }
}

module.exports = ProfilePage;

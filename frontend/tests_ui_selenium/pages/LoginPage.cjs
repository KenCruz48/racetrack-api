const { By, until } = require('selenium-webdriver');

// Mensajes reales de la API y del cliente HTTP del frontend, sin tildes.
const ERRORS = {
  credentials: 'credenciales invalidas',
  limit: 'demasiados intentos',
  server: 'error interno del servidor',
  connection: 'no pudimos conectar con racetrack',
};

class LoginPage {
  constructor(driver) { this.driver = driver; }

  static classifyError(text) {
    const plain = text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
    return Object.keys(ERRORS).find(kind => plain.includes(ERRORS[kind])) || 'unknown';
  }

  async open(base) {
    await this.driver.get(`${base}/ingresar`);
    await this.waitForForm();
  }

  async waitForForm() {
    await this.driver.wait(until.elementLocated(By.id('login')), 30000, 'No apareció el formulario de inicio de sesión.');
  }

  async submit(email, password) {
    const emailInput = await this.driver.wait(until.elementLocated(By.id('email')), 30000);
    const passwordInput = await this.driver.findElement(By.id('password'));
    await emailInput.clear();
    await emailInput.sendKeys(email);
    await passwordInput.clear();
    await passwordInput.sendKeys(password);
    await this.driver.findElement(By.id('login')).click();
  }

  // Una alerta cualquiera no basta: debe corresponder al tipo de error esperado.
  async waitForError(expected = 'credentials') {
    const text = await this.driver.wait(async () => {
      const [alert] = await this.driver.findElements(By.css('.form-panel [role="alert"]'));
      return alert ? alert.getText() : null;
    }, 35000, 'El formulario no mostró un mensaje de error.');
    const kind = LoginPage.classifyError(text);
    if (kind !== expected) throw new Error(`Se esperaba un error de tipo "${expected}" y apareció "${kind}": ${text}`);
    return text;
  }

  async hasError() {
    return (await this.driver.findElements(By.css('[role="alert"]'))).length > 0;
  }

  // Campos que el navegador rechaza por estar vacíos (atributo required).
  async missingFields() {
    return this.driver.executeScript(
      "return ['email', 'password'].filter(id => document.getElementById(id).validity.valueMissing)");
  }

  // Tras un fallo el formulario debe quedar listo para otro intento.
  async waitUntilReady() {
    const button = await this.driver.findElement(By.id('login'));
    await this.driver.wait(until.elementTextIs(button, 'Ingresar'), 35000);
    await this.driver.wait(until.elementIsEnabled(button), 35000);
  }

  async waitForRedirect() {
    await this.driver.wait(async () => new URL(await this.driver.getCurrentUrl()).pathname.endsWith('/ingresar'),
      30000, 'No hubo redirección a /ingresar.');
    await this.waitForForm();
  }
}

module.exports = LoginPage;

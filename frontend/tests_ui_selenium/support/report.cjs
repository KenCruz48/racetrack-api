const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');

const OWN_FILES = /^selenium(-[\w-]+)?\.(json|png)$/;

function git(...args) {
  try {
    return execFileSync('git', args, { cwd: __dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return null; }
}

class Report {
  constructor(folder) {
    this.folder = folder;
    this.secrets = [];
    const changes = git('status', '--porcelain', '--', path.resolve(__dirname, '..'));
    this.data = {
      status: 'incomplete',
      base: null,
      date: new Date().toISOString(),
      finishedAt: null,
      branch: git('rev-parse', '--abbrev-ref', 'HEAD'),
      commit: git('rev-parse', 'HEAD'),
      uncommittedSuiteChanges: changes === null ? null : changes !== '',
      summary: { total: 0, passed: 0, failed: 0, skipped: 0 },
      cases: [],
      cleanup: { status: 'not-needed' },
      checks: [],
    };
  }

  // Borra solo los archivos de esta suite y deja un reporte "incomplete": si la
  // ejecución se interrumpe, no queda un resultado aprobado anterior.
  async start() {
    await fs.mkdir(this.folder, { recursive: true });
    for (const name of await fs.readdir(this.folder)) {
      if (OWN_FILES.test(name)) await fs.rm(path.join(this.folder, name));
    }
    await this.save();
  }

  redact(value) {
    let text = String(value);
    for (const secret of this.secrets) text = text.replaceAll(secret, '[OCULTO]');
    return text.replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[TOKEN OCULTO]')
      .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[CORREO OCULTO]');
  }

  async screenshot(driver, name) {
    const file = `${name}.png`;
    // El correo y el nombre de la cuenta no deben quedar legibles. Se usa la
    // propiedad style porque la CSP de la aplicación bloquea etiquetas <style>.
    await driver.executeScript(`
      for (const id of ['email', 'password', 'account-name', 'profile-name', 'profile-email', 'admin-users', 'admin-participants', 'register-name', 'register-email']) {
        const element = document.getElementById(id);
        if (element) element.style.filter = 'blur(8px)';
      }`);
    await fs.writeFile(path.join(this.folder, file), await driver.takeScreenshot(), 'base64');
    return file;
  }

  async add(result) {
    if (result.error) result.error = this.redact(result.error);
    this.data.cases.push(result);
    this.data.summary.total += 1;
    this.data.summary[result.status] += 1;
    if (result.status === 'passed') this.data.checks.push(result.name);
    await this.save();
  }

  async finish() {
    const { summary, cleanup, error } = this.data;
    const ok = summary.passed > 0 && !summary.failed && !error && cleanup.status !== 'failed';
    this.data.status = ok ? 'passed' : 'failed';
    this.data.finishedAt = new Date().toISOString();
    await this.save();
    return ok;
  }

  async save() {
    await fs.writeFile(path.join(this.folder, 'selenium.json'), `${JSON.stringify(this.data, null, 2)}\n`);
  }
}

module.exports = Report;

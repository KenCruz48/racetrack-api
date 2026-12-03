const path = require('node:path');

const EVIDENCE_ROOT = path.resolve(__dirname, '..', '..', '..', 'evidence', 'generated');
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

// La suite crea y cancela inscripciones: solo acepta un servidor remoto si se
// nombra su host exacto en E2E_ALLOW_HOST.
function validateTarget(value, allowedHost) {
  let url;
  try { url = new URL(value); } catch { throw new Error('FRONTEND_E2E_URL no es una URL válida.'); }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('FRONTEND_E2E_URL no puede incluir credenciales, parámetros ni fragmentos.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('FRONTEND_E2E_URL debe usar http o https.');
  const local = LOCAL_HOSTS.has(url.hostname);
  if (!local) {
    if (url.hostname !== allowedHost) {
      throw new Error(`Ejecución bloqueada: ${url.hostname} no es local. Para usar ese servidor a propósito define E2E_ALLOW_HOST=${url.hostname}.`);
    }
    if (url.protocol !== 'https:') throw new Error('Un servidor remoto debe usar https.');
  }
  return { base: url.href.replace(/\/+$/, ''), origin: url.origin, local };
}

function outputFolder(name = 'frontend') {
  const folder = path.resolve(EVIDENCE_ROOT, name);
  if (!folder.startsWith(EVIDENCE_ROOT + path.sep)) throw new Error('E2E_REPORT_FOLDER debe quedar dentro de evidence/generated.');
  return folder;
}

function loadConfig(env = process.env) {
  const { E2E_EMAIL: email, E2E_PASSWORD: password, E2E_EVENT: event, E2E_CATEGORY: category } = env;
  if (!email || !password || !event || !category) {
    throw new Error('Define E2E_EMAIL, E2E_PASSWORD, E2E_EVENT y E2E_CATEGORY para una cuenta y carrera de QA.');
  }
  return {
    ...validateTarget(env.FRONTEND_E2E_URL || 'http://localhost:3000/app', env.E2E_ALLOW_HOST),
    email, password, event, category,
    // Opcionales: sin una cuenta de organizador, sus casos se informan como omitidos.
    organizerEmail: env.E2E_ORGANIZER_EMAIL,
    organizerPassword: env.E2E_ORGANIZER_PASSWORD,
    rankingEvent: env.E2E_RANKING_EVENT || 'Encuentro universitario 5K · Resultados',
  };
}

// El servidor local debe declarar que usa una base de demostración.
async function checkDemoServer({ origin, local }) {
  if (!local) return;
  let ready;
  try {
    ready = await (await fetch(`${origin}/ready`, { signal: AbortSignal.timeout(10000) })).json();
  } catch {
    throw new Error(`No hay un servidor RaceTrack disponible en ${origin}. Inicia npm run demo:local.`);
  }
  if (ready.status !== 'ok' || ready.demonstration !== true) {
    throw new Error('El servidor local no usa una base de demostración. Inicia npm run demo:local.');
  }
}

module.exports = { checkDemoServer, loadConfig, outputFolder, validateTarget };

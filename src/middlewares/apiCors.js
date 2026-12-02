const METHODS = ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'];
const HEADERS = ['authorization', 'content-type'];

function allowedOrigins(value = process.env.ALLOWED_ORIGINS || '') {
  return value.split(',').map(x => x.trim()).filter(Boolean).map(value => {
    let url;
    try { url = new URL(value); } catch { throw new Error('ALLOWED_ORIGINS debe contener orígenes HTTP(S) válidos.'); }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
        url.search || url.hash || !['', '/'].includes(url.pathname) ||
        (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) {
      throw new Error('ALLOWED_ORIGINS solo admite HTTPS u orígenes locales HTTP, sin rutas ni credenciales.');
    }
    return url.origin;
  });
}

// JWT travels in Authorization, never in cross-site cookies.
function apiCors(req, res, next) {
  const origin = req.get('Origin');
  if (!origin) return next();
  res.vary('Origin');
  const permitted = allowedOrigins().includes(origin);
  if (permitted) res.set('Access-Control-Allow-Origin', origin);
  if (req.method !== 'OPTIONS') return next();
  res.vary('Access-Control-Request-Method');
  res.vary('Access-Control-Request-Headers');
  const method = req.get('Access-Control-Request-Method');
  const headers = (req.get('Access-Control-Request-Headers') || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  if (!permitted || !METHODS.includes(method) || headers.some(x => !HEADERS.includes(x))) {
    return res.status(403).json({ status: 'error', message: 'Preflight no autorizado.' });
  }
  res.set('Access-Control-Allow-Methods', METHODS.join(', '));
  res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.set('Access-Control-Max-Age', '600');
  return res.sendStatus(204);
}

module.exports = { apiCors, allowedOrigins };

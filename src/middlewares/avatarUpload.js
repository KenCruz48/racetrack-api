const Busboy = require('busboy');
const { MAX_AVATAR_BYTES } = require('../services/avatarImageService');

// RACE-65: recibe un unico archivo "avatar" en memoria con limites estrictos.
// No escribe en disco y descarta los datos que exceden el limite.
const MULTIPART_OVERHEAD = 64 * 1024;

function uploadError(status, message) {
  return Object.assign(new Error(message), { status, expose: true });
}

function avatarUpload(req, res, next) {
  if (!req.is('multipart/form-data')) {
    return next(uploadError(415, 'Envía la imagen como multipart/form-data en el campo avatar.'));
  }

  // Rechazo temprano por Content-Length, sin leer el cuerpo completo.
  const declared = Number(req.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_AVATAR_BYTES + MULTIPART_OVERHEAD) {
    // Se descarta el cuerpo en streaming (sin memoria) para que el cliente reciba el 413.
    req.resume();
    return next(uploadError(413, 'La imagen supera el tamaño máximo de 5 MB.'));
  }

  let parser;
  try {
    parser = Busboy({
      headers: req.headers,
      limits: { files: 1, fields: 0, parts: 2, fileSize: MAX_AVATAR_BYTES, headerPairs: 20 },
    });
  } catch {
    return next(uploadError(400, 'La solicitud multipart no es válida.'));
  }

  let failure = null;
  let file = null;
  let settled = false;
  const fail = (error) => { failure ||= error; };

  function finish(error) {
    if (settled) return;
    settled = true;
    req.unpipe(parser);
    if (error || failure) {
      req.resume();
      return next(error || failure);
    }
    if (!file || file.buffer.length === 0) {
      return next(uploadError(400, 'Selecciona una imagen para tu avatar.'));
    }
    req.file = file;
    return next();
  }

  parser.on('file', (field, stream) => {
    if (field !== 'avatar') {
      fail(uploadError(400, 'La imagen debe enviarse en el campo avatar.'));
      stream.resume();
      return;
    }
    const chunks = [];
    let size = 0;
    let truncated = false;
    stream.on('data', (chunk) => {
      if (truncated) return;
      size += chunk.length;
      chunks.push(chunk);
    });
    stream.on('limit', () => {
      truncated = true;
      chunks.length = 0;
      fail(uploadError(413, 'La imagen supera el tamaño máximo de 5 MB.'));
    });
    stream.on('end', () => {
      if (!truncated) file = { buffer: Buffer.concat(chunks, size), size };
    });
  });

  const single = () => fail(uploadError(400, 'Envía una sola imagen en el campo avatar.'));
  parser.on('filesLimit', single);
  parser.on('partsLimit', single);
  parser.on('fieldsLimit', () => fail(uploadError(400, 'Solo se admite el archivo avatar.')));
  parser.on('error', () => finish(uploadError(400, 'La solicitud multipart no es válida.')));
  parser.on('close', () => finish());
  req.on('error', () => finish(uploadError(400, 'La carga se interrumpió.')));

  req.pipe(parser);
}

module.exports = avatarUpload;

const sharp = require('sharp');

// RACE-65: politica explicita de imagenes para avatares.
// Se decodifica la imagen completa y se recodifica: el resultado no conserva
// EXIF, ICC ni otros metadatos, y neutraliza archivos poliglotas.
sharp.cache(false);
sharp.concurrency(1);

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const MAX_DIMENSION = 6000;
const MAX_PIXELS = 36_000_000;
const MIN_DIMENSION = 32;
const OUTPUT_SIZE = 512;
const ALLOWED_FORMATS = ['jpeg', 'png', 'webp'];

function imageError(status, message) {
  return Object.assign(new Error(message), { status, expose: true });
}

// Firma binaria real del archivo; no se usa extension, nombre ni Content-Type.
function detectFormat(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length >= 12 && buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

function decodeFailure(error) {
  // sharp aplica limitInputPixels antes de decodificar (bombas de descompresion).
  if (/pixel limit/i.test(error?.message || '')) {
    return imageError(413, `La imagen supera las dimensiones máximas de ${MAX_DIMENSION} x ${MAX_DIMENSION} píxeles.`);
  }
  return imageError(400, 'La imagen está dañada o no se puede leer.');
}

function decoder(buffer) {
  return sharp(buffer, { failOn: 'warning', limitInputPixels: MAX_PIXELS, pages: 1 });
}

async function normalizeAvatar(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw imageError(400, 'Selecciona una imagen para tu avatar.');
  }
  if (buffer.length > MAX_AVATAR_BYTES) {
    throw imageError(413, 'La imagen supera el tamaño máximo de 5 MB.');
  }

  const format = detectFormat(buffer);
  if (!format) {
    throw imageError(415, 'Formato no permitido. Usa una imagen JPEG, PNG o WebP.');
  }

  let metadata;
  try {
    metadata = await decoder(buffer).metadata();
  } catch (error) {
    throw decodeFailure(error);
  }

  if (metadata.format !== format || !ALLOWED_FORMATS.includes(metadata.format)) {
    throw imageError(415, 'El contenido del archivo no corresponde a una imagen permitida.');
  }
  const { width = 0, height = 0 } = metadata;
  if (width > MAX_DIMENSION || height > MAX_DIMENSION || width * height > MAX_PIXELS) {
    throw imageError(413, `La imagen supera las dimensiones máximas de ${MAX_DIMENSION} x ${MAX_DIMENSION} píxeles.`);
  }
  if (width < MIN_DIMENSION || height < MIN_DIMENSION) {
    throw imageError(400, `La imagen debe medir al menos ${MIN_DIMENSION} x ${MIN_DIMENSION} píxeles.`);
  }

  try {
    const output = await decoder(buffer)
      .autoOrient()
      .resize(OUTPUT_SIZE, OUTPUT_SIZE, { fit: 'cover' })
      .webp({ quality: 85 })
      .toBuffer();
    return { buffer: output, format: 'webp', width: OUTPUT_SIZE, height: OUTPUT_SIZE };
  } catch (error) {
    // Decodificacion completa fallida: archivo truncado, corrupto o excesivo.
    throw decodeFailure(error);
  }
}

module.exports = {
  normalizeAvatar,
  detectFormat,
  MAX_AVATAR_BYTES,
  MAX_DIMENSION,
  MAX_PIXELS,
  MIN_DIMENSION,
  OUTPUT_SIZE,
};

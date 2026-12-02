const { test } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const avatarImageService = require('../src/services/avatarImageService');
const { images } = require('./helpers/avatar');

// RACE-65: validacion del contenido real de la imagen (sin red ni BD).
test('RACE-65 acepta JPEG, PNG y WebP reales y los recodifica a WebP 512x512 sin metadatos', async () => {
  const fixtures = await images();
  const exif = await sharp(fixtures.jpeg).metadata();
  assert.ok(exif.exif, 'la imagen de prueba debe contener EXIF');

  for (const name of ['jpeg', 'png', 'webp']) {
    const result = await avatarImageService.normalizeAvatar(fixtures[name]);
    const metadata = await sharp(result.buffer).metadata();
    assert.equal(metadata.format, 'webp', name);
    assert.equal(metadata.width, 512);
    assert.equal(metadata.height, 512);
    assert.equal(metadata.exif, undefined, `${name} no debe conservar EXIF`);
    assert.equal(metadata.icc, undefined);
    assert.equal(result.buffer.includes('DATO-PERSONAL-EXIF'), false);
  }
});

test('RACE-65 neutraliza archivos poliglotas al recodificar', async () => {
  const { polyglot } = await images();
  const result = await avatarImageService.normalizeAvatar(polyglot);
  assert.equal(result.buffer.includes('<script>'), false);
});

test('RACE-65 rechaza archivos vacios, enormes, falsos, corruptos y formatos activos', async () => {
  const fixtures = await images();
  const cases = [
    ['vacio', Buffer.alloc(0), 400],
    ['sin buffer', undefined, 400],
    ['supera 5 MB', Buffer.alloc(avatarImageService.MAX_AVATAR_BYTES + 1, 0xff), 413],
    ['SVG con script', fixtures.svg, 415],
    ['HTML', fixtures.html, 415],
    ['ejecutable renombrado', fixtures.exe, 415],
    ['GIF no permitido', fixtures.gif, 415],
    ['JPEG truncado', fixtures.truncatedJpeg, 400],
    ['PNG truncado', fixtures.truncatedPng, 400],
    ['PNG corrupto', fixtures.corruptPng, 400],
    ['demasiado pequeña', fixtures.tiny, 400],
    ['bomba de descompresion', fixtures.bomb, 413],
  ];
  for (const [name, buffer, status] of cases) {
    await assert.rejects(avatarImageService.normalizeAvatar(buffer), { status }, name);
  }
});

test('RACE-65 detecta el tipo por la firma binaria, no por nombre ni MIME', async () => {
  const fixtures = await images();
  assert.equal(avatarImageService.detectFormat(fixtures.jpeg), 'jpeg');
  assert.equal(avatarImageService.detectFormat(fixtures.png), 'png');
  assert.equal(avatarImageService.detectFormat(fixtures.webp), 'webp');
  assert.equal(avatarImageService.detectFormat(fixtures.svg), null);
  assert.equal(avatarImageService.detectFormat(fixtures.exe), null);
  // Firma PNG con contenido de otro formato: la decodificacion lo descubre.
  const disguised = Buffer.concat([fixtures.png.subarray(0, 8), fixtures.jpeg]);
  await assert.rejects(avatarImageService.normalizeAvatar(disguised), { status: 400 });
});

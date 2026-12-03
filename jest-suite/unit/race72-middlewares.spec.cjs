const jwt = require('jsonwebtoken');
const sharp = require('sharp');

const AdminLock = require('../../src/models/adminLockModel');
const User = require('../../src/models/userModel');
const authService = require('../../src/services/authService');
const userAdminService = require('../../src/services/userAdminService');
const userService = require('../../src/services/userService');
const cloudinaryService = require('../../src/services/cloudinaryService');
const { normalizeAvatar } = require('../../src/services/avatarImageService');
const { cloudinaryConfig, verifyCloudinary } = require('../../src/config/cloudinary');
const connectDatabase = require('../../src/config/database');
const loadEnvironment = require('../../src/config/environment');
const errorHandler = require('../../src/middlewares/errorHandler');
const notFound = require('../../src/middlewares/notFound');
const { apiCors, allowedOrigins } = require('../../src/middlewares/apiCors');
const { createAuthLimiter, securityHeaders } = require('../../src/middlewares/security');
const { objectId, pagination } = require('../../src/services/queryValidation');

const userId = '507f1f77bcf86cd799439011';
const claims = { algorithm: 'HS256', subject: userId, issuer: 'racetrack-api', audience: 'racetrack-client' };

function fakeResponse() {
  const res = { headers: {}, statusCode: 200, body: undefined, headersSent: false };
  res.set = (name, value) => {
    Object.assign(res.headers, typeof name === 'object' ? name : { [name]: value });
    return res;
  };
  res.vary = jest.fn();
  res.status = code => { res.statusCode = code; return res; };
  res.json = body => { res.body = body; return res; };
  res.sendStatus = code => { res.statusCode = code; return res; };
  return res;
}

describe('RACE-72 - Middlewares, configuración y validaciones', () => {
  const environment = { ...process.env };

  beforeEach(() => {
    process.env.JWT_SECRET = 'clave-ficticia-solo-para-pruebas-de-jest';
  });

  afterEach(() => {
    process.env = { ...environment };
    jest.restoreAllMocks();
  });

  describe('errorHandler', () => {
    test.each([
      ['correo duplicado', { code: 11000, keyPattern: { email: 1 } }, 409, 'Ya existe un usuario con ese correo'],
      ['inscripción duplicada', { code: 11000, keyPattern: { event: 1 } }, 409, 'El participante ya tiene una inscripcion activa en este evento'],
      ['validación de Mongoose', { name: 'ValidationError', message: 'Dato inválido' }, 400, 'Dato inválido'],
      ['JSON mal formado', { status: 400, type: 'entity.parse.failed', message: 'detalle interno' }, 400, 'El cuerpo de la solicitud contiene JSON inválido.'],
      ['cuerpo demasiado grande', { status: 413, message: 'detalle interno' }, 413, 'La solicitud supera el tamaño permitido.'],
      ['error de negocio', { status: 403, message: 'Sin permiso' }, 403, 'Sin permiso'],
      ['error inesperado, sin revelar el detalle', { message: 'detalle interno' }, 500, 'Error interno del servidor'],
    ])('traduce %s', (_, error, status, message) => {
      const res = fakeResponse();
      errorHandler(error, {}, res, jest.fn());
      expect(res.statusCode).toBe(status);
      expect(res.body).toEqual({ status: 'error', message });
    });

    test('delega si la respuesta ya comenzó', () => {
      const next = jest.fn();
      const error = new Error('tarde');
      const res = Object.assign(fakeResponse(), { headersSent: true });
      errorHandler(error, {}, res, next);
      expect(next).toHaveBeenCalledWith(error);
      expect(res.body).toBeUndefined();
    });

    test('una ruta desconocida genera un 404', () => {
      const next = jest.fn();
      notFound({}, {}, next);
      expect(next.mock.calls[0][0]).toMatchObject({ status: 404, message: 'Ruta no encontrada' });
    });
  });

  describe('límite de intentos', () => {
    const send = (limiter, ip, method = 'POST') => {
      const res = fakeResponse();
      const next = jest.fn();
      limiter({ method, ip }, res, next);
      return { res, passed: next.mock.calls.length === 1 };
    };

    test('bloquea al superar el límite y permite de nuevo al terminar la ventana', () => {
      let time = 0;
      const limiter = createAuthLimiter({ limit: 2, windowMs: 60000, now: () => time });
      expect(send(limiter, 'a').passed).toBe(true);
      expect(send(limiter, 'a').passed).toBe(true);

      time = 15000;
      const blocked = send(limiter, 'a');
      expect(blocked.passed).toBe(false);
      expect(blocked.res.statusCode).toBe(429);
      expect(blocked.res.headers['Retry-After']).toBe('45');
      expect(send(limiter, 'b').passed).toBe(true);

      time = 60000;
      expect(send(limiter, 'a').passed).toBe(true);
    });

    test('no cuenta las consultas GET', () => {
      const limiter = createAuthLimiter({ limit: 1 });
      expect([1, 2, 3].every(() => send(limiter, 'a', 'GET').passed)).toBe(true);
      expect(send(limiter, 'a').passed).toBe(true);
    });

    test('rechaza clientes nuevos cuando el registro está lleno', () => {
      const limiter = createAuthLimiter({ maxKeys: 1 });
      expect(send(limiter, 'a').passed).toBe(true);
      expect(send(limiter, 'b').res.statusCode).toBe(429);
    });
  });

  describe('cabeceras y CORS', () => {
    test('la API no se guarda en caché y HTTPS activa HSTS', () => {
      const api = fakeResponse();
      securityHeaders({ path: '/api/v1/events', secure: true }, api, jest.fn());
      expect(api.headers['Cache-Control']).toBe('no-store');
      expect(api.headers['Strict-Transport-Security']).toBe('max-age=31536000');

      const page = fakeResponse();
      securityHeaders({ path: '/', secure: false }, page, jest.fn());
      expect(page.headers['X-Frame-Options']).toBe('DENY');
      expect(page.headers).not.toHaveProperty('Cache-Control');
      expect(page.headers).not.toHaveProperty('Strict-Transport-Security');
    });

    const origin = 'https://frontend.example.com';
    const cors = (method, headers) => {
      process.env.ALLOWED_ORIGINS = origin;
      const res = fakeResponse();
      const next = jest.fn();
      apiCors({ method, get: name => headers[name] }, res, next);
      return { res, next };
    };

    test('autoriza el origen configurado y no el ajeno', () => {
      expect(cors('GET', { Origin: origin }).res.headers['Access-Control-Allow-Origin']).toBe(origin);

      const other = cors('GET', { Origin: 'https://ajeno.example.com' });
      expect(other.res.headers).not.toHaveProperty('Access-Control-Allow-Origin');
      expect(other.next).toHaveBeenCalledTimes(1);

      expect(cors('GET', {}).next).toHaveBeenCalledTimes(1);
    });

    test.each([
      ['PATCH con Authorization', origin, 'PATCH', 'authorization', 204],
      ['método no permitido', origin, 'PUT', '', 403],
      ['cabecera no permitida', origin, 'POST', 'x-privada', 403],
      ['origen ajeno', 'https://ajeno.example.com', 'POST', 'content-type', 403],
    ])('preflight: %s', (_, from, method, headers, status) => {
      const { res, next } = cors('OPTIONS', {
        Origin: from, 'Access-Control-Request-Method': method, 'Access-Control-Request-Headers': headers,
      });
      expect(res.statusCode).toBe(status);
      expect(next).not.toHaveBeenCalled();
    });

    test.each(['*', 'http://example.com', 'https://example.com/ruta'])('rechaza el origen configurado %s', value => {
      expect(() => allowedOrigins(value)).toThrow(/ALLOWED_ORIGINS/);
    });
  });

  describe('paginación e identificadores', () => {
    test('usa valores por defecto y calcula el desplazamiento', () => {
      expect(pagination()).toEqual({ page: 1, limit: 20, skip: 0 });
      expect(pagination({ page: '3', limit: '10' })).toEqual({ page: 3, limit: 10, skip: 20 });
    });

    test.each([{ page: '0' }, { page: '-1' }, { page: '1.5' }, { limit: '101' }, { page: '10001' }, { page: ['1', '2'] }])(
      'rechaza la paginación %j', query => {
        expect(() => pagination(query)).toThrow(expect.objectContaining({ status: 400 }));
      });

    test.each(['123', null, { $ne: null }])('rechaza el identificador %j', value => {
      expect(() => objectId(value)).toThrow(expect.objectContaining({ status: 400 }));
    });
  });

  describe('token JWT', () => {
    const activeUser = { _id: userId, name: 'Corredor', email: 'corredor@example.com', active: true };

    test('acepta un token válido de un usuario activo', async () => {
      jest.spyOn(User, 'findById').mockResolvedValue(activeUser);
      const token = jwt.sign({}, process.env.JWT_SECRET, { ...claims, expiresIn: '1h' });
      await expect(authService.authenticate(token)).resolves.toEqual({
        id: userId, name: 'Corredor', email: 'corredor@example.com', role: 'corredor', avatar: null,
      });
    });

    test.each([
      ['vencido', { expiresIn: -10 }],
      ['de otro emisor', { issuer: 'otro' }],
      ['para otra audiencia', { audience: 'otra' }],
      ['con otro algoritmo', { algorithm: 'HS384' }],
      ['con un sujeto que no es un ID', { subject: 'admin' }],
    ])('rechaza un token %s sin consultar la base', async (_, change) => {
      const find = jest.spyOn(User, 'findById').mockResolvedValue(activeUser);
      const token = jwt.sign({}, process.env.JWT_SECRET, { ...claims, ...change });
      await expect(authService.authenticate(token)).rejects.toMatchObject({ status: 401 });
      expect(find).not.toHaveBeenCalled();
    });

    test('rechaza un token firmado con otra clave', async () => {
      const find = jest.spyOn(User, 'findById').mockResolvedValue(activeUser);
      const token = jwt.sign({}, 'otra-clave-ficticia-de-mas-de-32-bytes', claims);
      await expect(authService.authenticate(token)).rejects.toMatchObject({ status: 401 });
      expect(find).not.toHaveBeenCalled();
    });

    test('exige una clave de al menos 32 bytes', async () => {
      process.env.JWT_SECRET = 'corta';
      await expect(authService.authenticate('x')).rejects.toThrow('JWT_SECRET debe contener al menos 32 bytes');
    });
  });

  describe('perfil (RACE-64)', () => {
    test('responde 401 si la cuenta se desactiva después de autenticarse', async () => {
      const update = jest.spyOn(User, 'findOneAndUpdate').mockResolvedValue(null);
      await expect(userService.updateProfile(userId, { name: 'Corredor' })).rejects.toMatchObject({ status: 401 });
      expect(update.mock.calls[0][0]).toEqual({ _id: userId, active: true });
    });

    test.each([undefined, null, 'texto', ['name']])('rechaza %j como datos de perfil', async data => {
      const update = jest.spyOn(User, 'findOneAndUpdate').mockResolvedValue(null);
      await expect(userService.updateProfile(userId, data)).rejects.toMatchObject({ status: 400 });
      expect(update).not.toHaveBeenCalled();
    });
  });

  // El resto de la administración está en race68-users.spec.cjs y test/user-admin.test.js.
  describe('administración de usuarios (RACE-68)', () => {
    test.each([undefined, null, 'texto', ['name']])('rechaza %j como cambios sin abrir una transacción', async data => {
      const lock = jest.spyOn(AdminLock, 'updateOne');
      await expect(userAdminService.updateUser(userId, '507f1f77bcf86cd799439012', data))
        .rejects.toMatchObject({ status: 400, message: 'Datos de usuario inválidos' });
      expect(lock).not.toHaveBeenCalled();
    });
  });

  // Sin red ni credenciales reales: la petición al proveedor se sustituye.
  describe('Cloudinary (RACE-63)', () => {
    const env = {
      CLOUDINARY_CLOUD_NAME: ' nube-ficticia ', CLOUDINARY_API_KEY: 'llave-ficticia', CLOUDINARY_API_SECRET: 'secreto-ficticio',
    };
    const reply = (ok, status, body) => jest.fn().mockResolvedValue({ ok, status, json: async () => body });

    test('limpia los valores y exige HTTPS', () => {
      expect(cloudinaryConfig(env)).toEqual({
        cloud_name: 'nube-ficticia', api_key: 'llave-ficticia', api_secret: 'secreto-ficticio', secure: true,
      });
    });

    test.each([
      ['sin nombre de nube', { CLOUDINARY_CLOUD_NAME: undefined }],
      ['sin llave', { CLOUDINARY_API_KEY: ' ' }],
      ['sin secreto', { CLOUDINARY_API_SECRET: '' }],
      ['con un nombre que altera la URL', { CLOUDINARY_CLOUD_NAME: '../otra' }],
    ])('no consulta al proveedor %s', async (_, change) => {
      const request = reply(true, 200, { status: 'ok' });
      await expect(verifyCloudinary({ env: { ...env, ...change }, request })).rejects.toThrow(/Completa CLOUDINARY/);
      expect(request).not.toHaveBeenCalled();
    });

    test('confirma la conexión sin devolver la llave ni el secreto', async () => {
      const request = reply(true, 200, { status: 'ok' });
      const report = await verifyCloudinary({ env, request });
      expect(request.mock.calls[0][0]).toBe('https://api.cloudinary.com/v1_1/nube-ficticia/ping');
      expect(report).toEqual({ status: 'passed', cloudName: 'nube-ficticia', checkedAt: expect.any(String) });
    });

    test.each([
      ['un rechazo HTTP', reply(false, 401, { error: 'secreto-ficticio' }), 'Cloudinary rechazó la comprobación (HTTP 401).'],
      ['una respuesta sin confirmación', reply(true, 200, { status: 'otro' }), 'Cloudinary no confirmó disponibilidad.'],
    ])('informa %s con un mensaje propio', async (_, request, message) => {
      await expect(verifyCloudinary({ env, request })).rejects.toThrow(new Error(message));
    });
  });

  describe('imágenes de avatar (RACE-65)', () => {
    const env = { CLOUDINARY_CLOUD_NAME: 'nube-ficticia', CLOUDINARY_API_KEY: 'llave-ficticia', CLOUDINARY_API_SECRET: 'secreto-ficticio' };
    const publicId = `racetrack/avatars/${userId}/${'a'.repeat(24)}`;
    const stored = {
      public_id: publicId, resource_type: 'image',
      secure_url: `https://res.cloudinary.com/nube-ficticia/image/upload/v1/${publicId}.webp`,
    };
    const reply = (body, ok = true) => jest.fn().mockResolvedValue({ ok, json: async () => body });
    const upload = request => cloudinaryService.uploadImage({ buffer: Buffer.from('imagen'), publicId }, { env, request });
    const blank = (width, height) => sharp({ create: { width, height, channels: 3, background: '#000' } }).png().toBuffer();

    test.each([
      ['demasiado pequeña', 31, 40, 400],
      ['demasiado ancha', 6001, 32, 413],
    ])('rechaza una imagen %s', async (_, width, height, status) => {
      await expect(normalizeAvatar(await blank(width, height))).rejects.toMatchObject({ status });
    });

    test.each([
      ['ausente', undefined, 400],
      ['de más de 5 MB', Buffer.alloc(5 * 1024 * 1024 + 1), 413],
      ['con firma PNG y contenido dañado', Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(100)]), 400],
    ])('rechaza un archivo %s', async (_, buffer, status) => {
      await expect(normalizeAvatar(buffer)).rejects.toMatchObject({ status });
    });

    test('firma la carga sin enviar el secreto', async () => {
      const request = reply(stored);
      await expect(upload(request)).resolves.toEqual({ url: stored.secure_url, publicId });
      const [url, { body }] = request.mock.calls[0];
      expect(url).toBe('https://api.cloudinary.com/v1_1/nube-ficticia/image/upload');
      const { file, api_key, signature, ...signed } = Object.fromEntries(body);
      expect(api_key).toBe('llave-ficticia');
      expect(signature).toBe(cloudinaryService.sign(signed, 'secreto-ficticio'));
      expect(Object.values(signed)).not.toContain('secreto-ficticio');
      expect(file.type).toBe('image/webp');
    });

    test.each([
      ['otro identificador', { ...stored, public_id: 'ajeno' }],
      ['una URL de otro dominio', { ...stored, secure_url: 'https://ajeno.example.com/a.webp' }],
      ['un recurso que no es imagen', { ...stored, resource_type: 'raw' }],
    ])('desconfía de una respuesta con %s', async (_, body) => {
      await expect(upload(reply(body))).rejects.toMatchObject({ status: 502, mayExist: true });
    });

    test('distingue un rechazo de una respuesta perdida', async () => {
      const refused = await upload(reply({ error: 'secreto-ficticio' }, false)).catch(error => error);
      expect(refused).toMatchObject({ status: 502 });
      expect(refused.mayExist).toBeUndefined();
      expect(refused.message).not.toContain('secreto-ficticio');

      const unreadable = jest.fn().mockResolvedValue({ ok: true, json: async () => { throw new Error('no es JSON'); } });
      for (const request of [jest.fn().mockRejectedValue(new Error('sin red')), unreadable]) {
        await expect(upload(request)).rejects.toMatchObject({ status: 502, mayExist: true });
      }
    });

    test('sin configuración responde 503 y no usa la red', async () => {
      const request = reply(stored);
      await expect(cloudinaryService.uploadImage({ buffer: Buffer.from('x'), publicId }, { env: {}, request }))
        .rejects.toMatchObject({ status: 503 });
      expect(request).not.toHaveBeenCalled();
    });

    test('al eliminar acepta que el recurso ya no exista', async () => {
      const destroy = body => cloudinaryService.destroyImage(publicId, { env, request: reply(body) });
      await expect(destroy({ result: 'ok' })).resolves.toBe('ok');
      await expect(destroy({ result: 'not found' })).resolves.toBe('not found');
      await expect(destroy({ result: 'error' })).rejects.toMatchObject({ status: 502 });
    });

    test('solo reconoce como propias las imágenes del mismo usuario', () => {
      expect(cloudinaryService.ownsAvatar(userId, cloudinaryService.avatarPublicId(userId))).toBe(true);
      expect(cloudinaryService.ownsAvatar('507f1f77bcf86cd799439012', publicId)).toBe(false);
      expect(() => cloudinaryService.avatarPublicId('../otro')).toThrow('Identificador de usuario invalido');
    });
  });

  describe('arranque', () => {
    test('rechaza un ambiente desconocido', () => {
      process.env.NODE_ENV = 'desconocido';
      expect(() => loadEnvironment()).toThrow('NODE_ENV invalido: desconocido');
    });

    test('no intenta conectar sin MONGODB_URI', async () => {
      process.env.MONGODB_URI = ' ';
      await expect(connectDatabase()).rejects.toThrow('MONGODB_URI es obligatoria');
    });
  });
});

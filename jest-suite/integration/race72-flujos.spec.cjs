/**
 * RACE-72 - Flujos completos de la API contra una réplica MongoDB temporal.
 * Arranca el servidor real (src/server.js). No usa Atlas ni datos compartidos.
 */
const crypto = require('node:crypto');
const os = require('node:os');
const mongoose = require('mongoose');
const sharp = require('sharp');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const startServer = require('../../src/server');
const Event = require('../../src/models/eventModel');
const Registration = require('../../src/models/registrationModel');
const Result = require('../../src/models/resultModel');
const User = require('../../src/models/userModel');
const cloudinaryService = require('../../src/services/cloudinaryService');

const PASSWORD = 'Clave-ficticia-72';
const MISSING_ID = '507f1f77bcf86cd799439099';
const environment = { ...process.env };

let mongo;
let server;
let base;
let organizer;
let rival;
let ana;
let luis;
let sara;
let category;

async function call(method, path, { token, body } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

// La API limita a 20 los POST de usuarios: estas cuentas se crean una sola vez.
// El registro público siempre crea corredores (RACE-66): el primer rol de
// organizador se asigna en la base, como se hace al preparar un ambiente.
async function createAccount(name, role = 'corredor') {
  const email = `${name.toLowerCase()}@example.com`;
  const registered = await call('POST', '/users/register', { body: { name, email, password: PASSWORD } });
  expect(registered.status).toBe(201);
  if (role !== 'corredor') await User.updateOne({ email }, { role });
  const login = await call('POST', '/users/login', { body: { email, password: PASSWORD } });
  expect(login.status).toBe(200);
  return { id: login.body.data.user.id, email, token: login.body.data.token };
}

async function createEvent(changes = {}) {
  const { status, body } = await call('POST', '/events', {
    token: organizer.token,
    body: {
      name: 'Carrera RACE-72',
      date: new Date(Date.now() + 864e5).toISOString(),
      location: 'Mocoa',
      distance: 5,
      capacity: 10,
      ...changes,
    },
  });
  expect(status).toBe(201);
  return body.data.id;
}

const enroll = (runner, eventId, categoryId = category) =>
  call('POST', '/registrations', { token: runner.token, body: { eventId, categoryId } });

const addResult = (registrationId, eventId, timeMs, token = organizer.token) =>
  call('POST', '/results', { token, body: { eventId, registrationId, timeMs } });

const registeredCount = async id => (await Event.findById(id).lean()).registeredCount;

beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ binary: { version: '7.0.14' }, replSet: { count: 1 } });
  Object.assign(process.env, {
    MONGODB_URI: mongo.getUri(),
    MONGODB_DB: 'racetrack_test_race72',
    JWT_SECRET: crypto.randomBytes(48).toString('hex'),
    JWT_EXPIRES_IN: '1h',
    ALLOWED_ORIGINS: '',
    PORT: '0',
  });
  jest.spyOn(console, 'log').mockImplementation(() => {});
  // El driver de MongoDB carga `os` con import(), que Jest no admite sin opciones
  // experimentales. Se le entrega el mismo módulo; la conexión sigue siendo real.
  const connect = mongoose.connect.bind(mongoose);
  jest.spyOn(mongoose, 'connect')
    .mockImplementation((uri, options) => connect(uri, { ...options, runtimeAdapters: { os } }));
  server = await startServer();
  expect(mongoose.connection.host).toBe('127.0.0.1');
  await Promise.all([User.init(), Registration.init()]);
  base = `http://127.0.0.1:${server.address().port}/api/v1`;

  organizer = await createAccount('Organizador', 'organizador');
  rival = await createAccount('Rival', 'organizador');
  ana = await createAccount('Ana');
  luis = await createAccount('Luis');
  sara = await createAccount('Sara');
  const created = await call('POST', '/categories', { token: organizer.token, body: { name: 'Abierta' } });
  expect(created.status).toBe(201);
  category = created.body.data._id;
}, 180000);

afterAll(async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
  process.env = environment;
  jest.restoreAllMocks();
});

describe('RACE-72 - Usuarios y sesión', () => {
  test('guarda la contraseña cifrada y nunca la devuelve', async () => {
    const stored = await User.findOne({ email: ana.email }).select('+passwordHash').lean();
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$12\$/);

    const me = await call('GET', '/users/me', { token: ana.token });
    expect(me.status).toBe(200);
    expect(me.body.data.user).toEqual({
      id: ana.id, name: 'Ana', email: ana.email, role: 'corredor', avatar: null,
    });
  });

  test('rechaza un correo repetido aunque cambien las mayúsculas', async () => {
    const { status, body } = await call('POST', '/users/register', {
      body: { name: 'Otra Ana', email: 'ANA@example.com', password: PASSWORD },
    });
    expect(status).toBe(409);
    expect(body.message).toBe('Ya existe un usuario con ese correo');
  });

  test.each([
    ['nombre corto', { name: 'A' }],
    ['correo inválido', { email: 'sin-arroba' }],
    ['contraseña corta', { password: '1234567' }],
    ['contraseña de más de 72 bytes', { password: 'ñ'.repeat(40) }],
  ])('rechaza el registro con %s', async (_, change) => {
    const before = await User.countDocuments();
    const { status } = await call('POST', '/users/register', {
      body: { name: 'Nueva', email: 'nueva@example.com', password: PASSWORD, ...change },
    });
    expect(status).toBe(400);
    expect(await User.countDocuments()).toBe(before);
  });

  test('responde igual ante contraseña incorrecta y correo inexistente', async () => {
    const wrong = await call('POST', '/users/login', { body: { email: ana.email, password: 'incorrecta' } });
    const unknown = await call('POST', '/users/login', { body: { email: 'nadie@example.com', password: PASSWORD } });
    expect(wrong.status).toBe(401);
    expect(unknown).toEqual(wrong);
  });

  test('una cuenta desactivada pierde el acceso con su token vigente', async () => {
    await User.updateOne({ _id: sara.id }, { active: false });
    try {
      expect((await call('GET', '/users/me', { token: sara.token })).status).toBe(401);
      expect((await call('POST', '/users/login', { body: { email: sara.email, password: PASSWORD } })).status).toBe(401);
    } finally {
      await User.updateOne({ _id: sara.id }, { active: true });
    }
  });
});

describe('RACE-72 - Edición del perfil (RACE-64)', () => {
  const stored = id => User.findById(id).select('+passwordHash').lean();

  test('cambia solo el nombre de la cuenta autenticada y lo conserva', async () => {
    const before = await stored(luis.id);
    const otherBefore = await stored(ana.id);

    const edited = await call('PATCH', '/users/me', { token: luis.token, body: { name: '  Luis Editado  ' } });
    expect(edited.status).toBe(200);
    expect(edited.body.data.user).toMatchObject({ id: luis.id, name: 'Luis Editado', email: luis.email });
    expect(edited.body.data.user).not.toHaveProperty('passwordHash');

    const me = await call('GET', '/users/me', { token: luis.token });
    expect(me.body.data.user.name).toBe('Luis Editado');

    const after = await stored(luis.id);
    expect(after).toEqual({ ...before, name: 'Luis Editado', updatedAt: after.updatedAt });
    expect(await stored(ana.id)).toEqual(otherBefore);
  });

  test.each([
    ['cuerpo vacío', {}],
    ['nombre corto', { name: ' A ' }],
    ['nombre de más de 100 caracteres', { name: 'a'.repeat(101) }],
    ['operador en lugar de texto', { name: { $ne: null } }],
    ['correo', { email: 'cambio@example.com' }],
    ['contraseña cifrada', { name: 'Válido', passwordHash: 'inyectado' }],
    ['estado de la cuenta', { name: 'Válido', active: false }],
    ['identificador ajeno', { name: 'Válido', id: MISSING_ID }],
  ])('rechaza la edición con %s sin escribir', async (_, body) => {
    const before = await stored(luis.id);
    expect((await call('PATCH', '/users/me', { token: luis.token, body })).status).toBe(400);
    expect(await stored(luis.id)).toEqual(before);
  });

  test('exige una sesión válida', async () => {
    const before = await stored(luis.id);
    for (const token of [undefined, 'no-es-jwt']) {
      expect((await call('PATCH', '/users/me', { token, body: { name: 'Sin permiso' } })).status).toBe(401);
    }
    expect(await stored(luis.id)).toEqual(before);
  });
});

// Cloudinary se sustituye: ninguna prueba sale a la red.
describe('RACE-72 - Avatar (RACE-65)', () => {
  const cloud = 'https://res.cloudinary.com/nube-ficticia/image/upload/';
  const avatarOf = async id => (await User.findById(id).lean()).avatar;
  let png;
  let uploaded;
  let destroyed;

  async function send(token, files) {
    const form = new FormData();
    for (const [field, content] of files) form.append(field, new Blob([content], { type: 'image/png' }), 'foto.png');
    const response = await fetch(`${base}/users/me/avatar`, {
      method: 'PATCH', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form,
    });
    return { status: response.status, body: await response.json() };
  }

  beforeAll(async () => {
    png = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#2a7a4f' } }).png().toBuffer();
  });

  beforeEach(() => {
    uploaded = jest.spyOn(cloudinaryService, 'uploadImage')
      .mockImplementation(async ({ publicId }) => ({ url: `${cloud}${publicId}.webp`, publicId }));
    destroyed = jest.spyOn(cloudinaryService, 'destroyImage').mockResolvedValue('ok');
  });

  afterEach(() => {
    uploaded.mockRestore();
    destroyed.mockRestore();
  });

  test('guarda la foto recodificada y al sustituirla elimina solo la anterior', async () => {
    const first = await send(sara.token, [['avatar', png]]);
    expect(first.status).toBe(200);
    const previous = await avatarOf(sara.id);
    expect(first.body.data.user).toEqual({
      id: sara.id, name: 'Sara', email: sara.email, role: 'corredor', avatar: { url: previous.url },
    });
    expect(previous.publicId).toContain(sara.id);
    expect(await sharp(uploaded.mock.calls[0][0].buffer).metadata()).toMatchObject({ format: 'webp', width: 512, height: 512 });
    expect(destroyed).not.toHaveBeenCalled();

    expect((await send(sara.token, [['avatar', png]])).status).toBe(200);
    const current = await avatarOf(sara.id);
    expect(current.publicId).not.toBe(previous.publicId);
    expect(destroyed.mock.calls).toEqual([[previous.publicId]]);

    const me = await call('GET', '/users/me', { token: sara.token });
    expect(me.body.data.user.avatar).toEqual({ url: current.url });
    expect(await avatarOf(ana.id)).toBeUndefined();
  });

  test.each([
    ['sin archivo', () => [], 400],
    ['archivo vacío', () => [['avatar', '']], 400],
    ['otro campo', () => [['foto', png]], 400],
    ['dos archivos', () => [['avatar', png], ['avatar', png]], 400],
    ['HTML con nombre de imagen', () => [['avatar', '<html><script>alert(1)</script></html>']], 415],
    ['imagen truncada', () => [['avatar', png.subarray(0, png.length - 30)]], 400],
    ['más de 5 MB', () => [['avatar', Buffer.alloc(5 * 1024 * 1024 + 1)]], 413],
  ])('rechaza la carga con %s sin llegar al proveedor', async (_, files, status) => {
    const before = await avatarOf(sara.id);
    expect((await send(sara.token, files())).status).toBe(status);
    expect(uploaded).not.toHaveBeenCalled();
    expect(await avatarOf(sara.id)).toEqual(before);
  });

  test('exige sesión y formato multipart', async () => {
    expect((await send(undefined, [['avatar', png]])).status).toBe(401);
    expect((await call('PATCH', '/users/me/avatar', { token: sara.token, body: { avatar: 'x' } })).status).toBe(415);
    expect(uploaded).not.toHaveBeenCalled();
  });

  test('rechaza un multipart sin delimitador', async () => {
    const response = await fetch(`${base}/users/me/avatar`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${sara.token}`, 'Content-Type': 'multipart/form-data' },
      body: 'x',
    });
    expect(response.status).toBe(400);
    expect((await response.json()).message).toBe('La solicitud multipart no es válida.');
    expect(uploaded).not.toHaveBeenCalled();
  });

  test('si el proveedor falla, conserva la foto vigente', async () => {
    const before = await avatarOf(sara.id);
    uploaded.mockRejectedValueOnce(Object.assign(new Error('No disponible'), { status: 502 }));
    expect((await send(sara.token, [['avatar', png]])).status).toBe(502);
    expect(destroyed).not.toHaveBeenCalled();

    // Si la imagen pudo quedar almacenada, se intenta retirar.
    uploaded.mockRejectedValueOnce(Object.assign(new Error('Sin respuesta'), { status: 502, mayExist: true }));
    expect((await send(sara.token, [['avatar', png]])).status).toBe(502);
    expect(destroyed.mock.calls).toEqual([[uploaded.mock.calls[1][0].publicId]]);
    expect(await avatarOf(sara.id)).toEqual(before);
  });

  test.each([
    ['MongoDB falla', () => Promise.reject(new Error('detalle interno')), 500],
    ['la cuenta se desactiva durante la carga', () => Promise.resolve(null), 401],
  ])('si %s, retira la imagen recién subida', async (_, outcome, status) => {
    const before = await avatarOf(sara.id);
    const update = jest.spyOn(User, 'findOneAndUpdate').mockImplementationOnce(outcome);
    try {
      const response = await send(sara.token, [['avatar', png]]);
      expect(response.status).toBe(status);
      expect(response.body.message).not.toContain('detalle interno');
    } finally {
      update.mockRestore();
    }
    expect(destroyed.mock.calls).toEqual([[uploaded.mock.calls[0][0].publicId]]);
    expect(await avatarOf(sara.id)).toEqual(before);
  });

  test('confirma la foto nueva aunque no se pueda borrar la anterior', async () => {
    const before = await avatarOf(sara.id);
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      destroyed.mockRejectedValueOnce(new Error('tiempo agotado'));
      expect((await send(sara.token, [['avatar', png]])).status).toBe(200);
      expect(log).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(log.mock.calls)).not.toContain(sara.email);
    } finally {
      log.mockRestore();
    }
    expect((await avatarOf(sara.id)).publicId).not.toBe(before.publicId);
  });
});

describe('RACE-72 - Categorías', () => {
  test('crea, consulta, edita, filtra y desactiva', async () => {
    const created = await call('POST', '/categories', {
      token: organizer.token, body: { name: ' Juvenil ', description: ' Hasta 17 ' },
    });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ name: 'Juvenil', description: 'Hasta 17', status: 'active' });
    const path = `/categories/${created.body.data._id}`;

    const edited = await call('PATCH', path, {
      token: organizer.token, body: { name: 'Sub 18', description: 'Hasta 18' },
    });
    expect(edited.body.data).toMatchObject({ name: 'Sub 18', description: 'Hasta 18' });

    const deactivated = await call('PATCH', `${path}/deactivate`, { token: organizer.token });
    expect(deactivated.body.data.status).toBe('inactive');
    expect((await call('GET', path)).body.data).toMatchObject({ name: 'Sub 18', status: 'inactive' });

    const active = await call('GET', '/categories?status=active&limit=100');
    expect(active.body.data.map(item => item.name)).toEqual(['Abierta']);
    expect(active.body.pagination).toEqual({ page: 1, limit: 100 });

    const refused = await enroll(ana, await createEvent(), created.body.data._id);
    expect(refused.status).toBe(409);
  });

  test('no permite nombres repetidos al crear ni al editar', async () => {
    const other = await call('POST', '/categories', { token: organizer.token, body: { name: 'Máster (40+)' } });
    expect(other.status).toBe(201);

    const repeated = await call('POST', '/categories', { token: organizer.token, body: { name: 'máster (40+)' } });
    expect(repeated.status).toBe(409);

    const renamed = await call('PATCH', `/categories/${other.body.data._id}`, {
      token: organizer.token, body: { name: 'ABIERTA' },
    });
    expect(renamed.status).toBe(409);
  });

  test.each([
    ['POST', '', { name: 'A' }, 400],
    ['POST', '', { name: 'Válida', description: 5 }, 400],
    ['PATCH', `/${MISSING_ID}`, {}, 400],
    ['PATCH', `/${MISSING_ID}`, { name: 5 }, 400],
    ['PATCH', `/${MISSING_ID}`, { name: 'A' }, 400],
    ['PATCH', `/${MISSING_ID}`, { description: 5 }, 400],
    ['PATCH', `/${MISSING_ID}`, { name: 'No existe' }, 404],
    ['PATCH', `/${MISSING_ID}/deactivate`, undefined, 404],
    ['GET', `/${MISSING_ID}`, undefined, 404],
    ['GET', '/no-es-un-id', undefined, 400],
    ['GET', '?status=otro', undefined, 400],
  ])('%s /categories%s con %j responde %i', async (method, path, body, status) => {
    const token = method === 'GET' ? undefined : organizer.token;
    expect((await call(method, `/categories${path}`, { token, body })).status).toBe(status);
  });
});

describe('RACE-72 - Carreras', () => {
  test('el propietario edita y cancela; ni un corredor ni otro organizador pueden', async () => {
    const id = await createEvent();
    const changes = {
      name: ' Nuevo nombre ', location: ' Sibundoy ', distance: 10, capacity: 20, date: '2030-01-02T08:00:00.000Z',
    };

    // Ana se rechaza por su rol; Rival es organizador, pero no es el propietario.
    for (const { token } of [ana, rival]) {
      expect((await call('PATCH', `/events/${id}`, { token, body: changes })).status).toBe(403);
      expect((await call('PATCH', `/events/${id}/cancel`, { token })).status).toBe(403);
    }
    expect((await call('GET', `/events/${id}`)).body.data).toMatchObject({ name: 'Carrera RACE-72', status: 'active' });

    const edited = await call('PATCH', `/events/${id}`, { token: organizer.token, body: changes });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ ...changes, name: 'Nuevo nombre', location: 'Sibundoy' });
    expect(edited.body.data).not.toHaveProperty('owner');

    const cancelled = await call('PATCH', `/events/${id}/cancel`, { token: organizer.token });
    expect(cancelled.body.data.status).toBe('cancelled');
    expect((await call('PATCH', `/events/${id}/cancel`, { token: organizer.token })).status).toBe(409);
    expect((await call('GET', `/events/${id}`)).body.data.status).toBe('cancelled');

    const list = await call('GET', '/events?status=cancelled');
    expect(list.body.data.events.map(item => item._id)).toEqual([id]);
    expect((await enroll(ana, id)).body.message).toBe('Evento cancelado');
  });

  test.each([
    [{}], [{ owner: MISSING_ID }], [{ registeredCount: 0 }], [{ name: 'A' }], [{ location: ' ' }],
    [{ date: 'ayer' }], [{ distance: -1 }], [{ capacity: 1.5 }],
  ])('rechaza la edición %j sin cambiar la carrera', async body => {
    const id = await createEvent();
    const before = await Event.findById(id).lean();
    expect((await call('PATCH', `/events/${id}`, { token: organizer.token, body })).status).toBe(400);
    expect(await Event.findById(id).lean()).toEqual(before);
  });

  test.each([[{ name: 'A' }], [{ location: '' }], [{ date: 'ayer' }]])('rechaza la creación con %j', async change => {
    const before = await Event.countDocuments();
    const { status } = await call('POST', '/events', {
      token: organizer.token,
      body: { name: 'Carrera', date: '2030-01-01', location: 'Mocoa', distance: 5, capacity: 5, ...change },
    });
    expect(status).toBe(400);
    expect(await Event.countDocuments()).toBe(before);
  });

  test('una carrera inexistente responde 404 en todas sus operaciones', async () => {
    const { token } = organizer;
    const responses = await Promise.all([
      call('GET', `/events/${MISSING_ID}`),
      call('GET', `/events/${MISSING_ID}/ranking`),
      call('GET', `/events/${MISSING_ID}/participants`, { token }),
      call('PATCH', `/events/${MISSING_ID}`, { token, body: { name: 'Nombre' } }),
      call('PATCH', `/events/${MISSING_ID}/cancel`, { token }),
      enroll(ana, MISSING_ID),
      addResult(MISSING_ID, MISSING_ID, 1000),
    ]);
    expect(responses.map(item => item.status)).toEqual(Array(7).fill(404));
  });

  test('rechaza un filtro de estado desconocido', async () => {
    expect((await call('GET', '/events?status=otro')).status).toBe(400);
  });
});

describe('RACE-72 - Inscripciones y cupos', () => {
  test('inscribe, rechaza el duplicado, cancela y permite volver a inscribirse', async () => {
    const id = await createEvent();
    const first = await enroll(ana, id);
    expect(first.status).toBe(201);
    expect((await enroll(ana, id)).status).toBe(409);
    expect(await registeredCount(id)).toBe(1);

    const path = `/registrations/${first.body.data.id}`;
    expect((await call('DELETE', path)).status).toBe(401);
    expect((await call('DELETE', path, { token: luis.token })).status).toBe(403);
    expect(await registeredCount(id)).toBe(1);

    const cancelled = await call('DELETE', path, { token: ana.token });
    expect(cancelled.body.data.status).toBe('cancelled');
    expect((await call('DELETE', path, { token: ana.token })).status).toBe(409);
    expect(await registeredCount(id)).toBe(0);

    expect((await enroll(ana, id)).status).toBe(201);
    expect(await registeredCount(id)).toBe(1);
  });

  test('no se puede cancelar una inscripción inexistente', async () => {
    expect((await call('DELETE', `/registrations/${MISSING_ID}`, { token: ana.token })).status).toBe(404);
  });

  test('con un solo cupo, dos solicitudes simultáneas dejan una inscripción', async () => {
    const id = await createEvent({ capacity: 1 });
    const responses = await Promise.all([enroll(ana, id), enroll(luis, id)]);
    expect(responses.map(item => item.status).sort()).toEqual([201, 409]);
    expect(await registeredCount(id)).toBe(1);
    expect(await Registration.countDocuments({ event: id, status: 'active' })).toBe(1);
    expect((await enroll(sara, id)).body.message).toBe('Cupo agotado');
  });

  test('el cupo no puede bajar del número de inscritos', async () => {
    const id = await createEvent();
    await enroll(ana, id);
    await enroll(luis, id);
    const resize = capacity => call('PATCH', `/events/${id}`, { token: organizer.token, body: { capacity } });
    expect((await resize(1)).status).toBe(409);
    expect((await resize(2)).status).toBe(200);
  });

  test('rechaza una carrera iniciada y una categoría inexistente', async () => {
    const started = await createEvent({ date: '2020-01-01T08:00:00.000Z' });
    expect((await enroll(ana, started)).body.message).toBe('Evento iniciado');
    expect((await enroll(ana, await createEvent(), MISSING_ID)).status).toBe(404);
  });

  test('solo el organizador ve a los participantes activos, sin sus correos', async () => {
    const id = await createEvent();
    await enroll(ana, id);
    const second = await enroll(luis, id);
    await call('DELETE', `/registrations/${second.body.data.id}`, { token: luis.token });

    expect((await call('GET', `/events/${id}/participants`)).status).toBe(401);
    for (const { token } of [ana, rival]) {
      expect((await call('GET', `/events/${id}/participants`, { token })).status).toBe(403);
    }
    const { body } = await call('GET', `/events/${id}/participants`, { token: organizer.token });
    expect(body.data.participants.map(item => item.participant)).toEqual([{ id: ana.id, name: 'Ana' }]);
  });
});

describe('RACE-72 - Resultados y clasificación', () => {
  test('ordena por tiempo, comparte el puesto en un empate y usa el último tiempo', async () => {
    const id = await createEvent();
    const anaRegistration = (await enroll(ana, id)).body.data.id;
    const luisRegistration = (await enroll(luis, id)).body.data.id;
    const saraRegistration = (await enroll(sara, id)).body.data.id;

    expect((await addResult(anaRegistration, id, 1500000)).status).toBe(201);
    expect((await addResult(luisRegistration, id, 1200000)).status).toBe(201);
    expect((await addResult(saraRegistration, id, 1300000)).status).toBe(201);
    // La corrección de Ana debe tener una fecha posterior a su primer tiempo.
    await new Promise(resolve => setTimeout(resolve, 5));
    expect((await addResult(anaRegistration, id, 1200000)).status).toBe(201);

    const { status, body } = await call('GET', `/events/${id}/ranking`);
    expect(status).toBe(200);
    expect(body.data.total).toBe(3);
    expect(body.data.ranking.map(row => [row.rank, row.timeMs])).toEqual([[1, 1200000], [1, 1200000], [3, 1300000]]);
    expect(body.data.ranking[2].participant.name).toBe('Sara');
    expect(body.data.podiumCount).toBe(3);

    const page = await call('GET', `/events/${id}/ranking?category=${category}&page=2&limit=2`);
    expect(page.body.data.ranking.map(row => row.rank)).toEqual([3]);

    const empty = await call('GET', `/events/${id}/ranking?category=${MISSING_ID}`);
    expect(empty.body.data).toMatchObject({ total: 0, ranking: [], podium: [] });
  });

  test('solo registra tiempos válidos del organizador en inscripciones activas', async () => {
    const id = await createEvent();
    const other = await createEvent();
    const registration = (await enroll(ana, id)).body.data.id;

    for (const { token } of [ana, rival]) {
      expect((await addResult(registration, id, 1000, token)).status).toBe(403);
    }
    for (const time of [undefined, 0, -5, 1.5, '1000']) {
      expect((await addResult(registration, id, time)).status).toBe(400);
    }
    expect((await addResult(MISSING_ID, id, 1000)).status).toBe(404);
    expect((await addResult(registration, other, 1000)).status).toBe(409);

    await call('DELETE', `/registrations/${registration}`, { token: ana.token });
    expect((await addResult(registration, id, 1000)).body.message).toBe('La inscripción no está activa');

    await call('PATCH', `/events/${id}/cancel`, { token: organizer.token });
    expect((await addResult(registration, id, 1000)).body.message)
      .toBe('No se pueden registrar resultados de un evento cancelado');
    expect(await Result.countDocuments({ event: id })).toBe(0);
  });
});

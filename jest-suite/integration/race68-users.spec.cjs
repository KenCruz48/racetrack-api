// RACE-68 - Casos Jest reproducibles de administración de usuarios y roles
// (Alexis Erazo). Integración ruta -> authMiddleware (JWT real) ->
// authorizeRoles -> controlador -> servicio, con el modelo User simulado (sin
// base de datos). El rol se lee del "documento" simulado en cada petición,
// igual que en MongoDB. Identificadores y correos ficticios.
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const app = require('../../src/app');
const User = require('../../src/models/userModel');
const AdminLock = require('../../src/models/adminLockModel');

const actorId = '507f1f77bcf86cd799439031';
const targetId = '507f1f77bcf86cd799439032';
const SECRET = crypto.randomBytes(48).toString('hex');

// Documentos simulados: el rol vigente vive aquí, no en el JWT.
let people;
const reset = () => {
  people = {
    [actorId]: { _id: actorId, name: 'Organizadora QA', email: 'org.qa@racetrack.demo.invalid', role: 'organizador', active: true, passwordHash: '$2b$12$hash-ficticio' },
    [targetId]: { _id: targetId, name: 'Corredor QA', email: 'corredor.qa@racetrack.demo.invalid', role: 'corredor', active: true, passwordHash: '$2b$12$hash-ficticio', avatar: { url: 'https://res.cloudinary.com/demo/avatar.webp', publicId: 'racetrack/avatars/interno' } },
  };
};

function chain(value) {
  const result = {
    select: () => result, sort: () => result, skip: () => result, limit: () => result,
    maxTimeMS: () => result, session: () => result,
    lean: () => Promise.resolve(value),
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
  return result;
}

function token(sub = actorId) {
  return jwt.sign({}, SECRET, { algorithm: 'HS256', subject: sub, expiresIn: '1h', issuer: 'racetrack-api', audience: 'racetrack-client' });
}

async function call(method, path, body, bearer = token()) {
  const server = app.listen(0);
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (bearer) headers.Authorization = `Bearer ${bearer}`;
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, text, body: JSON.parse(text) };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

let previousSecret;
beforeAll(() => { previousSecret = process.env.JWT_SECRET; process.env.JWT_SECRET = SECRET; });
afterAll(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });

beforeEach(() => {
  reset();
  jest.spyOn(User, 'findById').mockImplementation((id) => chain(people[String(id)] ? { ...people[String(id)] } : null));
  jest.spyOn(User, 'find').mockImplementation(() => chain(Object.values(people)));
  jest.spyOn(User, 'countDocuments').mockImplementation(() => chain(Object.values(people).length));
  jest.spyOn(AdminLock, 'updateOne').mockResolvedValue({ acknowledged: true });
  jest.spyOn(mongoose.connection, 'transaction').mockImplementation((work) => work({}));
  jest.spyOn(User, 'findOneAndUpdate').mockImplementation((filter, update) => {
    Object.assign(people[String(filter._id)], update.$set);
    return chain({ ...people[String(filter._id)] });
  });
});
afterEach(() => jest.restoreAllMocks());

describe('RACE-68 - Gestión de usuarios y roles: casos Jest reproducibles', () => {
  test('JU-01 el organizador lista usuarios con proyección explícita', async () => {
    const select = jest.fn();
    User.find.mockImplementation(() => {
      const query = chain(Object.values(people));
      query.select = (fields) => { select(fields); return query; };
      return query;
    });
    const response = await call('GET', '/users?limit=10&role=corredor&search=qa');
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ page: 1, limit: 10, total: 2 });
    expect(response.body.data.users[1]).toEqual({
      id: targetId, name: 'Corredor QA', email: 'corredor.qa@racetrack.demo.invalid', role: 'corredor', active: true,
      avatar: { url: 'https://res.cloudinary.com/demo/avatar.webp' },
    });
    expect(select).toHaveBeenCalledWith('name email role active avatar.url');
    expect(User.find.mock.calls[0][0]).toEqual({ $and: [
      { $or: [{ role: 'corredor' }, { role: { $nin: ['corredor', 'organizador'] } }] },
      { $or: [{ name: { $regex: 'qa', $options: 'i' } }, { email: { $regex: 'qa', $options: 'i' } }] },
    ] });
  });

  test.each([
    ['GET', '/users', undefined],
    ['PATCH', `/users/${targetId}`, { name: 'Cambio QA' }],
    ['PATCH', `/users/${targetId}`, { role: 'organizador' }],
    ['PATCH', `/users/${actorId}`, { role: 'organizador' }],
  ])('JU-02 el corredor recibe 403 en %s %s %j', async (method, path, body) => {
    people[actorId].role = 'corredor';
    const response = await call(method, path, body);
    expect(response.status).toBe(403);
    expect(User.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test.each([['GET', '/users', undefined], ['PATCH', `/users/${targetId}`, { name: 'X QA' }]])('JU-03 sin token o con JWT manipulado responde 401 en %s %s', async (method, path, body) => {
    expect((await call(method, path, body, null)).status).toBe(401);
    const [header, payload] = token().split('.');
    expect((await call(method, path, body, `${header}.${payload}.firma-falsa`)).status).toBe(401);
  });

  test('JU-04 edición de nombre: solo $set del nombre recortado', async () => {
    const response = await call('PATCH', `/users/${targetId}`, { name: '  Corredor Renombrado  ' });
    expect(response.status).toBe(200);
    expect(response.body.data.user.name).toBe('Corredor Renombrado');
    expect(User.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: targetId, active: true }, { $set: { name: 'Corredor Renombrado' } }, expect.objectContaining({ runValidators: true }),
    );
  });

  test('JU-05 promoción: el mismo JWT del promovido obtiene acceso inmediato', async () => {
    const promotedToken = token(targetId);
    expect((await call('GET', '/users', undefined, promotedToken)).status).toBe(403);
    const response = await call('PATCH', `/users/${targetId}`, { role: 'organizador' });
    expect(response.status).toBe(200);
    expect(response.body.message).toBe('Usuario actualizado. Sus permisos cambian desde su próxima solicitud.');
    expect((await call('GET', '/users', undefined, promotedToken)).status).toBe(200);
    expect((await call('GET', '/users/me', undefined, promotedToken)).body.data.user.role).toBe('organizador');
  });

  test('JU-06 revocación: el mismo JWT del revocado pierde el acceso', async () => {
    people[targetId].role = 'organizador';
    const revokedToken = token(targetId);
    expect((await call('GET', '/users', undefined, revokedToken)).status).toBe(200);
    expect((await call('PATCH', `/users/${targetId}`, { role: 'corredor' })).status).toBe(200);
    expect((await call('GET', '/users', undefined, revokedToken)).status).toBe(403);
    expect((await call('GET', '/users/me', undefined, revokedToken)).body.data.user.role).toBe('corredor');
  });

  test.each([
    [{}], [{ name: 'A' }], [{ name: 'x'.repeat(101) }], [{ role: 'admin' }], [{ role: null }],
    [{ role: ['organizador'] }], [{ passwordHash: 'x' }], [{ active: false }], [{ email: 'otro@racetrack.demo.invalid' }],
    [{ avatar: { url: 'https://evil.invalid/a.png' } }], [{ $set: { role: 'organizador' } }], [{ name: 'Válido QA', active: false }],
  ])('JU-07 campos inválidos o no permitidos responden 400: %j', async (body) => {
    const response = await call('PATCH', `/users/${targetId}`, body);
    expect(response.status).toBe(400);
    expect(User.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('JU-08 un organizador no puede cambiar su propio rol (403) pero sí su nombre', async () => {
    const response = await call('PATCH', `/users/${actorId}`, { role: 'corredor' });
    expect(response.status).toBe(403);
    expect(response.body.message).toBe('No puedes cambiar tu propio rol. Pide a otro organizador que lo haga.');
    expect(people[actorId].role).toBe('organizador');
    expect((await call('PATCH', `/users/${actorId}`, { name: 'Organizadora Jefa' })).status).toBe(200);
  });

  test('JU-09 las respuestas no exponen passwordHash, publicId ni tokens; los filtros rechazan operadores', async () => {
    for (const response of [await call('GET', '/users'), await call('PATCH', `/users/${targetId}`, { name: 'Sin Secretos QA' })]) {
      expect(response.status).toBe(200);
      for (const word of ['passwordHash', 'hash-ficticio', 'publicId', 'interno', 'token']) expect(response.text).not.toContain(word);
    }
    for (const query of ['role[$ne]=corredor', 'search[$regex]=.*', 'role=admin', 'limit=101', 'sort=passwordHash']) {
      expect((await call('GET', `/users?${query}`)).status).toBe(400);
    }
  });
});

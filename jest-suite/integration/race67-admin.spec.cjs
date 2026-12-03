// RACE-67 - Casos Jest reproducibles del flujo administrativo (Alexis Erazo).
// Integración ruta -> middleware -> controlador -> servicio con modelos
// simulados (sin base de datos). Los identificadores son ficticios.
const app = require('../../src/app');
const Event = require('../../src/models/eventModel');
const Category = require('../../src/models/categoryModel');
const authService = require('../../src/services/authService');

const userId = '507f1f77bcf86cd799439021';
const otherOwner = '507f1f77bcf86cd799439022';
const eventId = '507f1f77bcf86cd799439023';
const categoryId = '507f1f77bcf86cd799439024';
const registrationId = '507f1f77bcf86cd799439025';

function query(value) {
  return {
    select() { return this; },
    lean() { return Promise.resolve(value); },
  };
}

function asUser(role) {
  jest.spyOn(authService, 'authenticate').mockResolvedValue({
    id: userId, name: 'Usuario QA', email: 'qa@racetrack.demo.invalid', role,
  });
}

async function call(method, path, body, token = 'jwt-ficticio') {
  const server = app.listen(0);
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const ADMIN_ROUTES = [
  ['POST', '/events', { name: 'Carrera QA', date: '2031-01-01T10:00:00.000Z', location: 'Pista', distance: 5, capacity: 10 }],
  ['PATCH', `/events/${eventId}`, { name: 'Cambio QA' }],
  ['PATCH', `/events/${eventId}/cancel`, {}],
  ['GET', '/events/mine', undefined],
  ['GET', `/events/${eventId}/participants`, undefined],
  ['POST', '/categories', { name: 'Categoría QA' }],
  ['PATCH', `/categories/${categoryId}`, { name: 'Categoría QA 2' }],
  ['PATCH', `/categories/${categoryId}/deactivate`, {}],
  ['POST', '/results', { eventId, registrationId, timeMs: 1000 }],
];

describe('RACE-67 - Panel administrativo: casos Jest reproducibles', () => {
  afterEach(() => jest.restoreAllMocks());

  test.each(ADMIN_ROUTES)('JA-01 corredor recibe 403 en %s %s (solicitud HTTP directa)', async (method, path, body) => {
    asUser('corredor');
    const create = jest.spyOn(Event, 'create');
    const update = jest.spyOn(Event, 'findOneAndUpdate');
    const response = await call(method, path, body);
    expect(response.status).toBe(403);
    expect(response.body.message).toBe('No tienes permisos para realizar esta operación');
    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  test.each(ADMIN_ROUTES)('JA-02 sin token responde 401 en %s %s', async (method, path, body) => {
    const response = await call(method, path, body, null);
    expect(response.status).toBe(401);
  });

  test('JA-03 organizador no edita ni cancela un evento ajeno (403)', async () => {
    asUser('organizador');
    jest.spyOn(Event, 'findById').mockReturnValue(query({ _id: eventId, owner: otherOwner, registeredCount: 0, status: 'active' }));
    const update = jest.spyOn(Event, 'findOneAndUpdate');
    const cancel = jest.spyOn(Event, 'findByIdAndUpdate');
    expect((await call('PATCH', `/events/${eventId}`, { name: 'Intrusión' })).status).toBe(403);
    expect((await call('PATCH', `/events/${eventId}/cancel`, {})).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
  });

  test('JA-04 cancelar un evento propio es lógico: cambia el estado y no elimina', async () => {
    asUser('organizador');
    jest.spyOn(Event, 'findById').mockReturnValue(query({ _id: eventId, owner: userId, status: 'active' }));
    const cancel = jest.spyOn(Event, 'findByIdAndUpdate').mockReturnValue(query({ _id: eventId, name: 'Carrera QA', status: 'cancelled' }));
    const removals = ['deleteOne', 'deleteMany', 'findByIdAndDelete', 'findOneAndDelete'].map((name) => jest.spyOn(Event, name));
    const response = await call('PATCH', `/events/${eventId}/cancel`, {});
    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('cancelled');
    expect(cancel).toHaveBeenCalledWith(eventId, { $set: { status: 'cancelled' } }, expect.any(Object));
    removals.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  });

  test('JA-05 la edición rechaza asignación masiva de owner, status o registeredCount (400)', async () => {
    asUser('organizador');
    jest.spyOn(Event, 'findById').mockReturnValue(query({ _id: eventId, owner: userId, registeredCount: 3, status: 'active' }));
    const update = jest.spyOn(Event, 'findOneAndUpdate');
    for (const body of [{ owner: otherOwner }, { status: 'active' }, { registeredCount: 0 }]) {
      expect((await call('PATCH', `/events/${eventId}`, body)).status).toBe(400);
    }
    expect(update).not.toHaveBeenCalled();
  });

  test('JA-06 el cupo no puede quedar por debajo de los inscritos (409)', async () => {
    asUser('organizador');
    jest.spyOn(Event, 'findById').mockReturnValue(query({ _id: eventId, owner: userId, registeredCount: 3, status: 'active' }));
    const response = await call('PATCH', `/events/${eventId}`, { capacity: 2 });
    expect(response.status).toBe(409);
    expect(response.body.message).toBe('El cupo no puede ser menor al numero de inscritos');
  });

  test('JA-07 categoría duplicada responde 409 sin crear', async () => {
    asUser('organizador');
    jest.spyOn(Category, 'findOne').mockReturnValue(query({ _id: categoryId, name: 'Élite' }));
    const create = jest.spyOn(Category, 'create');
    const response = await call('POST', '/categories', { name: 'élite' });
    expect(response.status).toBe(409);
    expect(response.body.message).toBe('Ya existe una categoría con ese nombre');
    expect(create).not.toHaveBeenCalled();
  });

  test('JA-08 no se registran resultados en un evento cancelado (409)', async () => {
    asUser('organizador');
    jest.spyOn(Event, 'findById').mockReturnValue(query({ _id: eventId, owner: userId, status: 'cancelled' }));
    const response = await call('POST', '/results', { eventId, registrationId, timeMs: 1800000 });
    expect(response.status).toBe(409);
    expect(response.body.message).toBe('No se pueden registrar resultados de un evento cancelado');
  });

  test('JA-09 el propietario del evento creado sale del JWT, no del cuerpo', async () => {
    asUser('organizador');
    const create = jest.spyOn(Event, 'create').mockImplementation(async (data) => ({ _id: eventId, ...data, createdAt: new Date() }));
    const response = await call('POST', '/events', {
      name: 'Carrera QA', date: '2031-01-01T10:00:00.000Z', location: 'Pista', distance: 5, capacity: 10, owner: otherOwner,
    });
    expect(response.status).toBe(201);
    expect(create.mock.calls[0][0].owner).toBe(userId);
    expect(JSON.stringify(response.body)).not.toContain('owner');
  });
});

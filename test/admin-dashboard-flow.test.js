const { test } = require('node:test');
const assert = require('node:assert/strict');
const User = require('../src/models/userModel');
const Event = require('../src/models/eventModel');
const Registration = require('../src/models/registrationModel');
const Result = require('../src/models/resultModel');
const { startStack } = require('./helpers/avatar');

// RACE-67: flujo administrativo completo del organizador contra la API real
// (JWT real, MongoDB en memoria con replica set). Reutiliza los endpoints
// existentes; no hay operaciones nuevas en el backend.

const DAY = 86400000;
const future = (days) => new Date(Date.now() + days * DAY).toISOString();
const SENSITIVE = ['passwordHash', 'password', '"email"', 'owner', '__v'];

test('RACE-67 panel administrativo: eventos, categorías, participantes, resultados y vistas del corredor', async (t) => {
  const stack = await startStack(t, 'racetrack_test_race67', { replSet: true });
  const { api } = stack;
  const clean = (response, label) => {
    for (const word of SENSITIVE) assert.equal(response.text.includes(word), false, `${label} expone ${word}`);
  };

  const owner = await stack.account('Organizadora Panel', 'organizadora.race67@racetrack.demo.invalid');
  const rival = await stack.account('Organizador Rival', 'rival.race67@racetrack.demo.invalid');
  const runner = await stack.account('Corredora Panel', 'corredora.race67@racetrack.demo.invalid');
  const lateRunner = await stack.account('Corredor Tardío', 'tardio.race67@racetrack.demo.invalid');
  const thirdRunner = await stack.account('Corredora Nueva', 'nueva.race67@racetrack.demo.invalid');
  const inactive = await stack.account('Organizador Inactivo', 'inactivo.race67@racetrack.demo.invalid');
  // Roles asignados solo en esta BD aislada (la gestión de roles es RACE-68).
  await User.updateMany({ _id: { $in: [owner.id, rival.id, inactive.id] } }, { $set: { role: 'organizador' } });

  // 1. Crear evento: el propietario sale del JWT, nunca del cuerpo.
  const draft = { name: 'Carrera Panel 10K', date: future(30), location: 'Parque Norte', distance: 10, capacity: 2 };
  const created = await api('POST', '/events', { ...draft, owner: rival.id }, owner.token);
  assert.equal(created.status, 201, created.text);
  const eventId = String(created.body.data.id);
  assert.equal(String((await Event.findById(eventId).lean()).owner), owner.id);
  clean(created, 'POST /events');
  const rivalEvent = await api('POST', '/events', { ...draft, name: 'Carrera Ajena 5K', distance: 5 }, rival.token);
  assert.equal(rivalEvent.status, 201);
  const rivalEventId = String(rivalEvent.body.data.id);

  // Validaciones de creación.
  for (const invalid of [
    { ...draft, name: 'A' }, { ...draft, capacity: 0 }, { ...draft, capacity: 1.5 },
    { ...draft, distance: -1 }, { ...draft, date: 'no-es-fecha' }, { name: 'Sin campos' },
  ]) {
    assert.equal((await api('POST', '/events', invalid, owner.token)).status, 400, JSON.stringify(invalid));
  }

  // 2. Listado propio: solo sus eventos y sin exponer el propietario.
  const mine = await api('GET', '/events/mine?limit=100', undefined, owner.token);
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.body.data.events.map((event) => event._id), [eventId]);
  clean(mine, 'GET /events/mine');

  // 20. El catálogo público del corredor muestra el evento nuevo.
  const catalog = async () => (await api('GET', '/events?status=active&limit=100', undefined, runner.token)).body.data.events;
  assert.ok((await catalog()).some((event) => event._id === eventId));

  // 3. Editar evento propio (campos permitidos) y reflejo en el catálogo.
  const edited = await api('PATCH', `/events/${eventId}`, { name: 'Carrera Panel 12K', distance: 12, location: 'Parque Sur' }, owner.token);
  assert.equal(edited.status, 200, edited.text);
  assert.equal(edited.body.data.name, 'Carrera Panel 12K');
  clean(edited, 'PATCH /events/:id');
  const listed = (await catalog()).find((event) => event._id === eventId);
  assert.equal(listed.name, 'Carrera Panel 12K');
  assert.equal(listed.location, 'Parque Sur');
  assert.equal(listed.distance, 12);

  // Asignación masiva y datos inválidos en la edición.
  for (const body of [{ owner: rival.id }, { status: 'cancelled' }, { registeredCount: 0 }, {}, { name: ' ' }, { capacity: 0 }, { date: 'x' }]) {
    assert.equal((await api('PATCH', `/events/${eventId}`, body, owner.token)).status, 400, JSON.stringify(body));
  }
  assert.equal((await api('PATCH', '/events/000000000000000000000000', { name: 'Nada' }, owner.token)).status, 404);
  assert.equal((await api('PATCH', '/events/no-es-id', { name: 'Nada' }, owner.token)).status, 400);

  // 6. Un organizador no gestiona eventos ajenos.
  assert.equal((await api('PATCH', `/events/${rivalEventId}`, { name: 'Intrusión' }, owner.token)).status, 403);
  assert.equal((await api('PATCH', `/events/${rivalEventId}/cancel`, {}, owner.token)).status, 403);
  assert.equal((await Event.findById(rivalEventId).lean()).status, 'active');

  // 10, 11, 13. Categorías: crear, editar, duplicados e inválidas.
  const category = await api('POST', '/categories', { name: 'Élite Panel', description: 'Categoría de prueba' }, owner.token);
  assert.equal(category.status, 201, category.text);
  const categoryId = category.body.data._id;
  const other = await api('POST', '/categories', { name: 'Recreativa Panel' }, owner.token);
  assert.equal(other.status, 201);
  assert.equal((await api('POST', '/categories', { name: 'élite panel' }, owner.token)).status, 409);
  assert.equal((await api('POST', '/categories', { name: 'X' }, owner.token)).status, 400);
  assert.equal((await api('POST', '/categories', { name: 'Larga', description: 'd'.repeat(501) }, owner.token)).status, 400);
  const renamed = await api('PATCH', `/categories/${categoryId}`, { name: 'Élite Panel A', description: 'Actualizada' }, owner.token);
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.data.name, 'Élite Panel A');
  assert.equal((await api('PATCH', `/categories/${categoryId}`, { name: 'Recreativa Panel' }, owner.token)).status, 409);
  assert.equal((await api('PATCH', `/categories/${categoryId}`, {}, owner.token)).status, 400);
  assert.equal((await api('PATCH', '/categories/000000000000000000000000', { name: 'Nada nueva' }, owner.token)).status, 404);

  // Inscripciones de los corredores (flujo 1): el evento publicado admite inscripción.
  const registration = await api('POST', '/registrations', { eventId, categoryId }, runner.token);
  assert.equal(registration.status, 201, registration.text);
  const registrationId = String(registration.body.data.id);
  assert.equal((await api('POST', '/registrations', { eventId, categoryId }, runner.token)).status, 409);
  assert.equal((await api('POST', '/registrations', { eventId, categoryId: other.body.data._id }, lateRunner.token)).status, 201);
  // El cupo no puede quedar por debajo de los inscritos (2).
  const shrink = await api('PATCH', `/events/${eventId}`, { capacity: 1 }, owner.token);
  assert.equal(shrink.status, 409);
  assert.equal((await Event.findById(eventId).lean()).capacity, 2);

  // 15, 16. Participantes: propietario sí; organizador ajeno y corredor no.
  const participants = await api('GET', `/events/${eventId}/participants`, undefined, owner.token);
  assert.equal(participants.status, 200);
  assert.equal(participants.body.data.participants.length, 2);
  const first = participants.body.data.participants.find((row) => row.id === registrationId);
  assert.equal(first.participant.name, 'Corredora Panel');
  assert.equal(first.category, categoryId);
  clean(participants, 'GET participants');
  assert.equal((await api('GET', `/events/${eventId}/participants`, undefined, rival.token)).status, 403);
  assert.equal((await api('GET', `/events/${eventId}/participants`, undefined, runner.token)).status, 403);

  // 17, 18, 22. Resultados válidos, inválidos y clasificación pública.
  for (const body of [
    { eventId, registrationId }, { eventId, registrationId, timeMs: 0 }, { eventId, registrationId, timeMs: 12.5 },
    { eventId, registrationId, timeMs: '3600000' }, { eventId: 'x', registrationId, timeMs: 1000 },
  ]) {
    assert.equal((await api('POST', '/results', body, owner.token)).status, 400, JSON.stringify(body));
  }
  assert.equal((await api('POST', '/results', { eventId, registrationId: '000000000000000000000000', timeMs: 1000 }, owner.token)).status, 404);
  assert.equal((await api('POST', '/results', { eventId: rivalEventId, registrationId, timeMs: 1000 }, rival.token)).status, 409);
  const result = await api('POST', '/results', { eventId, registrationId, timeMs: 3_000_000 }, owner.token);
  assert.equal(result.status, 201, result.text);
  const ranking = async () => (await api('GET', `/events/${eventId}/ranking`, undefined, runner.token)).body.data;
  let board = await ranking();
  assert.equal(board.total, 1);
  assert.equal(board.ranking[0].participant.name, 'Corredora Panel');
  assert.equal(board.ranking[0].timeMs, 3_000_000);
  assert.equal(board.ranking[0].rank, 1);
  // Regla existente (RACE-19/RACE-20): un nuevo tiempo para la misma inscripción
  // corrige la clasificación (prevalece el más reciente) y conserva el historial.
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal((await api('POST', '/results', { eventId, registrationId, timeMs: 2_950_000 }, owner.token)).status, 201);
  board = await ranking();
  assert.equal(board.total, 1);
  assert.equal(board.ranking[0].timeMs, 2_950_000);
  assert.equal(await Result.countDocuments({ registration: registrationId }), 2);

  // 12. Desactivar categoría: lógica, sin borrar inscripciones ni resultados.
  const deactivated = await api('PATCH', `/categories/${categoryId}/deactivate`, {}, owner.token);
  assert.equal(deactivated.status, 200);
  assert.equal(deactivated.body.data.status, 'inactive');
  assert.equal((await api('GET', `/categories/${categoryId}`)).body.data.status, 'inactive');
  assert.ok(!(await api('GET', '/categories?status=active&limit=100')).body.data.some((item) => item._id === categoryId));
  const inactiveCategory = await api('POST', '/registrations', { eventId, categoryId }, thirdRunner.token);
  assert.equal(inactiveCategory.status, 409);
  assert.equal(inactiveCategory.body.message, 'La categoría no está activa');
  assert.equal(await Registration.countDocuments({ category: categoryId, status: 'active' }), 1);
  assert.equal((await ranking()).total, 1);

  // 4, 5, 21. Cancelación lógica: conserva historial y bloquea nuevas operaciones.
  const cancelled = await api('PATCH', `/events/${eventId}/cancel`, {}, owner.token);
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.data.status, 'cancelled');
  assert.equal((await api('PATCH', `/events/${eventId}/cancel`, {}, owner.token)).status, 409);
  const detail = await api('GET', `/events/${eventId}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.data.status, 'cancelled');
  assert.equal(await Event.countDocuments({ _id: eventId }), 1);
  assert.equal(await Registration.countDocuments({ event: eventId, status: 'active' }), 2);
  assert.equal((await ranking()).ranking[0].timeMs, 2_950_000);
  assert.ok(!(await catalog()).some((event) => event._id === eventId));
  const ownedAfter = (await api('GET', '/events/mine', undefined, owner.token)).body.data.events;
  assert.equal(ownedAfter.find((event) => event._id === eventId).status, 'cancelled');
  const lateRegistration = await api('POST', '/registrations', { eventId, categoryId: other.body.data._id }, thirdRunner.token);
  assert.equal(lateRegistration.status, 409);
  assert.equal(lateRegistration.body.message, 'Evento cancelado');
  assert.equal((await api('POST', '/results', { eventId, registrationId, timeMs: 2_900_000 }, owner.token)).status, 409);

  // 7, 8, 9, 14, 19. El corredor no realiza operaciones administrativas (HTTP directo).
  const adminCalls = [
    ['POST', '/events', draft],
    ['PATCH', `/events/${rivalEventId}`, { name: 'Corredor' }],
    ['PATCH', `/events/${rivalEventId}/cancel`, {}],
    ['GET', '/events/mine', undefined],
    ['GET', `/events/${rivalEventId}/participants`, undefined],
    ['POST', '/categories', { name: 'Categoría Corredor' }],
    ['PATCH', `/categories/${other.body.data._id}`, { name: 'Cambio Corredor' }],
    ['PATCH', `/categories/${other.body.data._id}/deactivate`, {}],
    ['POST', '/results', { eventId: rivalEventId, registrationId, timeMs: 1000 }],
  ];
  for (const [method, path, body] of adminCalls) {
    const response = await api(method, path, body, runner.token);
    assert.equal(response.status, 403, `corredor ${method} ${path}`);
  }
  assert.equal((await api('GET', `/categories/${other.body.data._id}`)).body.data.name, 'Recreativa Panel');
  assert.equal((await Event.findById(rivalEventId).lean()).status, 'active');

  // 23, 24, 25. Sin JWT, JWT expirado y usuario inactivo.
  await User.updateOne({ _id: inactive.id }, { $set: { active: false } });
  for (const [method, path, body] of adminCalls) {
    assert.equal((await api(method, path, body)).status, 401, `sin JWT ${method} ${path}`);
    assert.equal((await api(method, path, body, stack.expiredToken(owner.id))).status, 401, `expirado ${method} ${path}`);
    assert.equal((await api(method, path, body, inactive.token)).status, 401, `inactivo ${method} ${path}`);
  }

  // 26. Sin información sensible en las respuestas públicas y administrativas.
  clean(await api('GET', `/events/${eventId}/ranking`), 'ranking');
  clean(await api('GET', `/events/${eventId}`), 'detalle');
  clean(await api('GET', '/events/mine', undefined, owner.token), 'mine');
});

const mongoose = require('mongoose');
const User = require('../models/userModel');
const AdminLock = require('../models/adminLockModel');
const { adminUser } = require('../utils/publicUser');
const { ROLES, effectiveRole } = require('../utils/roles');
const { escapeRegex } = require('../utils/regexUtils');
const { httpError, objectId, pagination } = require('./queryValidation');

// RACE-68: administración de usuarios por el rol organizador.
// - Proyección explícita: passwordHash, avatar.publicId y marcas internas
//   nunca se leen de MongoDB para estas respuestas.
// - Solo name y role son modificables (lista blanca estricta).
// - Un organizador no puede cambiar su propio rol y siempre queda al menos
//   un organizador activo (ver updateUser).

const ADMIN_FIELDS = 'name email role active avatar.url';
const LIST_QUERY_KEYS = ['page', 'limit', 'search', 'role'];
const UPDATE_KEYS = ['name', 'role'];
const SEARCH_MAX = 100;
const ROLE_LOCK = 'user-roles';

function roleFilter(role) {
  if (role === undefined) return null;
  if (typeof role !== 'string' || !ROLES.includes(role)) throw httpError(400, 'Rol de filtro inválido');
  // Usuarios históricos sin rol (o con un valor desconocido) se tratan como corredor.
  return role === 'corredor'
    ? { $or: [{ role: 'corredor' }, { role: { $nin: ROLES } }] }
    : { role: 'organizador' };
}

function searchFilter(search) {
  if (search === undefined) return null;
  if (typeof search !== 'string') throw httpError(400, 'Búsqueda inválida');
  const term = search.trim();
  if (term.length > SEARCH_MAX) throw httpError(400, `La búsqueda admite máximo ${SEARCH_MAX} caracteres`);
  if (!term) return null;
  // Texto literal: los metacaracteres se escapan (sin ReDoS ni operadores).
  const pattern = { $regex: escapeRegex(term), $options: 'i' };
  return { $or: [{ name: pattern }, { email: pattern }] };
}

async function listUsers(query = {}) {
  const unknown = Object.keys(query).filter((key) => !LIST_QUERY_KEYS.includes(key));
  if (unknown.length > 0) throw httpError(400, 'Parámetro de consulta no permitido');

  const { page, limit, skip } = pagination(query);
  const conditions = [roleFilter(query.role), searchFilter(query.search)].filter(Boolean);
  const filter = conditions.length > 0 ? { $and: conditions } : {};

  const [users, total] = await Promise.all([
    User.find(filter)
      .select(ADMIN_FIELDS)
      .sort({ name: 1, _id: 1 })
      .skip(skip)
      .limit(limit)
      .maxTimeMS(5000)
      .lean(),
    User.countDocuments(filter).maxTimeMS(5000),
  ]);

  return { users: users.map(adminUser), page, limit, total };
}

function parseUpdate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw httpError(400, 'Datos de usuario inválidos');
  }
  const keys = Object.keys(data);
  if (keys.length === 0) throw httpError(400, 'No hay cambios para aplicar');
  if (keys.some((key) => !UPDATE_KEYS.includes(key))) {
    throw httpError(400, 'Solo se pueden modificar el nombre y el rol');
  }

  const changes = {};
  if ('name' in data) {
    if (typeof data.name !== 'string' || data.name.trim().length < 2 || data.name.trim().length > 100) {
      throw httpError(400, 'El nombre debe tener entre 2 y 100 caracteres');
    }
    changes.name = data.name.trim();
  }
  if ('role' in data) {
    if (typeof data.role !== 'string' || !ROLES.includes(data.role)) {
      throw httpError(400, 'Rol no permitido');
    }
    changes.role = data.role;
  }
  return changes;
}

// Actualiza nombre y/o rol de un usuario. Se ejecuta en una transacción que
// primero incrementa el documento de bloqueo compartido: todas las
// modificaciones administrativas quedan serializadas, de modo que dos
// organizadores que se degradan mutuamente al mismo tiempo no pueden dejar el
// sistema sin organizadores (el segundo se reintenta, ve que ya no es
// organizador y recibe 403).
async function updateUser(actorId, targetId, data) {
  objectId(targetId, 'ID de usuario');
  const changes = parseUpdate(data);

  // ObjectId no distingue mayúsculas: se normaliza antes de comparar.
  const self = String(actorId).toLowerCase() === targetId.toLowerCase();
  if (self && 'role' in changes) {
    throw httpError(403, 'No puedes cambiar tu propio rol. Pide a otro organizador que lo haga.');
  }

  // Crear el documento de bloqueo fuera de la transacción (idempotente).
  await AdminLock.updateOne({ _id: ROLE_LOCK }, { $setOnInsert: { version: 0 } }, { upsert: true });

  const updated = await mongoose.connection.transaction(async (session) => {
    await AdminLock.updateOne({ _id: ROLE_LOCK }, { $inc: { version: 1 } }, { session, upsert: true });

    // El rol del solicitante se vuelve a comprobar dentro de la transacción:
    // pudo ser revocado después de que authMiddleware validara la petición.
    const actor = await User.findById(actorId).select('role active').session(session).lean();
    if (!actor || !actor.active) throw httpError(401, 'Credenciales invalidas');
    if (effectiveRole(actor) !== 'organizador') throw httpError(403, 'No tienes permisos para realizar esta operación');

    const target = await User.findById(targetId).select('role active').session(session).lean();
    if (!target) throw httpError(404, 'Usuario no encontrado');
    if (!target.active) throw httpError(409, 'La cuenta está inactiva y no se puede modificar desde la administración');

    const result = await User.findOneAndUpdate(
      { _id: targetId, active: true },
      { $set: changes },
      { session, returnDocument: 'after', runValidators: true, projection: ADMIN_FIELDS }
    ).lean();

    // Defensa adicional: nunca confirmar un estado sin organizadores activos.
    if (effectiveRole(target) === 'organizador' && changes.role === 'corredor') {
      const remaining = await User.countDocuments({ role: 'organizador', active: true }).session(session);
      if (remaining === 0) throw httpError(409, 'Debe quedar al menos un organizador activo');
    }

    return result;
  });

  return {
    user: adminUser(updated),
    roleChanged: 'role' in changes,
  };
}

module.exports = { listUsers, updateUser, ADMIN_FIELDS };

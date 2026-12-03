// RACE-66: roles deportivos de RaceTrack.
// - corredor: rol por defecto y de minimo privilegio (registro publico).
// - organizador: gestiona sus propios eventos, categorias y resultados.
// Los usuarios historicos sin rol, o con un valor desconocido, se tratan como
// corredor: nunca reciben privilegios de organizador de forma implicita.
const ROLES = Object.freeze(['corredor', 'organizador']);
const DEFAULT_ROLE = 'corredor';

function effectiveRole(user) {
  return ROLES.includes(user?.role) ? user.role : DEFAULT_ROLE;
}

module.exports = { ROLES, DEFAULT_ROLE, effectiveRole };

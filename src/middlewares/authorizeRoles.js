const { ROLES, effectiveRole } = require('../utils/roles');

// RACE-66: autorizacion por rol. Debe ejecutarse despues de authMiddleware,
// que consulta en MongoDB el usuario vigente (activo y con su rol actual) en
// cada peticion; por eso un cambio de rol se aplica aunque el JWT sea anterior.
function authorizeRoles(...allowed) {
  if (allowed.length === 0 || allowed.some((role) => !ROLES.includes(role))) {
    throw new Error('authorizeRoles requiere roles validos de RaceTrack');
  }

  return function roleGuard(req, res, next) {
    if (!req.user) {
      return next(Object.assign(new Error('Autenticación requerida'), { status: 401 }));
    }
    if (!allowed.includes(effectiveRole(req.user))) {
      return next(Object.assign(new Error('No tienes permisos para realizar esta operación'), { status: 403 }));
    }
    return next();
  };
}

module.exports = authorizeRoles;

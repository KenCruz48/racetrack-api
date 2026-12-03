// RACE-66: reglas de navegacion por rol (solo experiencia de usuario).
// La autorizacion real la aplica siempre el backend (authorizeRoles).
export const ROLES = ['corredor', 'organizador']

// Rutas protegidas y roles que pueden abrirlas (undefined = cualquier sesion).
export const PROTECTED_ROUTES = {
  '/mi-cuenta': ['corredor'],
  '/mi-perfil': undefined,
  '/organizacion': ['organizador'],
}

const PUBLIC_ROUTES = ['/', '/registro']

export function roleOf(user) {
  return ROLES.includes(user?.role) ? user.role : 'corredor'
}

export function homeFor(user) {
  return roleOf(user) === 'organizador' ? '/organizacion' : '/mi-cuenta'
}

export function canAccess(user, roles) {
  return !roles || roles.includes(roleOf(user))
}

// Destino tras el login: solo rutas internas conocidas y permitidas para el rol.
export function safeRedirect(from, user) {
  if (typeof from !== 'string' || !from.startsWith('/') || from.startsWith('//') || from.includes('\\')) {
    return homeFor(user)
  }

  const path = from.split(/[?#]/)[0].replace(/\/+$/, '') || '/'

  if (path in PROTECTED_ROUTES) {
    return canAccess(user, PROTECTED_ROUTES[path]) ? from : homeFor(user)
  }

  if (PUBLIC_ROUTES.includes(path) || /^\/clasificacion\/[^/]+$/.test(path)) {
    return from
  }

  return homeFor(user)
}

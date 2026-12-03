const { effectiveRole } = require('./roles');

// RACE-65/RACE-66: unica representacion publica del usuario en las respuestas de la API.
// Nunca incluye passwordHash, estado administrativo ni el public_id de Cloudinary.
function publicUser(user) {
  return {
    id: String(user._id ?? user.id),
    name: user.name,
    email: user.email,
    role: effectiveRole(user),
    avatar: user.avatar?.url ? { url: user.avatar.url } : null,
  };
}

// RACE-68: representacion para la administracion de usuarios (solo organizador).
// Agrega "active" para que el organizador sepa por que una cuenta no se puede
// editar. Nunca incluye passwordHash, tokens, avatar.publicId ni fechas internas.
function adminUser(user) {
  return {
    ...publicUser(user),
    active: user.active !== false,
  };
}

module.exports = { publicUser, adminUser };

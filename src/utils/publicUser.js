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

module.exports = { publicUser };

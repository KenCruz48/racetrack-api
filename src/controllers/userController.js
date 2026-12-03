const userService = require('../services/userService');
const userAdminService = require('../services/userAdminService');

async function registerUser(req, res) {
  const user = await userService.registerUser(req.body);

  res.status(201).json({
    status: 'success',
    message: 'Usuario registrado correctamente',
    data: user,
  });
}

async function updateProfile(req, res) {
  const user = await userService.updateProfile(
    req.user.id,
    req.body
  );

  res.status(200).json({
    status: 'success',
    message: 'Perfil actualizado correctamente',
    data: {
      user,
    },
  });
}

// RACE-65: actualizar el avatar del usuario autenticado.
async function updateAvatar(req, res) {
  const user = await userService.updateAvatar(req.user.id, req.file);

  res.status(200).json({
    status: 'success',
    message: 'Avatar actualizado correctamente',
    data: {
      user,
    },
  });
}

// RACE-68: listado administrativo de usuarios (solo organizador).
async function listUsers(req, res) {
  const result = await userAdminService.listUsers(req.query);

  res.status(200).json({
    status: 'success',
    data: result,
  });
}

// RACE-68: actualizar nombre y/o rol de un usuario (solo organizador).
// El solicitante sale siempre del JWT validado por authMiddleware.
async function updateUser(req, res) {
  const { user, roleChanged } = await userAdminService.updateUser(
    req.user.id,
    req.params.id,
    req.body
  );

  res.status(200).json({
    status: 'success',
    message: roleChanged
      ? 'Usuario actualizado. Sus permisos cambian desde su próxima solicitud.'
      : 'Usuario actualizado correctamente',
    data: {
      user,
    },
  });
}

module.exports = {
  registerUser,
  updateProfile,
  updateAvatar,
  listUsers,
  updateUser,
};

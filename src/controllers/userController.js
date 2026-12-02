const userService = require('../services/userService');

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

module.exports = {
  registerUser,
  updateProfile,
  updateAvatar,
};

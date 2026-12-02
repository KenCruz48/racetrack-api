const express = require('express');
const userController = require('../controllers/userController');
const authController = require('../controllers/authController');
const authMiddleware = require('../middlewares/authMiddleware');
const avatarUpload = require('../middlewares/avatarUpload');
const { createAuthLimiter } = require('../middlewares/security');

const router = express.Router();

// Registrar usuario.
router.post('/register', userController.registerUser);

// Iniciar sesion.
router.post('/login', authController.login);

// Consultar perfil del usuario autenticado.
router.get('/me', authMiddleware, (req, res) => {
  res.json({
    status: 'success',
    data: {
      user: req.user,
    },
  });
});

// RACE-64: actualizar el perfil autenticado.
router.patch(
  '/me',
  authMiddleware,
  userController.updateProfile
);

// RACE-65: cargar o reemplazar el avatar propio (multipart, campo "avatar").
// El limite por IP protege la cuota del proveedor de imagenes.
router.patch(
  '/me/avatar',
  authMiddleware,
  createAuthLimiter({ limit: 20, methods: ['PATCH'] }),
  avatarUpload,
  userController.updateAvatar
);

module.exports = router;

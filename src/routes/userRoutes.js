const express = require('express');
const userController = require('../controllers/userController');
const authController = require('../controllers/authController');
const authMiddleware = require('../middlewares/authMiddleware');
const authorizeRoles = require('../middlewares/authorizeRoles');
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

// RACE-68: administración de usuarios. Se declaran después de /me y
// /me/avatar; el identificador se valida como ObjectId en el servicio, por lo
// que "me" nunca se interpreta como un usuario. Solo el rol organizador vigente
// (consultado en MongoDB en cada petición) puede usarlas.
router.get(
  '/',
  authMiddleware,
  authorizeRoles('organizador'),
  userController.listUsers
);

router.patch(
  '/:id',
  authMiddleware,
  authorizeRoles('organizador'),
  userController.updateUser
);

module.exports = router;

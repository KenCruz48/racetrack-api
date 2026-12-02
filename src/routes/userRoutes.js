const express = require('express');
const userController = require('../controllers/userController');
const authController = require('../controllers/authController');
const authMiddleware = require('../middlewares/authMiddleware');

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

module.exports = router;

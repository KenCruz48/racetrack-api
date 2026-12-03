const express =
  require('express');

const resultController =
  require('../controllers/resultController');

const authMiddleware =
  require('../middlewares/authMiddleware');

const authorizeRoles =
  require('../middlewares/authorizeRoles');

const router =
  express.Router();

/**
 * RACE-19
 * Registrar tiempo y resultado.
 */
router.post(
  '/',
  authMiddleware,
  // RACE-66: solo el organizador propietario del evento registra resultados.
  authorizeRoles('organizador'),
  resultController.createResult
);

module.exports = router;
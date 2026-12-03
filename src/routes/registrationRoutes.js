const express = require('express');
const registrationController =
  require('../controllers/registrationController');
const authMiddleware =
  require('../middlewares/authMiddleware');

const authorizeRoles =
  require('../middlewares/authorizeRoles');

const router = express.Router();

/**
 * RACE-14
 * Registrar una inscripción.
 */
router.post(
  '/',
  authMiddleware,
  // RACE-66: las inscripciones son una accion del corredor.
  authorizeRoles('corredor'),
  registrationController.createRegistration
);

/**
 * Cancelación existente.
 */
router.delete(
  '/:id',
  registrationController.cancelRegistration
);

module.exports = router;
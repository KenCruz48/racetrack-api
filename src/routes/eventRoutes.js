const express = require('express');
const eventController = require('../controllers/eventController');
const authMiddleware = require('../middlewares/authMiddleware');
const authorizeRoles = require('../middlewares/authorizeRoles');

// RACE-66: las operaciones de gestion exigen el rol organizador vigente;
// los servicios conservan ademas la regla de propiedad del evento (403).

const router = express.Router();

router.get('/example', eventController.getExampleEvent);

router.post(
  '/',
  authMiddleware,
  authorizeRoles('organizador'),
  eventController.createEvent
);

router.get('/', eventController.listEvents);

// RACE-66: eventos propios del organizador autenticado (solo lectura).
router.get(
  '/mine',
  authMiddleware,
  authorizeRoles('organizador'),
  eventController.listOwnedEvents
);

router.get(
  '/:id/ranking',
  require('../controllers/rankingController').getRanking
);

router.get(
  '/:id/participants',
  authMiddleware,
  authorizeRoles('organizador'),
  require('../controllers/participantController').listParticipants
);

// RACE-33 - Cancelar evento
router.patch(
  '/:id/cancel',
  authMiddleware,
  authorizeRoles('organizador'),
  eventController.cancelEvent
);

// RACE-33 - Actualizar evento
router.patch(
  '/:id',
  authMiddleware,
  authorizeRoles('organizador'),
  eventController.updateEvent
);

router.get('/:id', eventController.getEvent);

module.exports = router;
const express = require('express');
const categoryController = require('../controllers/categoryController');
const authMiddleware = require('../middlewares/authMiddleware');
const authorizeRoles = require('../middlewares/authorizeRoles');

// RACE-66: solo el organizador gestiona categorias; la consulta es publica.
const organizer = [authMiddleware, authorizeRoles('organizador')];

const router = express.Router();

router.post('/', ...organizer, categoryController.createCategory);
router.get('/', categoryController.listCategories);
router.get('/:id', categoryController.getCategory);
router.patch('/:id', ...organizer, categoryController.updateCategory);
router.patch('/:id/deactivate', ...organizer, categoryController.deactivateCategory);

module.exports = router;

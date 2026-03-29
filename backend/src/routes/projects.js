const express = require('express');
const router = express.Router();
const { create, getAll, getById, update, verify } = require('../controllers/projectController');
const { authMiddleware, orgManagerOrAdmin } = require('../middleware/auth');
const { createProjectValidation, uuidParam } = require('../middleware/validators');

router.post('/', authMiddleware, orgManagerOrAdmin, createProjectValidation, create);
router.get('/', authMiddleware, getAll);
router.get('/:id', authMiddleware, uuidParam, getById);
router.put('/:id', authMiddleware, orgManagerOrAdmin, update);
router.post('/:id/verify', authMiddleware, verify);

module.exports = router;

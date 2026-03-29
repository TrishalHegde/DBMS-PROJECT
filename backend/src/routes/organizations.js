const express = require('express');
const router = express.Router();
const { getAll, getById, update, getStats } = require('../controllers/organizationController');
const { authMiddleware, orgManagerOrAdmin } = require('../middleware/auth');
const { updateOrgValidation, uuidParam } = require('../middleware/validators');

router.get('/', authMiddleware, getAll);
router.get('/stats', authMiddleware, getStats);
router.get('/:id', authMiddleware, uuidParam, getById);
router.put('/:id', authMiddleware, orgManagerOrAdmin, updateOrgValidation, update);

module.exports = router;

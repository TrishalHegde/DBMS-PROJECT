const express = require('express');
const router = express.Router();
const { issue, getAll, getById, retire } = require('../controllers/creditController');
const { authMiddleware, orgManagerOrAdmin } = require('../middleware/auth');
const { issueCreditValidation, uuidParam } = require('../middleware/validators');

router.post('/', authMiddleware, orgManagerOrAdmin, issueCreditValidation, issue);
router.get('/', authMiddleware, getAll);
router.get('/:id', authMiddleware, uuidParam, getById);
router.post('/:id/retire', authMiddleware, retire);

module.exports = router;

const express = require('express');
const router = express.Router();
const { getAuditLogs, getVerificationLogs, getDashboardStats, getFraudAlerts } = require('../controllers/auditController');
const { authMiddleware, adminOnly } = require('../middleware/auth');

router.get('/logs', authMiddleware, getAuditLogs);
router.get('/verifications', authMiddleware, getVerificationLogs);
router.get('/dashboard', authMiddleware, getDashboardStats);
router.get('/fraud', authMiddleware, adminOnly, getFraudAlerts);

module.exports = router;

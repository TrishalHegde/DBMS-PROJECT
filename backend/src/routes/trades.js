const express = require('express');
const router = express.Router();
const { executeTrade, getTradeHistory, getMyTrades } = require('../controllers/tradeController');
const { authMiddleware } = require('../middleware/auth');
const { executeTradeValidation } = require('../middleware/validators');

router.post('/', authMiddleware, executeTradeValidation, executeTrade);
router.get('/', authMiddleware, getTradeHistory);
router.get('/my', authMiddleware, getMyTrades);

module.exports = router;

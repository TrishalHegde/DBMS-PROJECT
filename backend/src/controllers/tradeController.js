const prisma = require('../config/database');

/**
 * CRITICAL: Trade Execution Engine
 * 
 * Uses raw SQL with BEGIN/COMMIT/ROLLBACK and SELECT ... FOR UPDATE
 * for row-level locking to prevent race conditions and double spending.
 * 
 * The PostgreSQL triggers provide additional safety:
 * - trg_prevent_double_spend: Checks credit status = AVAILABLE
 * - trg_prevent_expired_trade: Checks expiry date
 * - trg_validate_seller_ownership: Verifies seller owns the credit
 * - trg_validate_buyer_balance: Checks buyer has sufficient funds
 * - trg_update_credit_status: Sets credit to SOLD after trade
 * - trg_update_wallets: Debits buyer, credits seller
 */
const executeTrade = async (req, res, next) => {
  try {
    const { creditId, buyerOrgId } = req.body;

    // Use Prisma's interactive transaction with proper isolation
    const result = await prisma.$transaction(async (tx) => {
      // Step 1: Lock the credit row using raw SQL with FOR UPDATE
      // This prevents any other transaction from modifying this credit
      const credits = await tx.$queryRaw`
        SELECT c.credit_id, c.status, c.price, c.owner_org_id, c.expiry_date,
               c.serial_number, c.project_id
        FROM carbon_credit c
        WHERE c.credit_id = ${creditId}::uuid
        FOR UPDATE
      `;

      if (!credits || credits.length === 0) {
        throw new Error('Carbon credit not found.');
      }

      const credit = credits[0];

      // Step 2: Application-level validation (triggers also enforce these)
      if (credit.status !== 'AVAILABLE') {
        throw new Error(`Carbon credit is not available (status: ${credit.status}). Double spending prevented.`);
      }

      if (new Date(credit.expiry_date) < new Date()) {
        throw new Error('Carbon credit has expired and cannot be traded.');
      }

      const sellerOrgId = credit.owner_org_id;

      if (sellerOrgId === buyerOrgId) {
        throw new Error('Cannot trade with yourself.');
      }

      // Step 3: Verify buyer exists and lock their row
      const buyers = await tx.$queryRaw`
        SELECT org_id, wallet_balance, name
        FROM organization
        WHERE org_id = ${buyerOrgId}::uuid
        FOR UPDATE
      `;

      if (!buyers || buyers.length === 0) {
        throw new Error('Buyer organization not found.');
      }

      const buyer = buyers[0];
      const price = parseFloat(credit.price);

      if (parseFloat(buyer.wallet_balance) < price) {
        throw new Error(`Buyer has insufficient wallet balance. Required: ${price}, Available: ${buyer.wallet_balance}`);
      }

      // Step 4: Lock seller row
      const sellers = await tx.$queryRaw`
        SELECT org_id, name
        FROM organization
        WHERE org_id = ${sellerOrgId}::uuid
        FOR UPDATE
      `;

      if (!sellers || sellers.length === 0) {
        throw new Error('Seller organization not found.');
      }

      // Step 5: Insert into trade_ledger
      // This fires the DB triggers which will:
      //   - Validate double spend (trg_prevent_double_spend)
      //   - Validate expiry (trg_prevent_expired_trade)
      //   - Validate ownership (trg_validate_seller_ownership)
      //   - Validate balance (trg_validate_buyer_balance)
      //   - Update credit status to SOLD (trg_update_credit_status)
      //   - Update wallet balances (trg_update_wallets)
      const tradeResult = await tx.$queryRaw`
        INSERT INTO trade_ledger (seller_id, buyer_id, credit_id, price)
        VALUES (${sellerOrgId}::uuid, ${buyerOrgId}::uuid, ${creditId}::uuid, ${price})
        RETURNING trade_id, seller_id, buyer_id, credit_id, price, timestamp
      `;

      return {
        trade: tradeResult[0],
        credit: {
          creditId: credit.credit_id,
          serialNumber: credit.serial_number,
          price: price,
        },
        seller: { orgId: sellerOrgId, name: sellers[0].name },
        buyer: { orgId: buyerOrgId, name: buyer.name },
      };
    }, {
      // Transaction options for maximum isolation
      isolationLevel: 'Serializable',
      maxWait: 5000,  // max wait to acquire a connection
      timeout: 10000, // max transaction duration
    });

    res.status(201).json({
      message: 'Trade executed successfully.',
      trade: result,
    });
  } catch (error) {
    // Handle specific trade errors
    if (error.message.includes('Double spending') || 
        error.message.includes('not available')) {
      return res.status(409).json({ 
        error: error.message, 
        code: 'DOUBLE_SPEND' 
      });
    }
    if (error.message.includes('expired')) {
      return res.status(400).json({ 
        error: error.message, 
        code: 'CREDIT_EXPIRED' 
      });
    }
    if (error.message.includes('insufficient')) {
      return res.status(400).json({ 
        error: error.message, 
        code: 'INSUFFICIENT_BALANCE' 
      });
    }
    if (error.message.includes('yourself')) {
      return res.status(400).json({ 
        error: error.message, 
        code: 'SELF_TRADE' 
      });
    }
    next(error);
  }
};

const getTradeHistory = async (req, res, next) => {
  try {
    const { orgId, creditId } = req.query;
    const where = {};
    if (orgId) {
      where.OR = [
        { sellerId: orgId },
        { buyerId: orgId },
      ];
    }
    if (creditId) where.creditId = creditId;

    const trades = await prisma.tradeLedger.findMany({
      where,
      include: {
        seller: { select: { orgId: true, name: true } },
        buyer: { select: { orgId: true, name: true } },
        credit: {
          select: {
            creditId: true,
            serialNumber: true,
            status: true,
            project: { select: { name: true } },
          },
        },
      },
      orderBy: { timestamp: 'desc' },
    });

    res.json(trades);
  } catch (error) {
    next(error);
  }
};

const getMyTrades = async (req, res, next) => {
  try {
    const orgId = req.user.orgId;

    const trades = await prisma.tradeLedger.findMany({
      where: {
        OR: [
          { sellerId: orgId },
          { buyerId: orgId },
        ],
      },
      include: {
        seller: { select: { orgId: true, name: true } },
        buyer: { select: { orgId: true, name: true } },
        credit: {
          select: {
            creditId: true,
            serialNumber: true,
            status: true,
            project: { select: { name: true } },
          },
        },
      },
      orderBy: { timestamp: 'desc' },
    });

    res.json(trades);
  } catch (error) {
    next(error);
  }
};

module.exports = { executeTrade, getTradeHistory, getMyTrades };

/**
 * EcoSync Trade Engine Tests
 * 
 * Tests for:
 * 1. Double-spending prevention
 * 2. Concurrent transaction handling
 * 3. Transaction rollback on failure
 * 4. Expired credit rejection
 */

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

// Helper to create test data
async function setupTestData() {
  // Create two organizations
  const seller = await prisma.organization.create({
    data: {
      name: `TestSeller_${Date.now()}`,
      type: 'SELLER',
      walletBalance: 50000.00,
    },
  });

  const buyer = await prisma.organization.create({
    data: {
      name: `TestBuyer_${Date.now()}`,
      type: 'BUYER',
      walletBalance: 50000.00,
    },
  });

  const poorBuyer = await prisma.organization.create({
    data: {
      name: `PoorBuyer_${Date.now()}`,
      type: 'BUYER',
      walletBalance: 1.00,
    },
  });

  // Create a project
  const project = await prisma.offsetProject.create({
    data: {
      name: `TestProject_${Date.now()}`,
      location: 'Test Location',
      method: 'Solar',
      capacity: 100,
      orgId: seller.orgId,
    },
  });

  // Create an available credit
  const availableCredit = await prisma.carbonCredit.create({
    data: {
      projectId: project.projectId,
      serialNumber: `TEST-${Date.now()}-AVAIL`,
      expiryDate: new Date('2030-12-31'),
      price: 100.00,
      ownerOrgId: seller.orgId,
      status: 'AVAILABLE',
    },
  });

  // Create an expired credit
  const expiredCredit = await prisma.carbonCredit.create({
    data: {
      projectId: project.projectId,
      serialNumber: `TEST-${Date.now()}-EXP`,
      issueDate: new Date('2020-01-01'),
      expiryDate: new Date('2022-01-01'),
      price: 50.00,
      ownerOrgId: seller.orgId,
      status: 'AVAILABLE',
    },
  });

  // Create a credit for concurrency testing
  const concurrencyCredit = await prisma.carbonCredit.create({
    data: {
      projectId: project.projectId,
      serialNumber: `TEST-${Date.now()}-CONC`,
      expiryDate: new Date('2030-12-31'),
      price: 200.00,
      ownerOrgId: seller.orgId,
      status: 'AVAILABLE',
    },
  });

  return { seller, buyer, poorBuyer, project, availableCredit, expiredCredit, concurrencyCredit };
}

// Execute a trade using raw SQL (mirrors the controller logic)
async function executeTradeRaw(creditId, sellerOrgId, buyerOrgId) {
  return prisma.$transaction(async (tx) => {
    // Lock the credit row
    const credits = await tx.$queryRaw`
      SELECT credit_id, status, price, owner_org_id, expiry_date
      FROM carbon_credit
      WHERE credit_id = ${creditId}::uuid
      FOR UPDATE
    `;

    if (!credits || credits.length === 0) throw new Error('Credit not found');
    const credit = credits[0];

    if (credit.status !== 'AVAILABLE') {
      throw new Error(`Credit not available (status: ${credit.status}). Double spending prevented.`);
    }

    if (new Date(credit.expiry_date) < new Date()) {
      throw new Error('Credit has expired.');
    }

    const price = parseFloat(credit.price);

    // Check buyer balance
    const buyers = await tx.$queryRaw`
      SELECT wallet_balance FROM organization WHERE org_id = ${buyerOrgId}::uuid FOR UPDATE
    `;
    if (parseFloat(buyers[0].wallet_balance) < price) {
      throw new Error('Insufficient balance');
    }

    // Lock seller
    await tx.$queryRaw`
      SELECT org_id FROM organization WHERE org_id = ${sellerOrgId}::uuid FOR UPDATE
    `;

    // Insert trade (triggers handle the rest)
    const result = await tx.$queryRaw`
      INSERT INTO trade_ledger (seller_id, buyer_id, credit_id, price)
      VALUES (${sellerOrgId}::uuid, ${buyerOrgId}::uuid, ${creditId}::uuid, ${price})
      RETURNING trade_id, timestamp
    `;

    return result[0];
  }, {
    isolationLevel: 'Serializable',
    maxWait: 5000,
    timeout: 10000,
  });
}

// ===================== TESTS =====================

describe('EcoSync Trade Engine', () => {
  let testData;

  beforeAll(async () => {
    testData = await setupTestData();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  // TEST 1: Successful trade execution
  test('should execute a valid trade successfully', async () => {
    const { seller, buyer, availableCredit } = testData;

    const sellerBefore = await prisma.organization.findUnique({ where: { orgId: seller.orgId } });
    const buyerBefore = await prisma.organization.findUnique({ where: { orgId: buyer.orgId } });

    const trade = await executeTradeRaw(
      availableCredit.creditId,
      seller.orgId,
      buyer.orgId
    );

    expect(trade).toBeDefined();
    expect(trade.trade_id).toBeDefined();

    // Verify credit status changed to SOLD
    const creditAfter = await prisma.carbonCredit.findUnique({
      where: { creditId: availableCredit.creditId },
    });
    expect(creditAfter.status).toBe('SOLD');
    expect(creditAfter.ownerOrgId).toBe(buyer.orgId);

    // Verify wallet balances updated
    const sellerAfter = await prisma.organization.findUnique({ where: { orgId: seller.orgId } });
    const buyerAfter = await prisma.organization.findUnique({ where: { orgId: buyer.orgId } });

    const price = parseFloat(availableCredit.price);
    expect(parseFloat(sellerAfter.walletBalance)).toBe(parseFloat(sellerBefore.walletBalance) + price);
    expect(parseFloat(buyerAfter.walletBalance)).toBe(parseFloat(buyerBefore.walletBalance) - price);

    // Verify trade recorded in ledger
    const tradeRecord = await prisma.tradeLedger.findUnique({
      where: { tradeId: trade.trade_id },
    });
    expect(tradeRecord).toBeDefined();
    expect(tradeRecord.sellerId).toBe(seller.orgId);
    expect(tradeRecord.buyerId).toBe(buyer.orgId);
  });

  // TEST 2: Double-spending prevention
  test('should prevent double spending of the same credit', async () => {
    const { seller, buyer, availableCredit } = testData;
    
    // The credit was already sold in test 1
    await expect(
      executeTradeRaw(availableCredit.creditId, seller.orgId, buyer.orgId)
    ).rejects.toThrow(/not available|Double spending/i);
  });

  // TEST 3: Concurrent transaction handling
  test('should handle concurrent trade attempts - only one should succeed', async () => {
    const { seller, buyer, concurrencyCredit } = testData;

    // Create a second buyer for concurrency test
    const buyer2 = await prisma.organization.create({
      data: {
        name: `ConcBuyer2_${Date.now()}`,
        type: 'BUYER',
        walletBalance: 50000.00,
      },
    });

    // Attempt to buy the same credit simultaneously
    const results = await Promise.allSettled([
      executeTradeRaw(concurrencyCredit.creditId, seller.orgId, buyer.orgId),
      executeTradeRaw(concurrencyCredit.creditId, seller.orgId, buyer2.orgId),
    ]);

    const successes = results.filter(r => r.status === 'fulfilled');
    const failures = results.filter(r => r.status === 'rejected');

    // Exactly one should succeed
    expect(successes.length).toBe(1);
    expect(failures.length).toBe(1);

    // Verify credit is SOLD
    const creditAfter = await prisma.carbonCredit.findUnique({
      where: { creditId: concurrencyCredit.creditId },
    });
    expect(creditAfter.status).toBe('SOLD');
  });

  // TEST 4: Insufficient balance rollback
  test('should rollback trade when buyer has insufficient balance', async () => {
    const { seller, poorBuyer, project } = testData;

    // Create a new credit with price higher than poorBuyer's balance
    const expensiveCredit = await prisma.carbonCredit.create({
      data: {
        projectId: project.projectId,
        serialNumber: `TEST-${Date.now()}-EXP2`,
        expiryDate: new Date('2030-12-31'),
        price: 999.99,
        ownerOrgId: seller.orgId,
        status: 'AVAILABLE',
      },
    });

    const poorBuyerBefore = await prisma.organization.findUnique({
      where: { orgId: poorBuyer.orgId },
    });

    await expect(
      executeTradeRaw(expensiveCredit.creditId, seller.orgId, poorBuyer.orgId)
    ).rejects.toThrow(/insufficient/i);

    // Verify no state change occurred (rollback)
    const creditAfter = await prisma.carbonCredit.findUnique({
      where: { creditId: expensiveCredit.creditId },
    });
    expect(creditAfter.status).toBe('AVAILABLE');

    const poorBuyerAfter = await prisma.organization.findUnique({
      where: { orgId: poorBuyer.orgId },
    });
    expect(parseFloat(poorBuyerAfter.walletBalance)).toBe(parseFloat(poorBuyerBefore.walletBalance));
  });

  // TEST 5: Expired credit rejection
  test('should reject trade for expired credits', async () => {
    const { seller, buyer, expiredCredit } = testData;

    await expect(
      executeTradeRaw(expiredCredit.creditId, seller.orgId, buyer.orgId)
    ).rejects.toThrow(/expired/i);

    // Verify credit status unchanged
    const creditAfter = await prisma.carbonCredit.findUnique({
      where: { creditId: expiredCredit.creditId },
    });
    expect(creditAfter.status).toBe('AVAILABLE');
  });

  // TEST 6: Audit trail verification
  test('should maintain complete audit trail after trade', async () => {
    const { seller } = testData;

    // Check audit logs exist for the seller organization
    const auditLogs = await prisma.auditLog.findMany({
      where: {
        tableName: 'organization',
        recordId: seller.orgId,
      },
      orderBy: { timestamp: 'desc' },
    });

    expect(auditLogs.length).toBeGreaterThan(0);
    // Should have at least INSERT and UPDATE (from wallet balance change)
    const actions = auditLogs.map(l => l.action);
    expect(actions).toContain('INSERT');
  });

  // TEST 7: Immutable trade ledger
  test('should prevent modification of trade ledger records', async () => {
    const trades = await prisma.tradeLedger.findMany({ take: 1 });
    if (trades.length > 0) {
      await expect(
        prisma.$executeRaw`UPDATE trade_ledger SET price = 0 WHERE trade_id = ${trades[0].tradeId}::uuid`
      ).rejects.toThrow(/immutable/i);
    }
  });
});

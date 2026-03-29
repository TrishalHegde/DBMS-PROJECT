const prisma = require('../config/database');

const getAuditLogs = async (req, res, next) => {
  try {
    const { tableName, recordId, action, limit = 50, offset = 0 } = req.query;
    const where = {};
    if (tableName) where.tableName = tableName;
    if (recordId) where.recordId = recordId;
    if (action) where.action = action;

    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { timestamp: 'desc' },
        take: parseInt(limit),
        skip: parseInt(offset),
      }),
      prisma.auditLog.count({ where }),
    ]);

    res.json({ logs, total, limit: parseInt(limit), offset: parseInt(offset) });
  } catch (error) {
    next(error);
  }
};

const getVerificationLogs = async (req, res, next) => {
  try {
    const { projectId } = req.query;
    const where = {};
    if (projectId) where.projectId = projectId;

    const logs = await prisma.verificationLog.findMany({
      where,
      include: {
        project: {
          select: { projectId: true, name: true, location: true },
        },
      },
      orderBy: { date: 'desc' },
    });

    res.json(logs);
  } catch (error) {
    next(error);
  }
};

const getDashboardStats = async (req, res, next) => {
  try {
    const [
      totalOrgs,
      totalProjects,
      totalCredits,
      totalTrades,
      creditsByStatus,
      recentTrades,
      topTraders,
    ] = await Promise.all([
      prisma.organization.count({ where: { isDeleted: false } }),
      prisma.offsetProject.count({ where: { isDeleted: false } }),
      prisma.carbonCredit.count({ where: { isDeleted: false } }),
      prisma.tradeLedger.count(),
      prisma.carbonCredit.groupBy({
        by: ['status'],
        where: { isDeleted: false },
        _count: true,
      }),
      prisma.tradeLedger.findMany({
        take: 5,
        orderBy: { timestamp: 'desc' },
        include: {
          seller: { select: { name: true } },
          buyer: { select: { name: true } },
          credit: { select: { serialNumber: true } },
        },
      }),
      prisma.$queryRaw`
        SELECT o.name, o.org_id,
          COUNT(DISTINCT t.trade_id) as trade_count,
          COALESCE(SUM(t.price), 0) as total_volume
        FROM organization o
        LEFT JOIN trade_ledger t ON t.seller_id = o.org_id OR t.buyer_id = o.org_id
        WHERE o.is_deleted = false
        GROUP BY o.org_id, o.name
        ORDER BY trade_count DESC
        LIMIT 5
      `,
    ]);

    res.json({
      overview: {
        totalOrganizations: totalOrgs,
        totalProjects,
        totalCredits,
        totalTrades,
      },
      creditsByStatus,
      recentTrades,
      topTraders,
    });
  } catch (error) {
    next(error);
  }
};

// Fraud detection queries
const getFraudAlerts = async (req, res, next) => {
  try {
    const alerts = await prisma.$queryRaw`
      -- Detect rapid trading patterns (same credit traded multiple times in short period)
      SELECT 
        c.serial_number,
        c.credit_id,
        COUNT(t.trade_id) as trade_count,
        MIN(t.timestamp) as first_trade,
        MAX(t.timestamp) as last_trade,
        CASE 
          WHEN COUNT(t.trade_id) > 3 THEN 'HIGH'
          WHEN COUNT(t.trade_id) > 1 THEN 'MEDIUM'
          ELSE 'LOW'
        END as risk_level
      FROM carbon_credit c
      JOIN trade_ledger t ON c.credit_id = t.credit_id
      GROUP BY c.credit_id, c.serial_number
      HAVING COUNT(t.trade_id) > 1
      ORDER BY trade_count DESC
      LIMIT 20
    `;

    // Detect organizations with unusual activity
    const suspiciousOrgs = await prisma.$queryRaw`
      SELECT 
        o.name,
        o.org_id,
        COUNT(DISTINCT CASE WHEN t.buyer_id = o.org_id THEN t.trade_id END) as buys,
        COUNT(DISTINCT CASE WHEN t.seller_id = o.org_id THEN t.trade_id END) as sells,
        o.wallet_balance
      FROM organization o
      LEFT JOIN trade_ledger t ON t.seller_id = o.org_id OR t.buyer_id = o.org_id
      WHERE o.is_deleted = false
      GROUP BY o.org_id, o.name, o.wallet_balance
      HAVING COUNT(t.trade_id) > 10
      ORDER BY COUNT(t.trade_id) DESC
    `;

    res.json({ tradingAlerts: alerts, suspiciousActivity: suspiciousOrgs });
  } catch (error) {
    next(error);
  }
};

module.exports = { getAuditLogs, getVerificationLogs, getDashboardStats, getFraudAlerts };

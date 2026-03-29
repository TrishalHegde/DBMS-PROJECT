const prisma = require('../config/database');

const getAll = async (req, res, next) => {
  try {
    const organizations = await prisma.organization.findMany({
      where: { isDeleted: false },
      include: {
        _count: {
          select: {
            projects: true,
            ownedCredits: true,
            users: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(organizations);
  } catch (error) {
    next(error);
  }
};

const getById = async (req, res, next) => {
  try {
    const org = await prisma.organization.findUnique({
      where: { orgId: req.params.id },
      include: {
        projects: { where: { isDeleted: false } },
        ownedCredits: { where: { isDeleted: false } },
        _count: {
          select: {
            salesAsSeller: true,
            salesAsBuyer: true,
          },
        },
      },
    });

    if (!org || org.isDeleted) {
      return res.status(404).json({ error: 'Organization not found.' });
    }

    res.json(org);
  } catch (error) {
    next(error);
  }
};

const update = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Only allow org managers/admins to update their own org (or admins any org)
    if (req.user.role !== 'ADMIN' && req.user.orgId !== id) {
      return res.status(403).json({ error: 'You can only update your own organization.' });
    }

    const { name, type, walletBalance } = req.body;
    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (type !== undefined) updateData.type = type;
    if (walletBalance !== undefined && req.user.role === 'ADMIN') {
      updateData.walletBalance = parseFloat(walletBalance);
    }

    const org = await prisma.organization.update({
      where: { orgId: id },
      data: updateData,
    });

    res.json(org);
  } catch (error) {
    next(error);
  }
};

const getStats = async (req, res, next) => {
  try {
    const orgId = req.user.orgId;

    const [org, creditStats, tradeStats] = await Promise.all([
      prisma.organization.findUnique({ where: { orgId } }),
      prisma.carbonCredit.groupBy({
        by: ['status'],
        where: { ownerOrgId: orgId, isDeleted: false },
        _count: true,
      }),
      prisma.$queryRaw`
        SELECT
          COUNT(*) FILTER (WHERE seller_id = ${orgId}::uuid) as total_sales,
          COUNT(*) FILTER (WHERE buyer_id = ${orgId}::uuid) as total_purchases,
          COALESCE(SUM(price) FILTER (WHERE seller_id = ${orgId}::uuid), 0) as revenue,
          COALESCE(SUM(price) FILTER (WHERE buyer_id = ${orgId}::uuid), 0) as spent
        FROM trade_ledger
        WHERE seller_id = ${orgId}::uuid OR buyer_id = ${orgId}::uuid
      `,
    ]);

    res.json({
      organization: org,
      credits: creditStats,
      trades: tradeStats[0] || { total_sales: 0, total_purchases: 0, revenue: 0, spent: 0 },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { getAll, getById, update, getStats };

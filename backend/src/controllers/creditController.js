const prisma = require('../config/database');

const issue = async (req, res, next) => {
  try {
    const { projectId, expiryDate, price, quantity = 1 } = req.body;

    // Verify the project exists and belongs to user's org
    const project = await prisma.offsetProject.findUnique({
      where: { projectId },
    });

    if (!project || project.isDeleted) {
      return res.status(404).json({ error: 'Project not found.' });
    }

    if (req.user.role !== 'ADMIN' && req.user.orgId !== project.orgId) {
      return res.status(403).json({ error: 'You can only issue credits for your own projects.' });
    }

    // Check capacity
    const existingCredits = await prisma.carbonCredit.count({
      where: { projectId, isDeleted: false },
    });

    if (existingCredits + quantity > project.capacity) {
      return res.status(400).json({
        error: `Cannot issue ${quantity} credits. Project capacity is ${project.capacity}, already issued ${existingCredits}.`,
      });
    }

    // Issue credits
    const credits = [];
    for (let i = 0; i < quantity; i++) {
      const serialNumber = `EC-${Date.now()}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
      credits.push({
        projectId,
        serialNumber,
        expiryDate: new Date(expiryDate),
        price: parseFloat(price),
        ownerOrgId: project.orgId,
      });
    }

    const created = await prisma.carbonCredit.createMany({ data: credits });

    // Fetch the created credits
    const issuedCredits = await prisma.carbonCredit.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
      take: quantity,
    });

    res.status(201).json({
      message: `Successfully issued ${created.count} carbon credit(s).`,
      credits: issuedCredits,
    });
  } catch (error) {
    next(error);
  }
};

const getAll = async (req, res, next) => {
  try {
    const { status, projectId, ownerOrgId } = req.query;
    const where = { isDeleted: false };
    if (status) where.status = status;
    if (projectId) where.projectId = projectId;
    if (ownerOrgId) where.ownerOrgId = ownerOrgId;

    const credits = await prisma.carbonCredit.findMany({
      where,
      include: {
        project: {
          select: { projectId: true, name: true, location: true, method: true },
        },
        owner: {
          select: { orgId: true, name: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(credits);
  } catch (error) {
    next(error);
  }
};

const getById = async (req, res, next) => {
  try {
    const credit = await prisma.carbonCredit.findUnique({
      where: { creditId: req.params.id },
      include: {
        project: {
          include: {
            organization: { select: { orgId: true, name: true } },
          },
        },
        owner: { select: { orgId: true, name: true } },
        trades: {
          include: {
            seller: { select: { orgId: true, name: true } },
            buyer: { select: { orgId: true, name: true } },
          },
          orderBy: { timestamp: 'desc' },
        },
      },
    });

    if (!credit || credit.isDeleted) {
      return res.status(404).json({ error: 'Carbon credit not found.' });
    }

    res.json(credit);
  } catch (error) {
    next(error);
  }
};

const retire = async (req, res, next) => {
  try {
    const { id } = req.params;

    const credit = await prisma.carbonCredit.findUnique({ where: { creditId: id } });
    if (!credit || credit.isDeleted) {
      return res.status(404).json({ error: 'Carbon credit not found.' });
    }

    if (req.user.role !== 'ADMIN' && req.user.orgId !== credit.ownerOrgId) {
      return res.status(403).json({ error: 'You can only retire credits you own.' });
    }

    if (credit.status !== 'AVAILABLE') {
      return res.status(400).json({ error: 'Only available credits can be retired.' });
    }

    const retired = await prisma.carbonCredit.update({
      where: { creditId: id },
      data: { status: 'RETIRED' },
    });

    res.json({ message: 'Credit retired successfully.', credit: retired });
  } catch (error) {
    next(error);
  }
};

module.exports = { issue, getAll, getById, retire };

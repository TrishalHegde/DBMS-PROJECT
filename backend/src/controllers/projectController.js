const prisma = require('../config/database');

const create = async (req, res, next) => {
  try {
    const { name, location, method, capacity } = req.body;
    const orgId = req.user.orgId;

    const project = await prisma.offsetProject.create({
      data: {
        name,
        location,
        method,
        capacity: parseInt(capacity),
        orgId,
      },
      include: { organization: true },
    });

    res.status(201).json(project);
  } catch (error) {
    next(error);
  }
};

const getAll = async (req, res, next) => {
  try {
    const { orgId } = req.query;
    const where = { isDeleted: false };
    if (orgId) where.orgId = orgId;

    const projects = await prisma.offsetProject.findMany({
      where,
      include: {
        organization: { select: { orgId: true, name: true } },
        _count: { select: { credits: true, verificationLogs: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(projects);
  } catch (error) {
    next(error);
  }
};

const getById = async (req, res, next) => {
  try {
    const project = await prisma.offsetProject.findUnique({
      where: { projectId: req.params.id },
      include: {
        organization: { select: { orgId: true, name: true } },
        credits: { where: { isDeleted: false } },
        verificationLogs: { orderBy: { date: 'desc' } },
      },
    });

    if (!project || project.isDeleted) {
      return res.status(404).json({ error: 'Project not found.' });
    }

    res.json(project);
  } catch (error) {
    next(error);
  }
};

const update = async (req, res, next) => {
  try {
    const { id } = req.params;

    const project = await prisma.offsetProject.findUnique({ where: { projectId: id } });
    if (!project || project.isDeleted) {
      return res.status(404).json({ error: 'Project not found.' });
    }

    if (req.user.role !== 'ADMIN' && req.user.orgId !== project.orgId) {
      return res.status(403).json({ error: 'You can only update your own projects.' });
    }

    const { name, location, method, capacity } = req.body;
    const updateData = {};
    if (name) updateData.name = name;
    if (location) updateData.location = location;
    if (method) updateData.method = method;
    if (capacity) updateData.capacity = parseInt(capacity);

    const updated = await prisma.offsetProject.update({
      where: { projectId: id },
      data: updateData,
      include: { organization: true },
    });

    res.json(updated);
  } catch (error) {
    next(error);
  }
};

const verify = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { notes } = req.body;

    const project = await prisma.offsetProject.findUnique({ where: { projectId: id } });
    if (!project || project.isDeleted) {
      return res.status(404).json({ error: 'Project not found.' });
    }

    const log = await prisma.verificationLog.create({
      data: {
        projectId: id,
        verifiedBy: req.user.name,
        status: 'VERIFIED',
        notes: notes || null,
      },
    });

    res.status(201).json(log);
  } catch (error) {
    next(error);
  }
};

module.exports = { create, getAll, getById, update, verify };

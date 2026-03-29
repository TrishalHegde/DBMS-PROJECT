const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../config/database');
const config = require('../config/app');

const register = async (req, res, next) => {
  try {
    const { email, password, name, orgName, orgType } = req.body;

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return res.status(409).json({ error: 'User with this email already exists.' });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 12);

    // Create organization and user in a transaction
    const result = await prisma.$transaction(async (tx) => {
      // Check if org name already exists
      const existingOrg = await tx.organization.findUnique({ where: { name: orgName } });

      let org;
      if (existingOrg) {
        org = existingOrg;
      } else {
        org = await tx.organization.create({
          data: {
            name: orgName,
            type: orgType || 'BOTH',
            walletBalance: 10000.00, // Starting balance for demo
          },
        });
      }

      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          name,
          orgId: org.orgId,
          role: existingOrg ? 'TRADER' : 'ORG_MANAGER',
        },
        include: { organization: true },
      });

      return user;
    });

    const token = jwt.sign(
      { userId: result.userId, orgId: result.orgId, role: result.role },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn }
    );

    res.status(201).json({
      message: 'Registration successful.',
      token,
      user: {
        userId: result.userId,
        email: result.email,
        name: result.name,
        role: result.role,
        organization: {
          orgId: result.organization.orgId,
          name: result.organization.name,
          type: result.organization.type,
          walletBalance: result.organization.walletBalance,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const user = await prisma.user.findUnique({
      where: { email },
      include: { organization: true },
    });

    if (!user || user.isDeleted) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const isValidPassword = await bcrypt.compare(password, user.passwordHash);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = jwt.sign(
      { userId: user.userId, orgId: user.orgId, role: user.role },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn }
    );

    res.json({
      message: 'Login successful.',
      token,
      user: {
        userId: user.userId,
        email: user.email,
        name: user.name,
        role: user.role,
        organization: {
          orgId: user.organization.orgId,
          name: user.organization.name,
          type: user.organization.type,
          walletBalance: user.organization.walletBalance,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

const getProfile = async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { userId: req.user.userId },
      include: { organization: true },
    });

    res.json({
      userId: user.userId,
      email: user.email,
      name: user.name,
      role: user.role,
      organization: {
        orgId: user.organization.orgId,
        name: user.organization.name,
        type: user.organization.type,
        walletBalance: user.organization.walletBalance,
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { register, login, getProfile };

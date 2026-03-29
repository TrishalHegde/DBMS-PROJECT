require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config/app');
const errorHandler = require('./middleware/errorHandler');

// BigInt serialization (needed for Prisma raw query results)
BigInt.prototype.toJSON = function () {
  return Number(this);
};

// Import routes
const authRoutes = require('./routes/auth');
const organizationRoutes = require('./routes/organizations');
const projectRoutes = require('./routes/projects');
const creditRoutes = require('./routes/credits');
const tradeRoutes = require('./routes/trades');
const auditRoutes = require('./routes/audit');

const app = express();

// Security middleware
app.use(helmet());
app.use(cors({
  origin: config.frontendUrl,
  credentials: true,
}));

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Request logging in development
if (config.nodeEnv === 'development') {
  app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} ${req.method} ${req.path}`);
    next();
  });
}

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'EcoSync API',
    timestamp: new Date().toISOString(),
    environment: config.nodeEnv,
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/organizations', organizationRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/credits', creditRoutes);
app.use('/api/trades', tradeRoutes);
app.use('/api/audit', auditRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.path} not found.` });
});

// Global error handler
app.use(errorHandler);

// Start server
const PORT = config.port;
app.listen(PORT, () => {
  console.log(`
  ╔══════════════════════════════════════════╗
  ║  🌿 EcoSync API Server                  ║
  ║  Running on port ${PORT}                    ║
  ║  Environment: ${config.nodeEnv.padEnd(22)}  ║
  ╚══════════════════════════════════════════╝
  `);
});

module.exports = app;

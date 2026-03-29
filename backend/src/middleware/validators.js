const { body, param, query } = require('express-validator');
const { validationResult } = require('express-validator');

// Middleware to check validation results
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      error: 'Validation failed.',
      details: errors.array(),
    });
  }
  next();
};

// Auth validators
const registerValidation = [
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('orgName').trim().notEmpty().withMessage('Organization name is required'),
  body('orgType').optional().isIn(['BUYER', 'SELLER', 'BOTH']).withMessage('Invalid organization type'),
  validate,
];

const loginValidation = [
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('password').notEmpty().withMessage('Password is required'),
  validate,
];

// Organization validators
const updateOrgValidation = [
  param('id').isUUID().withMessage('Valid organization ID is required'),
  body('name').optional().trim().notEmpty().withMessage('Name cannot be empty'),
  body('type').optional().isIn(['BUYER', 'SELLER', 'BOTH']).withMessage('Invalid organization type'),
  body('walletBalance').optional().isDecimal({ decimal_digits: '0,2' }).withMessage('Invalid wallet balance'),
  validate,
];

// Project validators
const createProjectValidation = [
  body('name').trim().notEmpty().withMessage('Project name is required'),
  body('location').trim().notEmpty().withMessage('Location is required'),
  body('method').trim().notEmpty().withMessage('Method is required'),
  body('capacity').isInt({ min: 1 }).withMessage('Capacity must be a positive integer'),
  validate,
];

// Credit validators
const issueCreditValidation = [
  body('projectId').isUUID().withMessage('Valid project ID is required'),
  body('expiryDate').isISO8601().withMessage('Valid expiry date is required'),
  body('price').isDecimal({ decimal_digits: '0,2' }).toFloat().withMessage('Valid price is required'),
  body('quantity').optional().isInt({ min: 1, max: 1000 }).withMessage('Quantity must be 1-1000'),
  validate,
];

// Trade validators
const executeTradeValidation = [
  body('creditId').isUUID().withMessage('Valid credit ID is required'),
  body('buyerOrgId').isUUID().withMessage('Valid buyer organization ID is required'),
  validate,
];

// UUID param validator
const uuidParam = [
  param('id').isUUID().withMessage('Valid UUID is required'),
  validate,
];

module.exports = {
  registerValidation,
  loginValidation,
  updateOrgValidation,
  createProjectValidation,
  issueCreditValidation,
  executeTradeValidation,
  uuidParam,
  validate,
};

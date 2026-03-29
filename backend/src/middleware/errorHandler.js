const errorHandler = (err, req, res, next) => {
  console.error('Error:', err);

  // Prisma errors
  if (err.code === 'P2002') {
    return res.status(409).json({
      error: 'A record with this unique value already exists.',
      field: err.meta?.target,
    });
  }

  if (err.code === 'P2025') {
    return res.status(404).json({
      error: 'Record not found.',
    });
  }

  // PostgreSQL trigger errors (from our custom triggers)
  if (err.message && err.message.includes('Double spending prevented')) {
    return res.status(409).json({
      error: 'This carbon credit has already been sold. Double spending prevented.',
      code: 'DOUBLE_SPEND',
    });
  }

  if (err.message && err.message.includes('has expired')) {
    return res.status(400).json({
      error: 'This carbon credit has expired and cannot be traded.',
      code: 'CREDIT_EXPIRED',
    });
  }

  if (err.message && err.message.includes('does not own')) {
    return res.status(403).json({
      error: 'Seller does not own this carbon credit.',
      code: 'NOT_OWNER',
    });
  }

  if (err.message && err.message.includes('insufficient wallet balance')) {
    return res.status(400).json({
      error: 'Buyer has insufficient wallet balance.',
      code: 'INSUFFICIENT_BALANCE',
    });
  }

  if (err.message && err.message.includes('immutable')) {
    return res.status(403).json({
      error: 'This record is immutable and cannot be modified.',
      code: 'IMMUTABLE_RECORD',
    });
  }

  // Validation errors
  if (err.type === 'validation') {
    return res.status(400).json({
      error: 'Validation failed.',
      details: err.errors,
    });
  }

  // Default server error
  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === 'production'
      ? 'Internal server error.'
      : err.message || 'Internal server error.',
  });
};

module.exports = errorHandler;

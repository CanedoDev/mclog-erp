const { timingSafeEqual } = require('node:crypto');

function csrfProtection(req, res, next) {
  // Exempt safe HTTP methods
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  // Verify CSRF token from header
  const tokenFromHeader = req.headers['x-csrf-token'];
  const storedToken = req.session?.csrfToken;
  const provided = typeof tokenFromHeader === 'string' ? Buffer.from(tokenFromHeader, 'utf8') : Buffer.alloc(0);
  const expected = typeof storedToken === 'string' ? Buffer.from(storedToken, 'utf8') : Buffer.alloc(0);
  if (!provided.length || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return res.status(403).json({
      error: {
        code: 'CSRF_INVALID',
        message: 'Token CSRF ausente ou inválido.',
        details: null
      }
    });
  }

  next();
}

module.exports = csrfProtection;

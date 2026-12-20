const csrfProtection = require('./csrf');
const auditContext = require('../utils/auditContext');

async function requireAuth(req, res, next) {
  if (!req.session || !req.session.userId) {
    return res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: 'Sessão inválida ou expirada. Faça login para continuar.',
        details: null
      }
    });
  }

  let current;
  try { current = await require('../services/authService').getSessionContext(req.session.userId); }
  catch (error) { return next(error); }
  if (current?.active !== true || !req.session.userVersion || current.sessionVersion !== req.session.userVersion) {
    return req.session.destroy(() => res.status(401).json({ error: { code: 'SESSION_REVOKED', message: 'Sessão expirada ou revogada. Entre novamente.' } }));
  }
  req.user = {
    id: current.id,
    username: current.username,
    name: current.name,
    role: current.role,
    organizationId: current.organizationId
  };

  return auditContext.run({
    userId: current.id,
    organizationId: current.organizationId,
    ipAddress: req.ip || ''
  }, next);
}

function requireAdmin(req, res, next) {
  return requireAuth(req, res, error => {
    if (error) return next(error);
    if (req.user?.role !== 'ADMIN') {
      return res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'Permissão negada. Apenas administradores podem executar esta ação.',
          details: null
        }
      });
    }
    return csrfProtection(req, res, next);
  });
}

module.exports = {
  requireAuth,
  requireAdmin
};

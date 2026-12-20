const authService = require('../services/authService');
const quota = require('../middlewares/requestQuota');
const env = require('../config/env');
const auditService = require('../services/auditService');
const { z } = require('zod');
const crypto = require('crypto');
const { promisify } = require('node:util');
const { cookieOptions, authenticatedMaxAge } = require('../config/sessionPolicy');

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Usuário ou e-mail é obrigatório').max(254).toLowerCase(),
  password: z.string().min(1, 'Senha é obrigatória').max(128)
});

async function startSession(req, user) {
  await promisify(req.session.regenerate.bind(req.session))();
  Object.assign(req.session, {
    userId: user.id,
    organizationId: user.organizationId,
    userVersion: user.sessionVersion,
    csrfToken: crypto.randomBytes(24).toString('hex')
  });
  req.session.cookie.maxAge = authenticatedMaxAge;
  req.session.cookie.originalMaxAge = authenticatedMaxAge;
  await promisify(req.session.save.bind(req.session))();
}

class AuthController {
  async login(req, res, next) {
    const clientIp = req.ip || 'local';
    try {
      const payload = loginSchema.parse(req.body);

      if (env.NODE_ENV !== 'test' && !await quota.reserveLogin(payload.username, clientIp)) {
        await auditService.logRejectedLogin('AUTH_LOGIN_BLOCKED', clientIp);
        return res.set('Retry-After', '900').status(429).json({
          error: { code: 'LOGIN_RATE_LIMIT', message: 'Muitas tentativas. Aguarde antes de tentar novamente.' }
        });
      }
      const user = await authService.login(payload);
      if (env.NODE_ENV !== 'test') await quota.resetLogin(payload.username, clientIp);
      await startSession(req, user);
      await auditService.log({
        organizationId: user.organizationId,
        userId: user.id,
        action: 'AUTH_LOGIN_SUCCESS',
        entityType: 'USER',
        entityId: user.id,
        payload: { username: user.username, role: user.role },
        ipAddress: clientIp
      });
      res.json({ user, csrfToken: req.session.csrfToken });
    } catch (err) {
      if (err.code === 'INVALID_CREDENTIALS') await auditService.logRejectedLogin('AUTH_LOGIN_FAILED', clientIp);
      next(err);
    }
  }

  async logout(req, res, next) {
    const orgId = req.user.organizationId;
    const userId = req.user.id;
    const clientIp = req.ip || 'local';

    req.session.destroy(async (err) => {
      if (err) return next(err);
      if (orgId && userId) {
        await auditService.log({
          organizationId: orgId,
          userId,
          action: 'AUTH_LOGOUT',
          entityType: 'USER',
          entityId: userId,
          ipAddress: clientIp
        });
      }
      res.clearCookie('mclog_sid', cookieOptions);
      res.json({ message: 'Logout realizado com sucesso.' });
    });
  }

  async me(req, res, next) {
    try {
      const user = await authService.getCurrentUser(req.user.id);
      res.json({
        user,
        csrfToken: req.session.csrfToken
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new AuthController();

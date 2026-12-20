const { z } = require('zod');
const securityLgpdService = require('../services/securityLgpdService');

const portabilitySchema = z.object({
  subjectType: z.enum(['CUSTOMER', 'DRIVER']),
  subjectId: z.string().min(1, 'ID do titular é obrigatório')
});

const anonymizeSchema = z.object({
  subjectType: z.enum(['CUSTOMER', 'DRIVER']),
  subjectId: z.string().min(1, 'ID do titular é obrigatório'),
  reason: z.string().min(3, 'Informe a justificativa ou solicitação do titular').optional()
});

class SecurityController {
  async getGovernance(req, res, next) {
    try {
      const overview = await securityLgpdService.getLgpdGovernanceOverview(req.user.organizationId);
      res.json(overview);
    } catch (err) {
      next(err);
    }
  }

  async listAuditLogs(req, res, next) {
    try {
      const logs = await securityLgpdService.listAuditLogs(req.user.organizationId, {
        action: req.query.action,
        entityType: req.query.entityType,
        limit: req.query.limit
      });
      res.json(logs);
    } catch (err) {
      next(err);
    }
  }

  async listSessions(req, res, next) {
    try {
      const sessions = await securityLgpdService.listActiveSessions(
        req.user.organizationId,
        req.sessionID
      );
      res.json(sessions);
    } catch (err) {
      next(err);
    }
  }

  async revokeOtherSessions(req, res, next) {
    try {
      const result = await securityLgpdService.revokeOtherSessions(
        req.user.organizationId,
        req.sessionID,
        req.user,
        req.ip
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async exportPortability(req, res, next) {
    try {
      const payload = portabilitySchema.parse(req.body);
      const dossier = await securityLgpdService.exportSubjectPortability(req.user.organizationId, {
        ...payload,
        actorUser: req.user,
        ipAddress: req.ip
      });
      res.json(dossier);
    } catch (err) {
      next(err);
    }
  }

  async anonymizeSubject(req, res, next) {
    try {
      const payload = anonymizeSchema.parse(req.body);
      const result = await securityLgpdService.anonymizeSubject(req.user.organizationId, {
        ...payload,
        actorUser: req.user,
        ipAddress: req.ip
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

}

module.exports = new SecurityController();

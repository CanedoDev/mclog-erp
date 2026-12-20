const prisma = require('../config/prisma');

const SENSITIVE_KEYS = new Set([
  'password',
  'currentpassword',
  'newpassword',
  'passwordhash',
  'csrftoken',
  'secret',
  'session_secret',
  'token',
  'authorization',
  'cookie'
]);

function sanitizePayload(value, depth = 0) {
  if (depth > 4 || value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.slice(0, 25).map(item => sanitizePayload(item, depth + 1));
  }
  if (typeof value === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(String(k).toLowerCase())) {
        clean[k] = '[REDACTED]';
      } else {
        clean[k] = sanitizePayload(v, depth + 1);
      }
    }
    return clean;
  }
  if (typeof value === 'string' && value.length > 500) {
    return value.slice(0, 500) + '...';
  }
  return value;
}

function maskIpAddress(ip) {
  if (!ip || typeof ip !== 'string') return null;
  const trimmed = ip.split(',')[0].trim();
  return trimmed.slice(0, 64);
}

class AuditService {
  sanitizePayload(payload) {
    return sanitizePayload(payload);
  }

  async logRejectedLogin(action, ipAddress) {
    try {
      // O ERP provisiona uma empresa. A tentativa não comprova a identidade de um usuário.
      const organization = await prisma.organization.findFirst({
        orderBy: { createdAt: 'asc' },
        select: { id: true }
      });
      if (organization) await this.log({ organizationId: organization.id, action, entityType: 'USER', ipAddress });
    } catch {
      // Preserve a resposta de autenticação se o registro de auditoria estiver indisponível.
    }
  }

  async log({
    tx,
    organizationId,
    userId = null,
    action,
    entityType,
    entityId = null,
    payload = null,
    ipAddress = null
  }) {
    if (!organizationId || !action || !entityType) return null;
    const client = tx || prisma;
    try {
      const serialized = payload ? JSON.stringify(sanitizePayload(payload)) : null;
      return await client.auditLog.create({
        data: {
          organizationId,
          userId: userId || null,
          action: String(action).slice(0, 120),
          entityType: String(entityType).slice(0, 80),
          entityId: entityId ? String(entityId).slice(0, 120) : null,
          payload: serialized ? serialized.slice(0, 4000) : null,
          ipAddress: maskIpAddress(ipAddress)
        }
      });
    } catch {
      // Never break business flow if audit log write fails in mocked unit tests
      return null;
    }
  }
}

module.exports = new AuditService();

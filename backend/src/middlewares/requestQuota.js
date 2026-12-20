const crypto = require('node:crypto');
const prisma = require('../config/prisma');
const env = require('../config/env');

function quotaKey(scope, value) {
  return scope + ':' + crypto.createHmac('sha256', env.SESSION_SECRET).update(value).digest('hex');
}

async function reserve(key, limit, windowMs) {
  const now = new Date();
  const end = new Date(now.getTime() + windowMs);
  // One atomic statement serializes reservations across all instances.
  const rows = await prisma.$queryRaw`
    INSERT INTO "mclog"."request_quotas" AS quota ("key", "count", "expires_at")
    VALUES (${key}, 1, ${end})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN quota."expires_at" <= ${now} THEN 1 ELSE quota."count" + 1 END,
      "expires_at" = CASE WHEN quota."expires_at" <= ${now} THEN EXCLUDED."expires_at" ELSE quota."expires_at" END
    WHERE quota."expires_at" <= ${now} OR quota."count" < ${limit}
    RETURNING "key"`;
  return rows.length === 1;
}

async function reserveLogin(username, ip) {
  const window = 15 * 60 * 1000;
  if (!await reserve(quotaKey('login-ip', ip), 12, window)) return false;
  return reserve(quotaKey('login-user-ip', JSON.stringify([username, ip])), 6, window);
}

async function resetLogin(username, ip) {
  await prisma.requestQuota.deleteMany({ where: { key: quotaKey('login-user-ip', JSON.stringify([username, ip])) } });
}

async function reserveCsrf(ip) {
  if (!await reserve(quotaKey('csrf-ip', ip), 12, 60000)) return false;
  if (await reserve('maintenance:cleanup', 1, 60000)) await clearExpired();
  return true;
}

function reserveAttachmentUpload(organizationId, userId) {
  return reserve(quotaKey('attachment-upload', JSON.stringify([organizationId, userId])), 10, 60000);
}

async function clearExpired() {
  const now = new Date();
  await prisma.$transaction([
    prisma.session.deleteMany({ where: { expires: { lt: Math.floor(now.getTime() / 1000) } } }),
    prisma.requestQuota.deleteMany({ where: { expiresAt: { lt: now } } })
  ]);
}

module.exports = { reserveLogin, reserveCsrf, resetLogin, reserveAttachmentUpload };

const { Router } = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const { requireAdmin } = require('../middlewares/auth');

const router = Router();
const actions = ['DB_INSERT', 'DB_UPDATE', 'DB_DELETE'];
const querySchema = z.object({
  action: z.enum(actions).optional(),
  entity: z.string().regex(/^[a-z_]{1,40}$/).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1)
});

router.get('/', requireAdmin, async (req, res, next) => {
  try {
    const query = querySchema.parse(req.query);
    const rows = await prisma.auditLog.findMany({
      where: {
        organizationId: req.user.organizationId,
        action: query.action || { in: actions },
        ...(query.entity ? { entityType: query.entity } : {})
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * 25,
      take: 26,
      select: { id: true, action: true, entityType: true, entityId: true, payload: true, createdAt: true }
    });
    res.json({
      hasMore: rows.length > 25,
      entries: rows.slice(0, 25).map(({ payload, ...row }) => ({ ...row, fields: JSON.parse(payload).fields }))
    });
  } catch (error) { next(error); }
});
module.exports = router;

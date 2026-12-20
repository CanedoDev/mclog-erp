const { Router } = require('express');
const { z } = require('zod');
const { requireAdmin } = require('../middlewares/auth');
const service = require('../services/collaboratorService');
const pagination = require('../utils/pagination');
const { validDate } = require('../utils/reportMetrics');

const router = Router();
const id = z.string().uuid();
const status = z.enum(['ATIVO', 'INATIVO']);
const filters = z.object({ search: z.string().trim().max(160).optional(), status: status.optional() });
const data = z.strictObject({
  name: z.string().trim().min(1).max(160),
  position: z.string().trim().min(1).max(120),
  email: z.string().trim().max(254).email().nullish(),
  phone: z.string().trim().max(40).nullish(),
  document: z.string().trim().min(1).max(40).nullish(),
  admissionDate: z.string().refine(validDate, 'Informe uma data no formato AAAA-MM-DD.').transform(value => new Date(value)).nullish(),
  userId: id.nullish(),
  status: status.optional()
});
const update = data.partial().extend({ version: z.number().int().positive() });

const handle = (code, action) => async (req, res, next) => {
  try { res.status(code).json(await action(req, req.user.organizationId)); } catch (error) { next(error); }
};

router.use(requireAdmin);
router.get('/', handle(200, (req, org) => service.list(org, { ...pagination.parse(req.query), ...filters.parse(req.query) })));
router.get('/linkable-users', handle(200, (req, org) => service.linkableUsers(org)));
router.post('/', handle(201, (req, org) => service.create(org, data.parse(req.body))));
router.get('/:id', handle(200, (req, org) => service.get(org, id.parse(req.params.id))));
router.patch('/:id', handle(200, (req, org) => service.update(org, id.parse(req.params.id), update.parse(req.body))));

module.exports = router;

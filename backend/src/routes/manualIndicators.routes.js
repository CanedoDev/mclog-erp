const { Router } = require('express');
const { z } = require('zod');
const { requireAdmin } = require('../middlewares/auth');
const service = require('../services/manualIndicatorService');
const pagination = require('../utils/pagination');
const { validDate } = require('../utils/reportMetrics');
const { PERIODICITIES } = require('../utils/manualIndicatorPeriod');

const router = Router();
const id = z.string().uuid();
const date = z.string().refine(validDate, 'Informe uma data no formato AAAA-MM-DD.').transform(value => new Date(value));
const amount = z.number().finite().min(-999999999999).max(999999999999);
const version = z.number().int().positive();
const indicator = z.strictObject({
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).nullish(),
  unit: z.string().trim().min(1).max(40),
  periodicity: z.enum(PERIODICITIES),
  direction: z.enum(['INCREASE', 'DECREASE']),
  target: amount.nullish()
});
const entry = z.strictObject({
  date,
  value: amount,
  notes: z.string().trim().max(2000).nullish()
});
const window = z.object({ from: date.optional(), to: date.optional() }).refine(
  ({ from, to }) => !from || !to || from <= to, 'O início deve anteceder o fim.'
);
const updateIndicator = indicator.partial().extend({ version });
const updateEntry = entry.partial().extend({ version });

// Express 4 precisa encaminhar erros de promessas explicitamente.
const handle = (status, action) => async (req, res, next) => {
  try { res.status(status).json(await action(req, req.user.organizationId)); } catch (error) { next(error); }
};

router.use(requireAdmin);
router.get('/', handle(200, (req, org) => service.list(org, pagination.parse(req.query))));
router.post('/', handle(201, (req, org) => service.create(org, indicator.parse(req.body))));
router.get('/:indicatorId', handle(200, (req, org) => service.get(org, id.parse(req.params.indicatorId))));
router.patch('/:indicatorId', handle(200, (req, org) => service.update(org, id.parse(req.params.indicatorId), updateIndicator.parse(req.body))));
router.delete('/:indicatorId', handle(204, (req, org) => service.remove(org, id.parse(req.params.indicatorId))));
router.get('/:indicatorId/entries', handle(200, (req, org) => service.listEntries(org, id.parse(req.params.indicatorId), {
  ...pagination.parse(req.query), ...window.parse(req.query)
})));
router.post('/:indicatorId/entries', handle(201, req => service.createEntry(req.user, id.parse(req.params.indicatorId), entry.parse(req.body))));
router.get('/:indicatorId/entries/:entryId', handle(200, (req, org) => service.getEntry(org, id.parse(req.params.indicatorId), id.parse(req.params.entryId))));
router.patch('/:indicatorId/entries/:entryId', handle(200, (req, org) => service.updateEntry(
  org, id.parse(req.params.indicatorId), id.parse(req.params.entryId), updateEntry.parse(req.body)
)));
router.delete('/:indicatorId/entries/:entryId', handle(204, (req, org) => service.removeEntry(org, id.parse(req.params.indicatorId), id.parse(req.params.entryId))));

module.exports = router;

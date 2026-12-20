const proposalService = require('../services/proposalService');
const { z } = require('zod');
const boundedArray = require('../utils/boundedArray');

const proposalItemsSchema = boundedArray(z.array(z.object({
  description: z.string().min(1, 'Descrição do item é obrigatória').max(500),
  quantity: z.number().positive('Quantidade deve ser positiva'),
  unitPrice: z.number().nonnegative('Preço unitário não pode ser negativo')
})).min(1, 'A proposta deve ter ao menos um item'), 500);

const createProposalSchema = z.object({
  customerId: z.string().uuid(),
  opportunityId: z.string().uuid().optional().or(z.literal('')).transform(v => v || undefined),
  validityDate: z.string().optional(),
  summary: z.string().max(4000).optional(),
  unitType: z.enum(['FIXED', 'TRIP', 'KM', 'KG', 'TON', 'M3', 'HOUR']).optional(),
  terms: z.string().max(8000).optional(),
  items: proposalItemsSchema
});

const reviseProposalSchema = z.object({
  validityDate: z.string().optional(),
  summary: z.string().max(4000).optional(),
  unitType: z.enum(['FIXED', 'TRIP', 'KM', 'KG', 'TON', 'M3', 'HOUR']).optional(),
  terms: z.string().max(8000).optional(),
  items: proposalItemsSchema
});

const convertSchema = z.object({
  serviceType: z.enum(require('../utils/serviceTypes').SERVICE_TYPES).optional(),
  title: z.string().max(200).optional()
});

class ProposalController {
  async list(req, res, next) {
    try {
      const { customerId, status } = req.query;
      const list = await proposalService.list(req.user.organizationId, { customerId, status });
      res.json(list);
    } catch (err) {
      next(err);
    }
  }

  async getById(req, res, next) {
    try {
      const proposal = await proposalService.getById(req.user.organizationId, req.params.id);
      res.json(proposal);
    } catch (err) {
      next(err);
    }
  }

  async create(req, res, next) {
    try {
      const data = createProposalSchema.parse(req.body);
      const created = await proposalService.create(req.user.organizationId, data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  async revise(req, res, next) {
    try {
      const data = reviseProposalSchema.parse(req.body);
      const updated = await proposalService.revise(req.user.organizationId, req.params.id, data);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }

  async acceptAndConvert(req, res, next) {
    try {
      const data = convertSchema.parse(req.body || {});
      const idempotencyKey = req.headers['idempotency-key'] || req.headers['x-idempotency-key'];

      const service = await proposalService.acceptAndConvert(req.user.organizationId, req.params.id, {
        ...data,
        idempotencyKey
      });
      res.json(service);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new ProposalController();

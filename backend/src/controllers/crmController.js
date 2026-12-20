const crmService = require('../services/crmService');
const { z } = require('zod');
const { SERVICE_TYPES } = require('../utils/serviceTypes');

const createOppSchema = z.object({
  customerId: z.string().uuid('ID do cliente inválido'),
  title: z.string().min(1, 'Título é obrigatório'),
  serviceType: z.enum(SERVICE_TYPES).optional(),
  estimatedValue: z.number().nonnegative().optional(),
  stage: z.string().optional(),
  nextAction: z.string().optional(),
  nextActionDate: z.string().optional()
});

const updateStageSchema = z.object({
  stage: z.enum(['NOVO_CONTATO', 'QUALIFICACAO', 'LEVANTAMENTO', 'PROPOSTA', 'NEGOCIACAO', 'GANHO', 'PERDIDO']),
  lostReason: z.string().optional()
});

const activitySchema = z.object({
  type: z.string().optional(),
  description: z.string().min(1, 'Descrição é obrigatória')
});

class CrmController {
  async listOpportunities(req, res, next) {
    try {
      const { stage, customerId } = req.query;
      const list = await crmService.listOpportunities(req.user.organizationId, { stage, customerId });
      res.json(list);
    } catch (err) {
      next(err);
    }
  }

  async createOpportunity(req, res, next) {
    try {
      const data = createOppSchema.parse(req.body);
      const opp = await crmService.createOpportunity(req.user.organizationId, data);
      res.status(201).json(opp);
    } catch (err) {
      next(err);
    }
  }

  async updateStage(req, res, next) {
    try {
      const data = updateStageSchema.parse(req.body);
      const updated = await crmService.updateOpportunityStage(req.user.organizationId, req.params.id, {
        ...data,
        userId: req.user.id
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }

  async addActivity(req, res, next) {
    try {
      const data = activitySchema.parse(req.body);
      const act = await crmService.addActivity(req.user.organizationId, req.params.id, {
        ...data,
        userId: req.user.id
      });
      res.status(201).json(act);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new CrmController();

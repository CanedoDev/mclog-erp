const consultingService = require('../services/consultingService');
const { z } = require('zod');

const findingSchema = z.object({
  title: z.string().min(1, 'Título é obrigatório'),
  evidence: z.string().optional(),
  problemDescription: z.string().optional(),
  rootCause: z.string().optional(),
  estimatedImpact: z.number().optional()
});

const actionSchema = z.object({
  title: z.string().min(1, 'Título da ação é obrigatório'),
  responsibleName: z.string().optional(),
  dueDate: z.string().optional()
});

const updateActionSchema = z.object({
  status: z.enum(['PENDENTE', 'EM_ANDAMENTO', 'CONCLUIDO', 'CANCELADO']),
  resolutionNotes: z.string().nullable().optional()
});

const updateProgressSchema = z.object({
  progress: z.number().int().min(0).max(100).optional(),
  status: z.enum(['DIAGNOSTICO', 'PLANO', 'IMPLANTACAO', 'VERIFICACAO', 'ENCERRAMENTO']).optional()
}).refine(data => data.progress !== undefined || data.status !== undefined, {
  message: 'Informe o progresso ou a etapa.'
});

const measurementSchema = z.object({
  metricName: z.string().min(1, 'Nome do indicador é obrigatório'),
  unit: z.string().min(1, 'Unidade é obrigatória'),
  periodLabel: z.string().optional(),
  beforeValue: z.number().optional(),
  afterValue: z.number().optional(),
  targetValue: z.number().optional(),
  estimatedSavings: z.number().optional(),
  measuredSavings: z.number().optional(),
  source: z.string().optional(),
  notes: z.string().optional()
});

class ConsultingController {
  async addFinding(req, res, next) {
    try {
      const data = findingSchema.parse(req.body);
      const finding = await consultingService.addFinding(req.user.organizationId, req.params.projectId, data);
      res.status(201).json(finding);
    } catch (err) {
      next(err);
    }
  }

  async addAction(req, res, next) {
    try {
      const data = actionSchema.parse(req.body);
      const action = await consultingService.addAction(req.user.organizationId, req.params.findingId, data);
      res.status(201).json(action);
    } catch (err) {
      next(err);
    }
  }

  async updateAction(req, res, next) {
    try {
      const data = updateActionSchema.parse(req.body);
      const updated = await consultingService.updateActionStatus(req.user.organizationId, req.params.actionId, data);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }

  async addMeasurement(req, res, next) {
    try {
      const data = measurementSchema.parse(req.body);
      const m = await consultingService.addMeasurement(req.user.organizationId, req.params.projectId, data);
      res.status(201).json(m);
    } catch (err) {
      next(err);
    }
  }

  async updateProgress(req, res, next) {
    try {
      const data = updateProgressSchema.parse(req.body);
      const updated = await consultingService.updateProgress(req.user.organizationId, req.params.projectId, data);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new ConsultingController();

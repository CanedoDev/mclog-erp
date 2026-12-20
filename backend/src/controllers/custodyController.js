const custodyService = require('../services/custodyService');
const { z } = require('zod');

const createLocationSchema = z.object({
  code: z.string().min(2, 'Código da posição/doca obrigatório'),
  zone: z.string().min(2, 'Zona ou setor obrigatório'),
  notes: z.string().optional()
});

const receiveCargoSchema = z.object({
  customerId: z.string().uuid(),
  transportOrderId: z.string().uuid().optional().or(z.literal('')).transform(v => v || undefined),
  description: z.string().min(1, 'Descrição da carga obrigatória'),
  packageCount: z.number().int().positive().optional(),
  weightKg: z.number().positive(),
  volumeM3: z.number().positive(),
  locationId: z.string().uuid().optional().or(z.literal('')).transform(v => v || undefined),
  discrepancyNotes: z.string().optional()
});

const transferSchema = z.object({
  toLocationId: z.string().uuid('ID do local de destino obrigatório'),
  reason: z.string().optional()
});

const dispatchSchema = z.object({
  tripId: z.string().uuid('ID da viagem obrigatório'),
  quantity: z.number().int().positive().optional()
});

const adjustSchema = z.object({
  movementType: z.enum(['SEPARACAO', 'RETORNO_DEVOLUCAO', 'ENTREGA_DIRETA', 'AJUSTE']),
  quantity: z.number().int().positive().optional(),
  toLocationId: z.string().uuid().optional().or(z.literal('')).transform(v => v || undefined),
  markDamaged: z.boolean().optional(),
  reason: z.string().optional(),
  discrepancyNotes: z.string().optional()
});

class CustodyController {
  async listLocations(req, res, next) {
    try {
      const locations = await custodyService.listLocations(req.user.organizationId);
      res.json(locations);
    } catch (err) {
      next(err);
    }
  }

  async createLocation(req, res, next) {
    try {
      const data = createLocationSchema.parse(req.body);
      const created = await custodyService.createLocation(req.user.organizationId, data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  async listInventory(req, res, next) {
    try {
      const { customerId, status } = req.query;
      const items = await custodyService.listInventory(req.user.organizationId, { customerId, status });
      res.json(items);
    } catch (err) {
      next(err);
    }
  }

  async listMovements(req, res, next) {
    try {
      const movements = await custodyService.listMovements(req.user.organizationId, {
        cargoItemId: req.query.cargoItemId
      });
      res.json(movements);
    } catch (err) {
      next(err);
    }
  }

  async receiveCargo(req, res, next) {
    try {
      const data = receiveCargoSchema.parse(req.body);
      const created = await custodyService.receiveCargo(req.user.organizationId, { ...data, responsibleName: req.user.name });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  async transfer(req, res, next) {
    try {
      const data = transferSchema.parse(req.body);
      const result = await custodyService.transferPosition(req.user.organizationId, req.params.itemId, { ...data, responsibleName: req.user.name });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async dispatch(req, res, next) {
    try {
      const data = dispatchSchema.parse(req.body);
      const result = await custodyService.dispatchCargo(req.user.organizationId, req.params.itemId, { ...data, responsibleName: req.user.name });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async adjust(req, res, next) {
    try {
      const data = adjustSchema.parse(req.body);
      const result = await custodyService.registerAdjustmentOrReturn(req.user.organizationId, req.params.itemId, { ...data, responsibleName: req.user.name });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new CustodyController();

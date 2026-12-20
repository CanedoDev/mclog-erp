const advanceService = require('../services/advanceService');
const { z } = require('zod');
const receiptUrlSchema = require('../utils/receiptUrl');

const grantAdvanceSchema = z.object({
  tripId: z.string().uuid(),
  driverId: z.string().uuid(),
  fromAccountId: z.string().uuid(),
  amount: z.number().positive(),
  notes: z.string().max(4000).optional()
});

const submitExpenseSchema = z.object({
  tripId: z.string().uuid(),
  driverId: z.string().uuid(),
  expenseType: z.enum(['COMBUSTIVEL', 'PEDAGIO', 'ALIMENTACAO', 'HOSPEDAGEM', 'MANUTENCAO_URGENTE', 'OUTRO']).optional(),
  amount: z.number().positive(),
  expenseDate: z.string().optional(),
  isDirectCompanyPaid: z.boolean().optional(),
  receiptUrl: receiptUrlSchema.optional(),
  notes: z.string().max(4000).optional()
});

const recordFuelingSchema = z.object({
  tripId: z.string().uuid(),
  vehicleId: z.string().uuid(),
  fuelStationId: z.string().uuid().optional(),
  fuelType: z.string().optional(),
  liters: z.number().positive(),
  pricePerLiter: z.number().positive(),
  isDirectCompanyPaid: z.boolean().optional(),
  odometer: z.number().positive().optional(),
  receiptUrl: receiptUrlSchema.optional()
});

const closeoutSchema = z.object({
  returnBankAccountId: z.string().uuid().optional()
});

class AdvancesController {
  async grantAdvance(req, res, next) {
    try {
      const data = grantAdvanceSchema.parse(req.body);
      const created = await advanceService.grantAdvance(req.user.organizationId, {
        ...data, idempotencyKey: req.headers['x-idempotency-key']
      });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  async submitExpense(req, res, next) {
    try {
      const data = submitExpenseSchema.parse(req.body);
      const created = await advanceService.submitExpenseClaim(req.user.organizationId, {
        ...data, idempotencyKey: req.headers['x-idempotency-key']
      });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  async recordFueling(req, res, next) {
    try {
      const data = recordFuelingSchema.parse(req.body);
      const created = await advanceService.recordFueling(req.user.organizationId, {
        ...data, idempotencyKey: req.headers['x-idempotency-key']
      });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  async closeoutSettlement(req, res, next) {
    try {
      const data = closeoutSchema.parse(req.body || {});
      const idempotencyKey = req.headers['idempotency-key'] || req.headers['x-idempotency-key'];
      const settlement = await advanceService.closeoutTripSettlement(req.user.organizationId, req.params.tripId, {
        ...data,
        idempotencyKey,
        closedBy: req.user.name
      });
      res.json(settlement);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new AdvancesController();

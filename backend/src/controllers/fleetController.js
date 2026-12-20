const fleetService = require('../services/fleetService');
const { z } = require('zod');

const createVehicleSchema = z.object({
  type: z.enum(['TRUCK', 'CAVALO', 'CARRETA_SEMIRREBOQUE']),
  plate: z.string().min(5, 'Placa inválida'),
  model: z.string().min(1, 'Modelo é obrigatório'),
  usefulLengthM: z.number().positive().optional(),
  usefulWidthM: z.number().positive().optional(),
  usefulHeightM: z.number().positive().optional(),
  maxWeightKg: z.number().positive('Capacidade de peso deve ser positiva'),
  maxVolumeM3: z.number().positive('Capacidade volumétrica deve ser positiva'),
  capacityValidated: z.boolean().optional(),
  averageConsumptionKmL: z.number().positive().optional(),
  notes: z.string().optional()
});

const createDriverSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório'),
  cpf: z.string().optional(),
  cnhNumber: z.string().optional(),
  cnhCategory: z.string().optional(),
  phone: z.string().optional(),
  notes: z.string().optional()
});

const conflictDateSchema = z.string().date().or(z.string().datetime({ offset: true, local: true }));
const conflictsQuerySchema = z.object({
  vehicleId: z.string().uuid(),
  driverId: z.string().uuid(),
  startAt: conflictDateSchema,
  endAt: conflictDateSchema,
  excludeTripId: z.string().uuid().optional()
}).refine(({ startAt, endAt }) => new Date(endAt) > new Date(startAt), {
  path: ['endAt'],
  message: 'O fim deve ser posterior ao início.'
});

class FleetController {
  async listVehicles(req, res, next) {
    try {
      const { status, type } = req.query;
      const list = await fleetService.listVehicles(req.user.organizationId, { status, type });
      res.json(list);
    } catch (err) {
      next(err);
    }
  }

  async createVehicle(req, res, next) {
    try {
      const data = createVehicleSchema.parse(req.body);
      const created = await fleetService.createVehicle(req.user.organizationId, data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  async listDrivers(req, res, next) {
    try {
      const { status } = req.query;
      const list = await fleetService.listDrivers(req.user.organizationId, { status });
      res.json(list);
    } catch (err) {
      next(err);
    }
  }

  async createDriver(req, res, next) {
    try {
      const data = createDriverSchema.parse(req.body);
      const created = await fleetService.createDriver(req.user.organizationId, data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  async checkConflicts(req, res, next) {
    try {
      const query = conflictsQuerySchema.parse(req.query);
      const conflicts = await fleetService.checkConflicts(req.user.organizationId, query);
      res.json(conflicts);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new FleetController();

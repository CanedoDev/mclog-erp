const tripService = require('../services/tripService');
const { z } = require('zod');
const paginationSchema = require('../utils/pagination');
const boundedArray = require('../utils/boundedArray');

const allocationSchema = z.object({
  transportOrderId: z.string().uuid('ID da ordem de transporte obrigatório'),
  allocatedWeightKg: z.number().nonnegative(),
  allocatedVolumeM3: z.number().nonnegative(),
  packageCount: z.number().int().positive().optional(),
  originStopId: z.string().optional(),
  originStopSequence: z.number().int().positive().optional(),
  destinationStopSequence: z.number().int().positive().optional(),
  destinationStopId: z.string().optional()
});

const createTripSchema = z.object({
  routeTemplateId: z.string().uuid().optional().or(z.literal('')).transform(v => v || undefined),
  vehicleId: z.string().uuid('ID do veículo obrigatório'),
  driverId: z.string().uuid('ID do motorista obrigatório'),
  plannedDepartureAt: z.string().optional(),
  plannedArrivalAt: z.string().optional(),
  totalKmEstimated: z.number().nonnegative().optional(),
  stops: boundedArray(z.array(z.object({
    sequenceOrder: z.number().int().positive(),
    stopType: z.enum(['COLETA', 'ENTREGA', 'BASE', 'PARADA_TECNICA']),
    locationName: z.string().min(1).max(200),
    addressText: z.string().min(1).max(500),
    plannedAt: z.string().optional(),
    notes: z.string().max(4000).optional()
  })).min(1, 'A viagem precisa ter ao menos uma parada'), 200),
  allocations: boundedArray(z.array(allocationSchema), 500).optional()
});

const updateTripStatusSchema = z.object({
  status: z.enum(['PLANEJADA', 'PREPARACAO', 'LIBERADA', 'EM_TRANSITO', 'ENTREGUE_RETORNADA', 'EM_ACERTO', 'ENCERRADA', 'CANCELADA']),
  initialOdometer: z.number().nonnegative().optional(),
  finalOdometer: z.number().nonnegative().optional(),
  cancelReason: z.string().optional()
});

class TripController {
  async list(req, res, next) {
    try {
      const { status, vehicleId, driverId } = req.query;
      const result = await tripService.list(req.user.organizationId, {
        status,
        vehicleId,
        driverId,
        ...paginationSchema.parse(req.query)
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async getById(req, res, next) {
    try {
      const trip = await tripService.getById(req.user.organizationId, req.params.id);
      res.json(trip);
    } catch (err) {
      next(err);
    }
  }

  async create(req, res, next) {
    try {
      const data = createTripSchema.parse(req.body);
      const trip = await tripService.create(req.user.organizationId, data);
      res.status(201).json(trip);
    } catch (err) {
      next(err);
    }
  }

  async allocateOrder(req, res, next) {
    try {
      const data = allocationSchema.parse(req.body);
      const allocation = await tripService.allocateOrder(req.user.organizationId, req.params.id, data);
      res.status(201).json(allocation);
    } catch (err) {
      next(err);
    }
  }

  async checkCapacity(req, res, next) {
    try {
      const result = await tripService.validateTripCapacity(req.user.organizationId, req.params.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async updateStatus(req, res, next) {
    try {
      const data = updateTripStatusSchema.parse(req.body);
      const updated = await tripService.updateStatus(req.user.organizationId, req.params.id, data);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }

  async downloadPdf(req, res, next) {
    try {
      const pdfBuffer = await tripService.generateTripPdf(req.user.organizationId, req.params.id);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="ficha_viagem_${req.params.id}.pdf"`);
      res.send(pdfBuffer);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new TripController();

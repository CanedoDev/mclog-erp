const routeService = require('../services/routeService');
const { z } = require('zod');
const boundedArray = require('../utils/boundedArray');

const createRouteSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  originCity: z.string().min(1),
  destinationCity: z.string().min(1),
  direction: z.enum(['IDA', 'VOLTA', 'CIRCULAR']).optional(),
  highways: z.string().optional(),
  validatedDistanceKm: z.number().positive(),
  estimatedDurationHours: z.number().positive().optional(),
  compatibleVehicleType: z.string().optional(),
  stops: boundedArray(z.array(z.object({
    sequenceOrder: z.number().int().positive().optional(),
    name: z.string().min(1).max(200),
    locationType: z.string().max(80).optional(),
    addressText: z.string().min(1).max(500),
    lat: z.number().nullable().optional(),
    lng: z.number().nullable().optional(),
    isMandatory: z.boolean().optional()
  })), 200).optional(),
  stationRelations: boundedArray(z.array(z.object({
    fuelStationId: z.string().uuid(),
    stopOrder: z.number().int().positive().optional(),
    deviationKm: z.number().nonnegative().optional(),
    deviationMinutes: z.number().nonnegative().optional(),
    isPreferred: z.boolean().optional()
  })), 200).optional()
});

const createStationSchema = z.object({
  name: z.string().min(1),
  category: z.enum(['POSTO', 'OFICINA', 'BORRACHARIA', 'AUTO_ELETRICA', 'PONTO_APOIO', 'RESTAURANTE']).optional(),
  brand: z.string().optional(),
  highway: z.string().optional(),
  kmPost: z.string().optional(),
  direction: z.string().optional(),
  accessInfo: z.string().optional(),
  isTruckFriendly: z.boolean().optional(),
  phone: z.string().optional(),
  notes: z.string().optional(),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  routeTemplateId: z.string().uuid().optional().or(z.literal('')).transform(v => v || undefined),
  deviationKm: z.number().nonnegative().optional(),
  isPreferred: z.boolean().optional(),
  initialDieselPrice: z.number().positive().optional(),
  paymentCondition: z.enum(['A_VISTA', 'FATURADO_15D', 'FATURADO_30D']).optional()
});

const linkStationRouteSchema = z.object({
  routeTemplateId: z.string().uuid(),
  deviationKm: z.number().nonnegative().optional(),
  isPreferred: z.boolean().optional()
});

const recordPriceSchema = z.object({
  fuelType: z.enum(['DIESEL_S10', 'DIESEL_S500', 'ARLA_32']).optional(),
  pricePerLiter: z.number().positive(),
  paymentCondition: z.enum(['A_VISTA', 'FATURADO_15D', 'FATURADO_30D']).optional(),
  source: z.string().optional(),
  reportedBy: z.string().optional()
});

const economyCompareSchema = z.object({
  liters: z.number().positive(),
  priceDiscount: z.number(),
  deviationKm: z.number().nonnegative(),
  consumptionKmL: z.number().positive().optional(),
  currentFuelPrice: z.number().positive().optional()
});

class RouteController {
  async listTemplates(req, res, next) {
    try {
      const routes = await routeService.listTemplates(req.user.organizationId);
      res.json(routes);
    } catch (err) {
      next(err);
    }
  }

  async createTemplate(req, res, next) {
    try {
      const data = createRouteSchema.parse(req.body);
      const created = await routeService.createTemplate(req.user.organizationId, data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  async listStations(req, res, next) {
    try {
      const stations = await routeService.listFuelStations(req.user.organizationId);
      res.json(stations);
    } catch (err) {
      next(err);
    }
  }

  async createStation(req, res, next) {
    try {
      const data = createStationSchema.parse(req.body);
      const created = await routeService.createFuelStation(req.user.organizationId, data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  async linkStationToRoute(req, res, next) {
    try {
      const data = linkStationRouteSchema.parse(req.body);
      const linked = await routeService.linkStationToRoute(req.user.organizationId, req.params.stationId, data);
      res.status(201).json(linked);
    } catch (err) {
      next(err);
    }
  }

  async deleteStation(req, res, next) {
    try {
      const result = await routeService.deleteStation(req.user.organizationId, req.params.stationId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async recordPrice(req, res, next) {
    try {
      const data = recordPriceSchema.parse(req.body);
      const created = await routeService.recordPrice(req.user.organizationId, req.params.stationId, data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  async compareEconomy(req, res, next) {
    try {
      const data = economyCompareSchema.parse(req.body);
      const comparison = routeService.calculateFuelEconomy(data);
      res.json(comparison);
    } catch (err) {
      next(err);
    }
  }

  async exportCsv(req, res, next) {
    try {
      const csv = await routeService.exportRouteCsv(req.user.organizationId, req.params.id);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="rota_${req.params.id}.csv"`);
      res.send('\uFEFF' + csv); // Include BOM for Excel pt-BR compatibility
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new RouteController();

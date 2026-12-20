const orderService = require('../services/orderService');
const { z } = require('zod');
const paginationSchema = require('../utils/pagination');
const orderTransitions = require('../utils/orderTransitions');
const boundedArray = require('../utils/boundedArray');

const createOrderSchema = z.object({
  customerId: z.string().uuid(),
  serviceId: z.string().uuid().optional(),
  payerCustomerId: z.string().uuid().optional(),
  senderAddressId: z.string().uuid().optional(),
  recipientAddressId: z.string().uuid().optional(),
  cargoDescription: z.string().min(1, 'Descrição da carga é obrigatória').max(4000),
  freightValue: z.number().nonnegative().optional(),
  pickupWindowStart: z.string().optional(),
  pickupWindowEnd: z.string().optional(),
  deliveryWindowStart: z.string().optional(),
  deliveryWindowEnd: z.string().optional(),
  notes: z.string().max(4000).optional(),
  lines: boundedArray(z.array(z.object({
    description: z.string().max(500).optional(),
    packageCount: z.number().int().positive().optional(),
    weightKg: z.number().positive(),
    volumeM3: z.number().positive(),
    isHazardous: z.boolean().optional(),
    temperatureControl: z.string().max(200).optional(),
    notes: z.string().max(4000).optional()
  })).min(1, 'Informe ao menos uma linha de carga'), 500)
});

const orderIdSchema = z.string().uuid();
const updateStatusSchema = z.object({
  status: z.enum(Object.keys(orderTransitions)),
  notes: z.string().max(4000).optional()
});

class OrderController {
  async list(req, res, next) {
    try {
      const { customerId, status } = req.query;
      const result = await orderService.list(req.user.organizationId, {
        customerId,
        status,
        ...paginationSchema.parse(req.query)
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async getById(req, res, next) {
    try {
      const order = await orderService.getById(req.user.organizationId, req.params.id);
      res.json(order);
    } catch (err) {
      next(err);
    }
  }

  async create(req, res, next) {
    try {
      const data = createOrderSchema.parse(req.body);
      const created = await orderService.create(req.user.organizationId, data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  async updateStatus(req, res, next) {
    try {
      const id = orderIdSchema.parse(req.params.id);
      const data = updateStatusSchema.parse(req.body);
      const updated = await orderService.updateStatus(req.user.organizationId, id, data);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new OrderController();

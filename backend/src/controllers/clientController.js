const clientService = require('../services/clientService');
const { z } = require('zod');
const paginationSchema = require('../utils/pagination');

const createClientSchema = z.object({
  name: z.string().min(1, 'Nome do cliente é obrigatório'),
  tradeName: z.string().optional(),
  legalName: z.string().optional(),
  taxId: z.string().optional(),
  email: z.string().email('E-mail inválido').optional().or(z.literal('')),
  phone: z.string().optional(),
  notes: z.string().optional(),
  contactName: z.string().optional(),
  contactEmail: z.string().optional(),
  contactPhone: z.string().optional(),
  street: z.string().optional(),
  number: z.string().optional(),
  neighborhood: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  postalCode: z.string().optional()
});

const updateClientSchema = z.object({
  name: z.string().min(1).optional(),
  tradeName: z.string().optional(),
  legalName: z.string().optional(),
  taxId: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  phone: z.string().optional(),
  status: z.enum(['ATIVO', 'INATIVO', 'PROSPECT']).optional(),
  notes: z.string().optional(),
  version: z.number().int().positive()
});

class ClientController {
  async list(req, res, next) {
    try {
      const { search, status } = req.query;
      const result = await clientService.list(req.user.organizationId, {
        search,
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
      const client = await clientService.getById(req.user.organizationId, req.params.id);
      res.json(client);
    } catch (err) {
      next(err);
    }
  }

  async create(req, res, next) {
    try {
      const data = createClientSchema.parse(req.body);
      const created = await clientService.create(req.user.organizationId, data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  async update(req, res, next) {
    try {
      const data = updateClientSchema.parse(req.body);
      const updated = await clientService.update(req.user.organizationId, req.params.id, data);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new ClientController();

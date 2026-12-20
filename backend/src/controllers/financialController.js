const financialService = require('../services/financialService');
const { z } = require('zod');
const paginationSchema = require('../utils/pagination');
const receiptUrlSchema = require('../utils/receiptUrl');

const createAccountSchema = z.object({
  name: z.string().trim().min(1, 'Nome da conta obrigatório').max(150),
  type: z.enum(['CORRENTE', 'CAIXA', 'MOTORISTA_CUSTODIA', 'RESERVA']).optional(),
  initialBalance: z.number().finite().nonnegative().max(999999999999).optional()
}).refine(account => account.type !== 'RESERVA' || !account.initialBalance, { message: 'Reserve valores por transferência a partir de uma conta existente.' });

const transferSchema = z.object({
  fromAccountId: z.string().uuid('Conta de origem inválida'),
  toAccountId: z.string().uuid('Conta de destino inválida'),
  amount: z.number().positive('Valor deve ser positivo'),
  description: z.string().optional()
});

const createTitleSchema = z.object({
  customerId: z.string().uuid().optional().or(z.literal('')).transform(v => v || undefined),
  serviceId: z.string().uuid().optional().or(z.literal('')).transform(v => v || undefined),
  tripId: z.string().uuid().optional().or(z.literal('')).transform(v => v || undefined),
  type: z.enum(['PAGAR', 'RECEBER']),
  description: z.string().min(1, 'Descrição obrigatória'),
  amount: z.number().positive('Valor deve ser positivo'),
  dueDate: z.string().min(1, 'Data de vencimento obrigatória')
});

const settleSchema = z.object({
  accountId: z.string().uuid('ID da conta bancária obrigatório'),
  settlementAmount: z.number().positive('Valor da baixa deve ser positivo'),
  paymentMethod: z.enum(['PIX', 'BOLETO', 'TRANSFERENCIA', 'DINHEIRO']).optional(),
  receiptUrl: receiptUrlSchema.optional(),
  notes: z.string().optional()
});

const economicEntrySchema = z.object({
  serviceId: z.string().uuid().optional().or(z.literal('')).transform(v => v || undefined),
  tripId: z.string().uuid().optional().or(z.literal('')).transform(v => v || undefined),
  vehicleId: z.string().uuid().optional().or(z.literal('')).transform(v => v || undefined),
  customerId: z.string().uuid().optional().or(z.literal('')).transform(v => v || undefined),
  type: z.enum(['RECEITA_RECONHECIDA', 'CUSTO_VARIAVEL', 'RATEIO_FIXO']),
  categoryCode: z.string().min(1, 'Categoria gerencial obrigatória'),
  amount: z.number().positive('Valor deve ser positivo'),
  competenceDate: z.string().optional(),
  description: z.string().min(1, 'Descrição obrigatória')
});

class FinancialController {
  async listAccounts(req, res, next) {
    try {
      const accounts = await financialService.listAccounts(req.user.organizationId);
      res.json(accounts);
    } catch (err) {
      next(err);
    }
  }

  async createAccount(req, res, next) {
    try {
      const data = createAccountSchema.parse(req.body);
      const created = await financialService.createAccount(req.user.organizationId, data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  async transfer(req, res, next) {
    try {
      const data = transferSchema.parse(req.body);
      const result = await financialService.transferBetweenAccounts(req.user.organizationId, { ...data, idempotencyKey: req.headers['x-idempotency-key'] });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async listTitles(req, res, next) {
    try {
      const { type, status, customerId, tripId } = req.query;
      const result = await financialService.listTitles(req.user.organizationId, {
        type,
        status,
        customerId,
        tripId,
        ...paginationSchema.parse(req.query)
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async createTitle(req, res, next) {
    try {
      const data = createTitleSchema.parse(req.body);
      const created = await financialService.createTitle(req.user.organizationId, data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  async settle(req, res, next) {
    try {
      const data = settleSchema.parse(req.body);
      const result = await financialService.settleTitle(req.user.organizationId, req.params.id, { ...data, idempotencyKey: req.headers['x-idempotency-key'] });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async createEconomicEntry(req, res, next) {
    try {
      const data = economicEntrySchema.parse(req.body);
      const created = await financialService.createEconomicEntry(req.user.organizationId, data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  async listEconomicEntries(req, res, next) {
    try {
      const entries = await financialService.listEconomicEntries(req.user.organizationId, req.query);
      res.json(entries);
    } catch (err) {
      next(err);
    }
  }

  async getEconomicResult(req, res, next) {
    try {
      const result = await financialService.getTripEconomicResult(req.user.organizationId, req.params.tripId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new FinancialController();

const { auditedTransaction, organizationTransaction, owned, failure, getReplay, saveReplay } = require('../utils/transaction');
const prisma = require('../config/prisma');
const { Prisma } = require('@prisma/client');

class FinancialService {
  async listAccounts(organizationId) {
    return prisma.financialAccount.findMany({
      where: { organizationId, active: true },
      orderBy: { name: 'asc' }
    });
  }

  async createAccount(organizationId, { name, type, initialBalance = 0 }) {
    return auditedTransaction(organizationId, tx => tx.financialAccount.create({
      data: {
        organizationId,
        name,
        type: type || 'CORRENTE',
        balance: new Prisma.Decimal(initialBalance)
      }
    }));
  }

  async transferBetweenAccounts(organizationId, { fromAccountId, toAccountId, amount, description, idempotencyKey }) {
    if (fromAccountId === toAccountId) throw Object.assign(new Error('Escolha duas contas diferentes.'), { statusCode: 400 });
    const val = new Prisma.Decimal(amount);
    if (val.lessThanOrEqualTo(0)) {
      throw new Error('Valor da transferência deve ser positivo.');
    }

    return organizationTransaction(organizationId, async (tx) => {
      const context = { organizationId, key: idempotencyKey, operation: 'ACCOUNT_TRANSFER', payload: { fromAccountId, toAccountId, amount: val.toString(), description } };
      const replay = await getReplay(tx, context);
      if (replay) return replay;
      const fromAcc = await owned(tx, 'financialAccount', fromAccountId, organizationId, { organizationId, active: true });
      const toAcc = await owned(tx, 'financialAccount', toAccountId, organizationId, { organizationId, active: true });

      await tx.financialAccount.update({
        where: { id: fromAccountId },
        data: { balance: { decrement: val } }
      });

      await tx.financialAccount.update({
        where: { id: toAccountId },
        data: { balance: { increment: val } }
      });

      await tx.moneyMovement.create({
        data: {
          organizationId,
          financialAccountId: fromAccountId,
          type: 'TRANSFERENCIA_SAIDA',
          amount: val,
          description: description || `Transferência para ${toAcc.name}`,
          destinationAccountId: toAccountId
        }
      });

      await tx.moneyMovement.create({
        data: {
          organizationId,
          financialAccountId: toAccountId,
          type: 'TRANSFERENCIA_ENTRADA',
          amount: val,
          description: description || `Transferência recebida de ${fromAcc.name}`
        }
      });

      return saveReplay(tx, context, { message: 'Transferência entre contas realizada com sucesso.' });
    });
  }

  async listTitles(organizationId, { type, status, customerId, tripId, page = 1, limit = 20 }) {
    const skip = (page - 1) * limit;
    const where = {
      organizationId,
      ...(type ? { type } : {}),
      ...(status ? { status } : {}),
      ...(customerId ? { customerId } : {}),
      ...(tripId ? { tripId } : {})
    };

    const [total, items] = await Promise.all([
      prisma.financialTitle.count({ where }),
      prisma.financialTitle.findMany({
        where,
        skip,
        take: limit,
        orderBy: { dueDate: 'asc' },
        include: {
          customer: { select: { id: true, name: true, taxId: true } },
          service: { select: { id: true, code: true, title: true } },
          settlements: {
            include: { financialAccount: { select: { name: true } } }
          }
        }
      })
    ]);

    return {
      items,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) }
    };
  }

  async createTitle(organizationId, data) {
    const {
      customerId,
      serviceId,
      tripId,
      type,
      description,
      amount,
      dueDate
    } = data;

    if (customerId) await owned(prisma, 'customer', customerId, organizationId);
    if (serviceId) await owned(prisma, 'service', serviceId, organizationId);
    if (tripId) await owned(prisma, 'trip', tripId, organizationId);
    const prefix = type === 'PAGAR' ? 'PAG' : 'REC';
    const code = require('../utils/reference')(prefix);
    const decimalAmount = new Prisma.Decimal(amount);

    return auditedTransaction(organizationId, tx => tx.financialTitle.create({
      data: {
        organizationId,
        customerId: customerId || null,
        serviceId: serviceId || null,
        tripId: tripId || null,
        type: type || 'RECEBER',
        code,
        description,
        originalAmount: decimalAmount,
        balanceAmount: decimalAmount,
        paidAmount: new Prisma.Decimal(0),
        dueDate: new Date(dueDate),
        status: 'PENDENTE'
      }
    }));
  }

  async settleTitle(organizationId, titleId, { accountId, settlementAmount, paymentMethod, receiptUrl, notes, idempotencyKey }) {
    const amount = new Prisma.Decimal(settlementAmount);
    if (amount.lessThanOrEqualTo(0)) {
      throw new Error('Valor da liquidação deve ser positivo.');
    }

    return organizationTransaction(organizationId, async (tx) => {
      const context = { organizationId, key: idempotencyKey, operation: 'TITLE_SETTLEMENT', payload: { titleId, accountId, settlementAmount: amount.toString(), paymentMethod, receiptUrl, notes } };
      const replay = await getReplay(tx, context);
      if (replay) return replay;
      const title = await tx.financialTitle.findFirst({
        where: { id: titleId, organizationId }
      });

      if (!title) throw failure('Título não encontrado.', 404);
      if (!['PENDENTE', 'PARCIAL'].includes(title.status)) {
        throw failure('Este título não está aberto para baixa.', 409);
      }

      if (amount.greaterThan(title.balanceAmount)) {
        const err = new Error(`Valor de baixa (R$ ${amount.toFixed(2)}) excede o saldo remanescente do título (R$ ${title.balanceAmount.toFixed(2)}).`);
        err.statusCode = 400;
        err.code = 'OVER_SETTLEMENT_REJECTED';
        throw err;
      }

      const account = await owned(tx, 'financialAccount', accountId, organizationId, { organizationId, active: true });

      const settlement = await tx.financialSettlement.create({
        data: {
          financialTitleId: title.id,
          financialAccountId: account.id,
          settlementAmount: amount,
          paymentMethod: paymentMethod || 'PIX',
          receiptDocumentUrl: receiptUrl || null,
          notes
        }
      });

      const isReceivable = title.type === 'RECEBER';
      await tx.moneyMovement.create({
        data: {
          organizationId,
          financialAccountId: account.id,
          financialSettlementId: settlement.id,
          type: isReceivable ? 'ENTRADA' : 'SAIDA',
          amount,
          description: `Liquidação ${title.code} - ${title.description}`
        }
      });

      if (isReceivable) {
        await tx.financialAccount.update({
          where: { id: account.id },
          data: { balance: { increment: amount } }
        });
      } else {
        await tx.financialAccount.update({
          where: { id: account.id },
          data: { balance: { decrement: amount } }
        });
      }

      const change = await tx.financialTitle.updateMany({
        where: { id: title.id, organizationId, balanceAmount: { gte: amount }, status: { in: ['PENDENTE', 'PARCIAL'] } },
        data: {
          paidAmount: { increment: amount },
          balanceAmount: { decrement: amount },
          version: { increment: 1 }
        }
      });
      if (change.count !== 1) throw Object.assign(new Error('Saldo alterado ou insuficiente para esta baixa.'), { statusCode: 409 });
      const current = await tx.financialTitle.findFirst({ where: { id: title.id, organizationId } });
      const updatedTitle = await tx.financialTitle.update({ where: { id: title.id }, data: { status: current.balanceAmount.isZero() ? 'LIQUIDADO' : 'PARCIAL' } });

      return saveReplay(tx, context, {
        settlement,
        title: updatedTitle
      });
    });
  }

  async createEconomicEntry(organizationId, data) {
    const {
      serviceId,
      tripId,
      vehicleId,
      customerId,
      type,
      categoryCode,
      amount,
      competenceDate,
      description
    } = data;

    if (serviceId) await owned(prisma, 'service', serviceId, organizationId);
    if (tripId) await owned(prisma, 'trip', tripId, organizationId);
    if (vehicleId) await owned(prisma, 'vehicle', vehicleId, organizationId);
    if (customerId) await owned(prisma, 'customer', customerId, organizationId);

    return auditedTransaction(organizationId, tx => tx.economicEntry.create({
      data: {
        organizationId,
        serviceId: serviceId || null,
        tripId: tripId || null,
        vehicleId: vehicleId || null,
        customerId: customerId || null,
        type: type || 'RATEIO_FIXO',
        categoryCode: categoryCode || 'FIXO_OPERACIONAL',
        amount: new Prisma.Decimal(amount),
        competenceDate: competenceDate ? new Date(competenceDate) : new Date(),
        description
      }
    }));
  }

  async listEconomicEntries(organizationId, { type, tripId, serviceId } = {}) {
    return prisma.economicEntry.findMany({
      where: {
        organizationId,
        ...(type ? { type } : {}),
        ...(tripId ? { tripId } : {}),
        ...(serviceId ? { serviceId } : {})
      },
      orderBy: { competenceDate: 'desc' },
      take: 50
    });
  }

  async getTripEconomicResult(organizationId, tripId) {
    const [trip, entries] = await Promise.all([
      prisma.trip.findFirst({
        where: { id: tripId, organizationId },
        include: {
          allocations: {
            include: {
              transportOrder: { select: { id: true, code: true, freightValue: true } }
            }
          }
        }
      }),
      prisma.economicEntry.findMany({
        where: { organizationId, tripId },
        orderBy: { competenceDate: 'desc' }
      })
    ]);

    if (!trip) throw failure('Viagem não encontrada.', 404);

    let revenue = new Prisma.Decimal(0);
    let variableCosts = new Prisma.Decimal(0);
    let fixedAllocations = new Prisma.Decimal(0);

    entries.forEach(e => {
      if (e.type === 'RECEITA_RECONHECIDA') revenue = revenue.add(e.amount);
      if (e.type === 'CUSTO_VARIAVEL') variableCosts = variableCosts.add(e.amount);
      if (e.type === 'RATEIO_FIXO') fixedAllocations = fixedAllocations.add(e.amount);
    });

    // If no manual RECEITA_RECONHECIDA was logged on the trip, use allocated orders freightValue
    if (revenue.isZero() && trip.allocations?.length > 0) {
      trip.allocations.forEach(alloc => {
        if (alloc.transportOrder?.freightValue) {
          revenue = revenue.add(alloc.transportOrder.freightValue);
        }
      });
    }

    const contribution = revenue.sub(variableCosts);
    const contributionPct = revenue.greaterThan(0) ? contribution.div(revenue).mul(100) : new Prisma.Decimal(0);

    const managerialResult = contribution.sub(fixedAllocations);
    const managerialResultPct = revenue.greaterThan(0) ? managerialResult.div(revenue).mul(100) : new Prisma.Decimal(0);

    return {
      revenue: Number(revenue.toFixed(2)),
      variableCosts: Number(variableCosts.toFixed(2)),
      contribution: Number(contribution.toFixed(2)),
      contributionPct: Number(contributionPct.toFixed(2)),
      fixedAllocations: Number(fixedAllocations.toFixed(2)),
      managerialResult: Number(managerialResult.toFixed(2)),
      managerialResultPct: Number(managerialResultPct.toFixed(2)),
      entries
    };
  }
}

module.exports = new FinancialService();

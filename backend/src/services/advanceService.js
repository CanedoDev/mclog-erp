const { organizationTransaction, owned, failure, getReplay, saveReplay } = require('../utils/transaction');
const { Prisma } = require('@prisma/client');

class AdvanceService {
  /**
   * Grant cash advance to driver for trip expenses
   */
  async grantAdvance(organizationId, { tripId, driverId, fromAccountId, amount, notes, idempotencyKey }) {
    const advanceAmount = new Prisma.Decimal(amount);
    if (advanceAmount.lessThanOrEqualTo(0)) throw failure('Valor do adiantamento deve ser positivo');

    return organizationTransaction(organizationId, async (tx) => {
      const context = {
        organizationId, key: idempotencyKey, operation: 'ADVANCE_GRANT',
        payload: { tripId, driverId, fromAccountId, amount: advanceAmount.toString(), notes }
      };
      const replay = await getReplay(tx, context);
      if (replay) return replay;
      await owned(tx, 'financialAccount', fromAccountId, organizationId, { organizationId, active: true });

      const trip = await owned(tx, 'trip', tripId, organizationId);
      if (trip.driverId !== driverId) throw failure('Motorista não corresponde à viagem.');
      if (trip.status === 'ENCERRADA') throw failure('Viagem já encerrada.');

      // 1. Create TripAdvance record
      const advance = await tx.tripAdvance.create({
        data: {
          tripId,
          driverId,
          financialAccountId: fromAccountId,
          amount: advanceAmount,
          status: 'CONCEDIDO',
          notes
        }
      });

      // 2. Decrement company bank account and record money movement
      await tx.financialAccount.update({
        where: { id: fromAccountId },
        data: { balance: { decrement: advanceAmount } }
      });

      // 3. Mirror custody balance in MOTORISTA_CUSTODIA account if available
      const custodyAcc = await tx.financialAccount.findFirst({
        where: { organizationId, type: 'MOTORISTA_CUSTODIA', active: true, id: { not: fromAccountId } }
      });

      if (custodyAcc) {
        await tx.financialAccount.update({
          where: { id: custodyAcc.id },
          data: { balance: { increment: advanceAmount } }
        });
      }

      await tx.moneyMovement.create({
        data: {
          organizationId,
          financialAccountId: fromAccountId,
          destinationAccountId: custodyAcc ? custodyAcc.id : null,
          type: 'SAIDA',
          amount: advanceAmount,
          description: `Adiantamento concedido ao motorista para viagem ${trip.code}`
        }
      });

      return saveReplay(tx, context, advance);
    });
  }

  /**
   * Submit expense claim from driver during trip
   */
  async submitExpenseClaim(organizationId, data) {
    const { idempotencyKey, ...payload } = data;
    const { tripId, driverId, expenseType, amount, expenseDate, isDirectCompanyPaid, receiptUrl, notes } = payload;
    const decimalAmount = new Prisma.Decimal(amount);

    return organizationTransaction(organizationId, async tx => {
      const context = { organizationId, key: idempotencyKey, operation: 'EXPENSE_CLAIM', payload };
      const replay = await getReplay(tx, context);
      if (replay) return replay;
      const trip = await owned(tx, 'trip', tripId, organizationId);
      if (trip.driverId !== driverId || trip.status === 'ENCERRADA') {
        throw failure('Motorista incompatível ou viagem encerrada.');
      }
      const claim = await tx.expenseClaim.create({
        data: {
          tripId,
          driverId,
          expenseType: expenseType || 'COMBUSTIVEL',
          amount: decimalAmount,
          expenseDate: expenseDate ? new Date(expenseDate) : new Date(),
          isDirectCompanyPaid: Boolean(isDirectCompanyPaid),
          status: 'APROVADO',
          receiptUrl,
          notes
        }
      });
      return saveReplay(tx, context, claim);
    });
  }

  /**
   * Record fueling
   */
  async recordFueling(organizationId, data) {
    const { idempotencyKey, ...payload } = data;
    const { tripId, vehicleId, fuelStationId, fuelType, liters, pricePerLiter, isDirectCompanyPaid, odometer, receiptUrl } = payload;
    const l = new Prisma.Decimal(liters);
    const p = new Prisma.Decimal(pricePerLiter);
    const total = l.mul(p);

    return organizationTransaction(organizationId, async (tx) => {
      const context = { organizationId, key: idempotencyKey, operation: 'FUELING_RECORD', payload };
      const replay = await getReplay(tx, context);
      if (replay) return replay;
      const trip = await owned(tx, 'trip', tripId, organizationId);
      if (trip.vehicleId !== vehicleId || trip.status === 'ENCERRADA') {
        throw failure('Veículo incompatível ou viagem encerrada.');
      }
      if (fuelStationId) await owned(tx, 'fuelStation', fuelStationId, organizationId);
      const fueling = await tx.fueling.create({
        data: {
          tripId,
          vehicleId,
          fuelStationId: fuelStationId || null,
          fuelType: fuelType || 'DIESEL_S10',
          liters: l,
          pricePerLiter: p,
          totalAmount: total,
          isDirectCompanyPaid: Boolean(isDirectCompanyPaid),
          odometer: odometer ? new Prisma.Decimal(odometer) : null,
          receiptUrl
        }
      });

      // Record as variable cost in economic result with originReferenceId = fueling.id
      await tx.economicEntry.create({
        data: {
          organizationId,
          tripId,
          vehicleId,
          type: 'CUSTO_VARIAVEL',
          categoryCode: 'COMBUSTIVEL',
          amount: total,
          originReferenceId: fueling.id,
          description: `Abastecimento de ${l.toFixed(2)}L ${fuelType || 'DIESEL_S10'} no posto`
        }
      });

      return saveReplay(tx, context, fueling);
    });
  }

  /**
   * Close Trip Settlement (Acerto de Contas do Motorista)
   */
  async closeoutTripSettlement(organizationId, tripId, { returnBankAccountId, idempotencyKey, closedBy }) {
    return organizationTransaction(organizationId, async (tx) => {
      await owned(tx, 'trip', tripId, organizationId);

      // 1. Idempotency verification
      const existingSettlement = await tx.tripSettlement.findUnique({
        where: { tripId }
      });
      if (existingSettlement && existingSettlement.status === 'FECHADO') {
        return existingSettlement;
      }

      const trip = await tx.trip.findFirst({
        where: { id: tripId, organizationId },
        include: {
          advances: true,
          expenseClaims: {
            where: { status: 'APROVADO', isDirectCompanyPaid: false },
            orderBy: [{ expenseDate: 'asc' }, { id: 'asc' }]
          },
          driver: true
        }
      });

      if (!trip) throw failure('Viagem não encontrada', 404);
      if (!['ENTREGUE_RETORNADA', 'EM_ACERTO'].includes(trip.status)) {
        throw failure('Conclua a entrega/retorno antes de fechar o acerto.');
      }

      let totalAdvance = new Prisma.Decimal(0);
      trip.advances.forEach(a => {
        totalAdvance = totalAdvance.add(a.amount);
      });

      let totalApprovedExpenses = new Prisma.Decimal(0);
      trip.expenseClaims.forEach(e => {
        totalApprovedExpenses = totalApprovedExpenses.add(e.amount);
      });

      let refundToCompany = new Prisma.Decimal(0);
      let reimbursementToDriver = new Prisma.Decimal(0);

      if (totalAdvance.greaterThan(totalApprovedExpenses)) {
        refundToCompany = totalAdvance.sub(totalApprovedExpenses);
      } else if (totalApprovedExpenses.greaterThan(totalAdvance)) {
        reimbursementToDriver = totalApprovedExpenses.sub(totalAdvance);
      }

      if ((refundToCompany.gt(0) || reimbursementToDriver.gt(0)) && !returnBankAccountId) {
        throw failure('Informe uma conta para liquidar a diferença do acerto.');
      }
      if (returnBankAccountId) {
        const account = await owned(tx, 'financialAccount', returnBankAccountId, organizationId, { organizationId, active: true });
        if (account.type === 'MOTORISTA_CUSTODIA') {
          throw failure('Use uma conta fora da custódia do motorista para liquidar a diferença do acerto.');
        }
      }

      if (reimbursementToDriver.gt(0)) {
        await tx.financialAccount.update({
          where: { id: returnBankAccountId },
          data: { balance: { decrement: reimbursementToDriver } }
        });
        await tx.moneyMovement.create({
          data: {
            organizationId,
            financialAccountId: returnBankAccountId,
            type: 'SAIDA',
            amount: reimbursementToDriver,
            description: `Reembolso do acerto da viagem ${trip.code}`
          }
        });
      }

      // If driver refunds company, credit company bank account
      if (refundToCompany.greaterThan(0) && returnBankAccountId) {
        await tx.financialAccount.update({
          where: { id: returnBankAccountId },
          data: { balance: { increment: refundToCompany } }
        });

        await tx.moneyMovement.create({
          data: {
            organizationId,
            financialAccountId: returnBankAccountId,
            type: 'ENTRADA',
            amount: refundToCompany,
            description: `Devolução de sobra de adiantamento da viagem ${trip.code} pelo motorista ${trip.driver.name}`
          }
        });
      }

      // Settle MOTORISTA_CUSTODIA balance if used
      if (totalAdvance.greaterThan(0)) {
        await tx.tripAdvance.updateMany({
          where: { tripId: trip.id },
          data: { status: 'PRESTADO_CONTAS' }
        });

        const custodyAcc = await tx.financialAccount.findFirst({
          where: {
            organizationId,
            type: 'MOTORISTA_CUSTODIA',
            active: true
          }
        });
        if (custodyAcc && new Prisma.Decimal(custodyAcc.balance).gt(0)) {
          const debit = Prisma.Decimal.min(totalAdvance, custodyAcc.balance);
          const debited = await tx.financialAccount.updateMany({
            where: { id: custodyAcc.id, organizationId, active: true, balance: { gte: debit } },
            data: { balance: { decrement: debit } }
          });
          if (debited.count !== 1) throw failure('O saldo de custódia mudou. Refaça o acerto.', 409);
        }
      }

      // Existing fuel economic entries to prevent double-counting when driver also logged a COMBUSTIVEL claim
      const existingFuelEntries = await tx.economicEntry.findMany({
        where: {
          organizationId,
          tripId: trip.id,
          type: 'CUSTO_VARIAVEL',
          categoryCode: 'COMBUSTIVEL'
        }
      });
      const coveredFuel = existingFuelEntries.reduce(
        (acc, e) => acc.add(e.amount),
        new Prisma.Decimal(0)
      );
      let remainingCoveredFuel = Prisma.Decimal.max(0, coveredFuel);

      for (const claim of trip.expenseClaims) {
        let amount = new Prisma.Decimal(claim.amount);
        if (claim.expenseType === 'COMBUSTIVEL') {
          const covered = Prisma.Decimal.min(amount, remainingCoveredFuel);
          remainingCoveredFuel = remainingCoveredFuel.sub(covered);
          amount = amount.sub(covered);
        }
        if (amount.lte(0)) continue;
        await tx.economicEntry.create({
          data: {
            organizationId,
            tripId: trip.id,
            vehicleId: trip.vehicleId,
            type: 'CUSTO_VARIAVEL',
            categoryCode: claim.expenseType,
            amount,
            originReferenceId: claim.id,
            description: `Despesa de viagem comprovada pelo motorista (${claim.expenseType})`
          }
        });
      }

      const settlement = await tx.tripSettlement.upsert({
        where: { tripId: trip.id },
        update: {
          totalAdvance,
          totalApprovedExpenses,
          refundToCompany,
          reimbursementToDriver,
          netCompanyCost: totalApprovedExpenses,
          status: 'FECHADO',
          closedAt: new Date(),
          closedBy: closedBy || null,
          idempotencyKey
        },
        create: {
          tripId: trip.id,
          driverId: trip.driverId,
          totalAdvance,
          totalApprovedExpenses,
          refundToCompany,
          reimbursementToDriver,
          netCompanyCost: totalApprovedExpenses,
          status: 'FECHADO',
          closedAt: new Date(),
          closedBy: closedBy || null,
          idempotencyKey
        }
      });

      await tx.trip.update({
        where: { id: trip.id },
        data: { status: 'ENCERRADA' }
      });

      return settlement;
    });
  }
}

module.exports = new AdvanceService();

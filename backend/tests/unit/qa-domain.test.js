process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://fixture@127.0.0.1:5432/mclog_erp_test?schema=mclog';
process.env.SESSION_SECRET = require('node:crypto').randomBytes(32).toString('hex');

const test = require('node:test');
const assert = require('node:assert/strict');
const prisma = require('./fixtures/prisma');
const advanceService = require('../../src/services/advanceService');
const financialService = require('../../src/services/financialService');
const custodyService = require('../../src/services/custodyService');
const tripService = require('../../src/services/tripService');
const proposalService = require('../../src/services/proposalService');

const organizationId = 'org-fixture';

function transaction(t, tx) {
  t.mock.method(prisma, '$transaction', async run => run({
    $queryRaw: async (query, id) => {
      assert.equal(id, organizationId);
      return [{ id }];
    },
    ...tx
  }));
}

test('Transferência sem descrição identifica as contas nos dois lançamentos', async t => {
  const fromAccount = { id: 'current', name: 'Conta Corrente' };
  const toAccount = { id: 'reserve', name: 'Reserva' };
  const movements = [];
  transaction(t, {
    financialAccount: {
      findFirst: async ({ where }) => {
        assert.equal(where.organizationId, organizationId);
        assert.equal(where.active, true);
        return [fromAccount, toAccount].find(account => account.id === where.id);
      },
      update: async () => {}
    },
    moneyMovement: { create: async ({ data }) => movements.push(data) }
  });

  const transfer = { fromAccountId: fromAccount.id, toAccountId: toAccount.id, amount: 100 };
  for (const input of [transfer, { ...transfer, description: '' }]) {
    await financialService.transferBetweenAccounts(organizationId, input);
    assert.deepEqual(
      movements.map(({ financialAccountId, type, description }) => [financialAccountId, type, description]),
      [
        [fromAccount.id, 'TRANSFERENCIA_SAIDA', 'Transferência para Reserva'],
        [toAccount.id, 'TRANSFERENCIA_ENTRADA', 'Transferência recebida de Conta Corrente']
      ]
    );
    movements.length = 0;
  }
});

test('Acerto lança só a parcela extra de combustível e limita o débito de custódia', async t => {
  const trip = {
    id: 'trip', code: 'TRIP', status: 'EM_ACERTO', driverId: 'driver', vehicleId: 'vehicle',
    driver: { name: 'Motorista' }, advances: [{ amount: 120 }],
    expenseClaims: [
      { id: 'already-covered', expenseType: 'COMBUSTIVEL', amount: 30 },
      { id: 'partial', expenseType: 'COMBUSTIVEL', amount: 90 },
      { id: 'toll', expenseType: 'PEDAGIO', amount: 10 }
    ]
  };
  const entries = [];
  const custody = { id: 'custody', type: 'MOTORISTA_CUSTODIA', balance: 40 };
  let createdSettlement;
  let bookedRefund = 0;
  let debit = 0;
  transaction(t, {
    trip: {
      findFirst: async () => trip,
      update: async ({ data }) => assert.equal(data.status, 'ENCERRADA')
    },
    tripSettlement: {
      findUnique: async () => createdSettlement,
      upsert: async ({ create }) => (createdSettlement = create)
    },
    tripAdvance: { updateMany: async () => ({ count: 1 }) },
    financialAccount: {
      findFirst: async ({ where }) => {
        assert.equal(where.organizationId, organizationId);
        assert.equal(where.active, true);
        return where.id === 'current' ? { id: 'current', type: 'CORRENTE' } : custody;
      },
      update: async ({ data }) => { bookedRefund += Number(data.balance.decrement); },
      updateMany: async ({ where, data }) => {
        assert.equal(where.id, custody.id);
        assert.equal(where.active, true);
        debit += Number(data.balance.decrement);
        assert.equal(Number(where.balance.gte), 40);
        return { count: 1 };
      }
    },
    moneyMovement: { create: async () => {} },
    economicEntry: {
      findMany: async () => [{ amount: 70 }],
      create: async ({ data }) => entries.push([data.originReferenceId, Number(data.amount)])
    }
  });

  await assert.rejects(advanceService.closeoutTripSettlement(organizationId, trip.id, { returnBankAccountId: 'custody' }), {
    statusCode: 400
  });
  assert.equal(debit, 0);
  assert.equal(bookedRefund, 0);

  const result = await advanceService.closeoutTripSettlement(organizationId, trip.id, {
    returnBankAccountId: 'current', closedBy: 'Admin de teste'
  });
  assert.deepEqual(entries, [['partial', 50], ['toll', 10]]);
  assert.equal(debit, 40);
  assert.equal(bookedRefund, 10);
  assert.equal(Number(result.reimbursementToDriver), 10);
  assert.equal(result.closedBy, 'Admin de teste');
  await advanceService.closeoutTripSettlement(organizationId, trip.id, { returnBankAccountId: 'current' });
  assert.equal(debit, 40);
  assert.equal(bookedRefund, 10);
});

test('Viagem calcula km com os dois hodômetros e cancela a reserva na mesma transação', async t => {
  let trip = { id: 'trip', organizationId, status: 'EM_TRANSITO', initialOdometer: null };
  let reservations;
  transaction(t, {
    trip: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: trip.id, organizationId });
        return trip;
      },
      update: async ({ data }) => (trip = { ...trip, ...data })
    },
    resourceReservation: { updateMany: async args => (reservations = args) }
  });

  const returned = await tripService.updateStatus(organizationId, trip.id, {
    status: 'ENTREGUE_RETORNADA', initialOdometer: 400, finalOdometer: 475
  });
  assert.equal(Number(returned.totalKmReal), 75);
  trip = { ...trip, status: 'PLANEJADA' };
  const canceled = await tripService.updateStatus(organizationId, trip.id, { status: 'CANCELADA' });
  assert.equal(canceled.status, 'CANCELADA');
  assert.deepEqual(reservations, {
    where: { tripId: trip.id, organizationId, status: { in: ['RESERVADO', 'CONFIRMADO'] } },
    data: { status: 'CANCELADO' }
  });
});

test('Custódia preserva medidas zero no embarque parcial e libera doca após retirada do último item', async t => {
  let item = {
    id: 'cargo', organizationId, customerId: 'customer', status: 'ARMAZENADO', currentLocationId: 'dock',
    packageCount: 3, weightKg: 0, volumeM3: 0, description: 'Lote'
  };
  const calls = [];
  transaction(t, {
    trip: { findFirst: async () => ({ id: 'trip' }) },
    cargoItem: {
      findFirst: async () => item,
      update: async ({ data }) => (item = { ...item, ...data }),
      create: async ({ data }) => data
    },
    cargoLocation: { updateMany: async args => calls.push(args) },
    cargoMovement: { create: async () => {} }
  });
  const dispatch = await custodyService.dispatchCargo(organizationId, item.id, { tripId: 'trip', quantity: 1 });
  assert.equal(Number(dispatch.dispatchedItem.weightKg), 0);
  assert.equal(Number(dispatch.dispatchedItem.volumeM3), 0);
  assert.equal(Number(dispatch.remainingItem.weightKg), 0);
  assert.equal(Number(dispatch.remainingItem.volumeM3), 0);
  assert.equal(calls.length, 0);

  const delivery = await custodyService.registerAdjustmentOrReturn(organizationId, item.id, { movementType: 'ENTREGA_DIRETA' });
  assert.equal(delivery.currentLocationId, null);
  assert.deepEqual(calls, [{
    where: { id: 'dock', organizationId, status: { not: 'BLOQUEADO' }, items: { none: {} } },
    data: { status: 'LIVRE' }
  }]);
  await assert.rejects(custodyService.registerAdjustmentOrReturn(organizationId, item.id, { movementType: 'AJUSTE' }), {
    statusCode: 409
  });
});

test('Conversão de proposta legada classifica HANDLING como transporte e respeita escolha explícita', async t => {
  const proposal = {
    id: 'proposal', customerId: 'customer', organizationId,
    customer: { name: 'Cliente' }, totalValue: 250,
    opportunity: { organizationId, serviceType: 'HANDLING' }, versions: []
  };
  transaction(t, {
    proposal: {
      findFirst: async ({ where, include }) => {
        assert.deepEqual(where, { id: proposal.id, organizationId });
        assert.equal(include.opportunity.select.serviceType, true);
        return proposal;
      },
      update: async () => {}
    },
    service: { findFirst: async () => null, create: async ({ data }) => ({ id: 'converted', ...data }) },
    financialTitle: { create: async () => {} },
    consultingProject: { create: async () => {} }
  });
  assert.equal((await proposalService.acceptAndConvert(organizationId, proposal.id, {})).type, 'TRANSPORT');
  assert.equal((await proposalService.acceptAndConvert(organizationId, proposal.id, { serviceType: 'CONSULTING' })).type, 'CONSULTING');
});

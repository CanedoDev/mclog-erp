process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://fixture@127.0.0.1:5432/mclog_erp_test?schema=mclog';
process.env.SESSION_SECRET = require('node:crypto').randomBytes(32).toString('hex');

const test = require('node:test');
const assert = require('node:assert/strict');
const prisma = require('./fixtures/prisma');
const { resolveWindow, buildMetrics, evaluateGoal, validDate } = require('../../src/utils/reportMetrics');
const reportService = require('../../src/services/reportService');
const now = new Date('2026-11-14T15:00:00Z');
const data = () => Object.fromEntries(['customers','services','entries','opportunities','proposals','trips','titles','settlements','accounts','vehicles','orders','cargo','locations','projects'].map(key => [key, []]));
const metric = (report, id) => report.groups.flatMap(group => group.metrics).find(row => row.id === id).value;
test('report: no denominator is unavailable rather than false zero', () => {
  const result = buildMetrics(data(), resolveWindow({ period: '30D' }, now), now);
  assert.equal(metric(result, 'recognizedRevenue'), 0);
  for (const id of ['marginPct','winRate','emptyKmPct','onTimeArrivalPct','locationOccupancy']) assert.equal(metric(result, id), null);
  assert.ok(result.groups.flatMap(group => group.metrics).length > 50);
});
test('report: competence includes old service entries without counting contracts or receipts as revenue', () => {
  const input = data();
  input.services = [{ id: 'old', customerId: 'client', type: 'CONSULTING', status: 'EM_ANDAMENTO', agreedPrice: '9000', createdAt: '2025-01-01' }];
  input.entries = [{ serviceId: 'old', type: 'RECEITA_RECONHECIDA', amount: '5000', competenceDate: '2026-11-10' }, { serviceId: 'old', type: 'CUSTO_VARIAVEL', amount: '2900', competenceDate: '2026-11-10' }, { serviceId: 'old', type: 'RATEIO_FIXO', amount: '800', competenceDate: '2026-11-10' }];
  input.settlements = [{ settlementAmount: '2000', settlementDate: '2026-11-10', financialTitle: { type: 'RECEBER', status: 'PARCIAL' } }];
  const result = buildMetrics(input, resolveWindow({ period: '30D' }, now), now);
  assert.equal(metric(result, 'recognizedRevenue'), 5000);
  assert.equal(metric(result, 'contractedValue'), 0);
  assert.equal(metric(result, 'managerialResult'), 1300);
  assert.equal(metric(result, 'marginPct'), 26);
  assert.equal(metric(result, 'received'), 2000);
  assert.equal(result.serviceLines.find(row => row.serviceType === 'CONSULTING').revenue, 5000);
});
test('report: snapshot includes old residual titles; today is not overdue; custody is not cash', () => {
  const input = data();
  input.titles = [{ type: 'RECEBER', status: 'PARCIAL', balanceAmount: 40, dueDate: '2025-01-01T12:00:00Z' }, { type: 'RECEBER', status: 'PENDENTE', balanceAmount: 60, dueDate: '2026-11-14T00:00:00Z' }, { type: 'RECEBER', status: 'CANCELADO', balanceAmount: 1000, dueDate: '2025-01-01' }];
  input.accounts = [
    { active: true, type: 'CAIXA', balance: 100 },
    { active: true, type: 'CORRENTE', balance: 30 },
    { active: true, type: 'MOTORISTA_CUSTODIA', balance: 200 },
    { active: true, type: 'RESERVA', balance: 40 },
    { active: false, type: 'RESERVA', balance: 500 }
  ];
  const result = buildMetrics(input, resolveWindow({ period: 'TODAY' }, now), now);
  assert.equal(metric(result, 'receivables'), 100);
  assert.equal(metric(result, 'overdueReceivablesPct'), 40);
  assert.equal(metric(result, 'availableCash'), 130);
  assert.equal(metric(result, 'reserveCash'), 40);
  assert.equal(metric(result, 'driverCustody'), 200);
});
test('report: km requires actual measurement, invalid empty distance is unavailable', () => {
  const input = data();
  input.trips = [{ status: 'ENCERRADA', actualArrivalAt: '2026-11-10', totalKmReal: 100, emptyKm: 20 }, { status: 'EM_ACERTO', actualArrivalAt: '2026-11-11', totalKmEstimated: 1000, totalKmReal: null, emptyKm: 0 }];
  let result = buildMetrics(input, resolveWindow({ period: '30D' }, now), now);
  assert.equal(metric(result, 'actualKm'), 100);
  assert.equal(metric(result, 'emptyKmPct'), 20);
  assert.equal(metric(result, 'kmCoverage'), 50);
  input.trips[0].emptyKm = 110;
  result = buildMetrics(input, resolveWindow({ period: '30D' }, now), now);
  assert.equal(metric(result, 'emptyKmPct'), null);
});
test('report: conversion uses decided cohort, not all opportunities', () => {
  const input = data();
  input.opportunities = ['GANHO','PERDIDO','PROPOSTA'].map(stage => ({ stage, createdAt: '2026-11-10', estimatedValue: 100 }));
  const result = buildMetrics(input, resolveWindow({ period: '30D' }, now), now);
  assert.equal(metric(result, 'winRate'), 50);
  assert.equal(metric(result, 'openPipeline'), 100);
});
test('report: valid dates, custom window end inclusive, Sao Paulo day and invalid inputs', () => {
  assert.equal(validDate('2026-02-30'), false);
  assert.throws(() => resolveWindow({ period: 'oops' }, now));
  assert.throws(() => resolveWindow({ period: 'CUSTOM', from: '2026-11-16', to: '2026-11-17' }, now));
  const window = resolveWindow({ period: 'CUSTOM', from: '2026-11-10', to: '2026-11-10' }, now);
  assert.equal(window.from, '2026-11-10T03:00:00.000Z');
  assert.equal(window.to, '2026-11-11T03:00:00.000Z');
});
test('report: increase, reduction to zero, missing data and elapsed deadline', () => {
  const goal = { baseline: 10, target: 0, direction: 'DECREASE', startDate: '2026-11-01T12:00:00Z', endDate: '2026-11-30T12:00:00Z' };
  assert.equal(evaluateGoal(goal, { value: 5 }, now).progress, 50);
  assert.equal(evaluateGoal(goal, { value: 0 }, now).status, 'ACHIEVED');
  assert.equal(evaluateGoal(goal, { value: null }, now).progress, null);
  assert.equal(evaluateGoal(goal, { value: 5 }, new Date('2026-12-02')).status, 'EXPIRED');
  assert.equal(evaluateGoal({ ...goal, direction: 'INCREASE', target: 100, baseline: 0 }, { value: 120 }, now).progress, 100);
});

test('Dashboard mantém caixa, reservas, custódia e títulos como posições atuais', async t => {
  const organizationId = 'fixture-org';
  t.mock.method(prisma, '$transaction', async reads => Promise.all(reads));
  t.mock.method(prisma.customer, 'count', async () => 1);
  t.mock.method(prisma.trip, 'count', async () => 2);
  t.mock.method(prisma.transportOrder, 'count', async () => 3);
  t.mock.method(prisma.consultingProject, 'count', async () => 4);
  t.mock.method(prisma.cargoItem, 'count', async ({ where }) => {
    assert.deepEqual(where, { organizationId, status: { in: ['RECEBIDO', 'ARMAZENADO', 'SEPARADO', 'AVARIADO'] } });
    return 5;
  });
  t.mock.method(prisma.financialAccount, 'findMany', async ({ where }) => {
    assert.deepEqual(where, { organizationId, active: true });
    return [
      { active: true, type: 'CORRENTE', balance: '3.25' },
      { active: true, type: 'CAIXA', balance: '0.75' },
      { active: true, type: 'RESERVA', balance: '2.50' },
      { active: true, type: 'MOTORISTA_CUSTODIA', balance: '1.50' }
    ];
  });
  t.mock.method(prisma.financialTitle, 'groupBy', async ({ where }) => {
    assert.deepEqual(where, {
      organizationId, type: { in: ['RECEBER', 'PAGAR'] },
      status: { in: ['PENDENTE', 'PARCIAL'] }, balanceAmount: { gt: 0 }
    });
    return [{ type: 'RECEBER', _sum: { balanceAmount: '17.55' } }];
  });

  const result = await reportService.getDashboardKpis(organizationId, { period: '30D' });
  assert.deepEqual(result, {
    period: '30D', activeClientsCount: 1, activeTripsCount: 2, activeOrdersCount: 3, consultingProjectsCount: 4,
    custodyActiveItemsCount: 5, totalAvailableCash: 4, reserveCash: 2.5, driverCustodyCash: 1.5,
    totalReceivables: 17.55, totalPayables: 0
  });
});

test('DRE e frota usam competência e chegada real, inclusive para serviços antigos e viagens em acerto', async t => {
  const organizationId = 'fixture-org';
  const recent = new Date(Date.now() - 24 * 60 * 60 * 1000);
  t.mock.method(prisma, '$transaction', async reads => Promise.all(reads));
  t.mock.method(prisma.service, 'findMany', async ({ where }) => {
    assert.deepEqual(where, { organizationId });
    return [
      { id: 'old', type: 'HANDLING', createdAt: '2020-01-01', status: 'EM_ANDAMENTO', agreedPrice: 900 },
      { id: 'canceled', type: 'HANDLING', createdAt: recent, status: 'CANCELADO', agreedPrice: 500 },
      { id: 'contract', type: 'CONSULTING', createdAt: recent, status: 'PLANEJADO', agreedPrice: 100 }
    ];
  });
  t.mock.method(prisma.economicEntry, 'findMany', async ({ where }) => {
    assert.equal(where.organizationId, organizationId);
    assert.ok(where.competenceDate.gte < recent && where.competenceDate.lt > recent);
    return [
      { serviceId: 'old', type: 'RECEITA_RECONHECIDA', amount: 200, competenceDate: recent },
      { serviceId: 'old', type: 'RATEIO_FIXO', amount: 50, competenceDate: recent },
      { categoryCode: 'MANUSEIO', type: 'RATEIO_FIXO', amount: 25, competenceDate: recent },
      { serviceId: 'canceled', type: 'RECEITA_RECONHECIDA', amount: 500, competenceDate: recent }
    ];
  });
  t.mock.method(prisma.trip, 'findMany', async ({ where, select }) => {
    assert.equal(where.organizationId, organizationId);
    assert.ok(where.status.in.includes('EM_ACERTO'));
    assert.ok(where.actualArrivalAt.gte < recent && where.actualArrivalAt.lt > recent);
    assert.deepEqual(select, { totalKmReal: true, emptyKm: true });
    return [
      { totalKmReal: 100, emptyKm: 20 },
      { totalKmReal: null, totalKmEstimated: 500, emptyKm: 0 },
      { totalKmReal: 50, emptyKm: 60 }
    ];
  });
  const lines = await reportService.getServiceLinePerformance(organizationId, { period: '30D' });
  assert.deepEqual(lines.map(line => line.serviceType), ['TRANSPORT', 'CONSULTING']);
  const transport = lines.find(line => line.serviceType === 'TRANSPORT');
  assert.equal(transport.revenue, 200);
  assert.equal(transport.fixedAllocations, 75);
  assert.equal(transport.marginPct, 62.5);
  assert.equal(transport.count, 0);
  const consulting = lines.find(line => line.serviceType === 'CONSULTING');
  assert.equal(consulting.revenue, 0);
  assert.equal(consulting.marginPct, null);
  assert.deepEqual(await reportService.getFleetMetrics(organizationId, { period: '30D' }), {
    period: '30D', tripsAnalyzed: 3, totalKm: 150, totalEmptyKm: 20, emptyKmRatioPct: null
  });
});

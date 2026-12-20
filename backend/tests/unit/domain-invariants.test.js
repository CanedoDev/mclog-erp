process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://fixture@127.0.0.1:5432/mclog_erp_test?schema=mclog';
process.env.SESSION_SECRET = require('node:crypto').randomBytes(32).toString('hex');
const test = require('node:test');
const assert = require('node:assert');
const { Prisma } = require('@prisma/client');
const routeService = require('../../src/services/routeService');

test('T29: Decimal precision 0.10 + 0.20 === 0.30', () => {
  const a = new Prisma.Decimal('0.10');
  const b = new Prisma.Decimal('0.20');
  const sum = a.add(b);

  assert.strictEqual(sum.toString(), '0.3', 'A soma decimal deve ser exatamente 0.3 sem erro de float');
  assert.strictEqual(sum.toFixed(2), '0.30');
});

test('T16: Fuel economy comparison (200L, R$ 0.15 discount, 12km deviation @ 2.5km/L and R$ 6.00/L)', () => {
  const result = routeService.calculateFuelEconomy({
    liters: 200,
    priceDiscount: 0.15,
    deviationKm: 12,
    consumptionKmL: 2.5,
    currentFuelPrice: 6.00
  });

  assert.strictEqual(result.grossSavings, 30.00, 'Economia bruta: 200 L * R$ 0,15 = R$ 30,00');
  assert.strictEqual(result.deviationCost, 28.80, 'Custo do desvio: 12km / 2.5km/L * R$ 6,00 = R$ 28,80');
  assert.strictEqual(result.netEconomy, 1.20, 'Economia líquida deve ser exatamente R$ 1,20');
  assert.strictEqual(result.isAdvantageous, true);
});

test('T23: Managerial Economic Result Calculation (Revenue 5.000, Variables 2.900, Fixed 800)', () => {
  const revenue = new Prisma.Decimal('5000.00');
  const variableCosts = new Prisma.Decimal('2900.00');
  const fixedAllocations = new Prisma.Decimal('800.00');

  const contribution = revenue.sub(variableCosts);
  const contributionPct = contribution.div(revenue).mul(100);

  const managerialResult = contribution.sub(fixedAllocations);
  const managerialResultPct = managerialResult.div(revenue).mul(100);

  assert.strictEqual(contribution.toFixed(2), '2100.00');
  assert.strictEqual(contributionPct.toFixed(0), '42', 'Margem de contribuição deve ser 42%');
  assert.strictEqual(managerialResult.toFixed(2), '1300.00');
  assert.strictEqual(managerialResultPct.toFixed(0), '26', 'Resultado gerencial deve ser 26%');
});

test('T19: Driver Advance & Acerto Flow Invariant (Advance 1.000, Expenses 850, Return 150)', () => {
  const advance = new Prisma.Decimal('1000.00');
  const approvedExpenses = new Prisma.Decimal('850.00');

  assert.ok(advance.greaterThan(approvedExpenses));
  const refundToCompany = advance.sub(approvedExpenses);
  const netCompanyExpense = approvedExpenses;

  assert.strictEqual(refundToCompany.toFixed(2), '150.00', 'Devolução deve ser R$ 150,00');
  assert.strictEqual(netCompanyExpense.toFixed(2), '850.00', 'Custo líquido da empresa deve ser R$ 850,00 e NUNCA R$ 1.850,00');
});

test('T30: CSV formula injection sanitization', () => {
  assert.strictEqual(routeService.sanitizeCsv('=SUM(A1:A10)'), "'=SUM(A1:A10)");
  assert.strictEqual(routeService.sanitizeCsv('+cmd|"/c calc"!A0'), "'+cmd|\"/c calc\"!A0");
  assert.strictEqual(routeService.sanitizeCsv('-15% desconto'), "'-15% desconto");
  assert.strictEqual(routeService.sanitizeCsv('@dangerous'), "'@dangerous");
  assert.strictEqual(routeService.sanitizeCsv('\ttexto'), "'texto");
  assert.strictEqual(routeService.sanitizeCsv(' \rtexto'), "'texto");
  assert.strictEqual(routeService.sanitizeCsv('Posto Graal SP'), 'Posto Graal SP');
});

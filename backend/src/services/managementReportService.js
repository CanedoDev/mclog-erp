const prisma = require('../config/prisma');
const { Prisma } = require('@prisma/client');
const { z } = require('zod');
const { auditedTransaction, failure } = require('../utils/transaction');
const { resolveWindow, buildMetrics, evaluateGoal, validDate, dateKey, LEVELS, GOAL_STATUSES } = require('../utils/reportMetrics');

const maxGoalAmount = 999999999999;
const roundAmount = value => Number(new Prisma.Decimal(value).toFixed(2));
const goalAmount = z.number().finite().min(0).max(maxGoalAmount).transform(roundAmount);
const goalSchema = z.object({
  title: z.string().trim().min(3).max(180), level: z.enum(LEVELS), metricId: z.string().min(1).max(80),
  direction: z.enum(['INCREASE', 'DECREASE']), baseline: goalAmount, target: goalAmount,
  owner: z.string().trim().min(1).max(100),
  startDate: z.string().refine(validDate), endDate: z.string().refine(validDate),
  currentValue: z.number().finite().min(-maxGoalAmount).max(maxGoalAmount).transform(roundAmount).nullish(),
  status: z.enum(GOAL_STATUSES).nullish()
}).refine(row => row.startDate <= row.endDate, { message: 'O prazo deve ser posterior ao início.' })
  .refine(row => row.direction === 'INCREASE' ? row.target > row.baseline : row.target < row.baseline, { message: 'A meta deve superar a base para aumentar, ou ser menor para reduzir.' });

const kpiIds = ['recognizedRevenue', 'managerialResult', 'marginPct', 'received', 'overdueReceivables', 'onTimeArrivalPct'];
const isIndicator = metric => ['percent', 'BRL/L'].includes(metric.unit) || metric.id === 'averageContract';

async function loadData(organizationId) {
  const [customers, services, entries, opportunities, proposals, trips, titles, settlements, accounts, vehicles, orders, cargo, locations, projects] = await prisma.$transaction([
    prisma.customer.findMany({ where: { organizationId }, select: { id: true, status: true, createdAt: true } }),
    prisma.service.findMany({ where: { organizationId }, select: { id: true, customerId: true, type: true, status: true, createdAt: true, agreedPrice: true } }),
    prisma.economicEntry.findMany({ where: { organizationId }, select: { serviceId: true, customerId: true, categoryCode: true, type: true, competenceDate: true, amount: true } }),
    prisma.opportunity.findMany({ where: { organizationId }, select: { stage: true, createdAt: true, nextActionDate: true, estimatedValue: true } }),
    prisma.proposal.findMany({ where: { organizationId }, select: { status: true, createdAt: true } }),
    prisma.trip.findMany({ where: { organizationId }, select: { status: true, actualArrivalAt: true, plannedArrivalAt: true, totalKmReal: true, emptyKm: true, fuelings: { select: { createdAt: true, totalAmount: true, liters: true } } } }),
    prisma.financialTitle.findMany({ where: { organizationId }, select: { type: true, status: true, balanceAmount: true, dueDate: true } }),
    prisma.financialSettlement.findMany({ where: { financialTitle: { organizationId } }, select: { settlementDate: true, settlementAmount: true, financialTitle: { select: { type: true, status: true } } } }),
    prisma.financialAccount.findMany({ where: { organizationId }, select: { type: true, balance: true, active: true } }),
    prisma.vehicle.findMany({ where: { organizationId }, select: { status: true } }),
    prisma.transportOrder.findMany({ where: { organizationId }, select: { status: true, createdAt: true, deliveryWindowEnd: true } }),
    prisma.cargoItem.findMany({ where: { organizationId }, select: { status: true, weightKg: true, volumeM3: true } }),
    prisma.cargoLocation.findMany({ where: { organizationId }, select: { status: true } }),
    prisma.consultingProject.findMany({ where: { service: { organizationId, status: { not: 'CANCELADO' } } }, select: { status: true, deadline: true, findings: { select: { status: true, actions: { select: { status: true, dueDate: true, completedAt: true } } } }, deliverableTasks: { select: { status: true } }, measurements: { select: { createdAt: true, measuredSavings: true } } } })
  ]);
  return { customers, services, entries, opportunities, proposals, trips, titles, settlements, accounts, vehicles, orders, cargo, locations, projects };
}

function storedGoals(organizationId) {
  return prisma.reportGoal.findMany({
    where: { organizationId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
  });
}

function evaluateGoals(data, goals, now) {
  const byWindow = new Map();
  return goals.map(goal => {
    const from = goal.startDate.toISOString().slice(0, 10);
    const to = goal.endDate.toISOString().slice(0, 10);
    const key = `${from}/${to}`;
    if (!byWindow.has(key)) {
      const goalWindow = from > dateKey(now)
        ? { from: now.toISOString(), to: now.toISOString() }
        : resolveWindow({ period: 'CUSTOM', from, to }, now);
      const metrics = buildMetrics(data, goalWindow, now).groups.flatMap(group => group.metrics);
      byWindow.set(key, new Map(metrics.map(metric => [metric.id, metric])));
    }
    return evaluateGoal({
      ...goal, startDate: `${from}T12:00:00Z`, endDate: `${to}T12:00:00Z`
    }, byWindow.get(key).get(goal.metricId), now);
  });
}

function reportBlocks(groups, goals, window, now) {
  const metrics = [];
  const indicators = [];
  const byId = new Map();
  for (const group of groups) {
    const counts = [];
    const rates = [];
    for (const metric of group.metrics) {
      byId.set(metric.id, metric);
      (isIndicator(metric) ? rates : counts).push(metric);
    }
    if (counts.length) metrics.push({ ...group, metrics: counts });
    if (rates.length) indicators.push({ ...group, metrics: rates });
  }
  const kpis = kpiIds.map(id => {
    const metric = byId.get(id);
    const period = metric.snapshot ? { period: 'SNAPSHOT', from: null, to: now.toISOString() } : window;
    const onDate = dateKey(new Date(new Date(period.to).getTime() - (metric.snapshot ? 0 : 1)));
    const goal = goals.findLast(item =>
      item.metricId === id && item.startDate.slice(0, 10) <= onDate && onDate <= item.endDate.slice(0, 10));
    return {
      ...metric, period, target: goal?.target ?? null,
      goalId: goal?.id ?? null,
      goalPeriod: goal ? { from: goal.startDate, to: goal.endDate } : null
    };
  });
  return { metrics, indicators, kpis, metricCount: byId.size };
}

async function getReport(organizationId, options = {}) {
  const now = new Date();
  const window = resolveWindow(options, now);
  const [data, rows] = await Promise.all([loadData(organizationId), storedGoals(organizationId)]);
  const report = buildMetrics(data, window, now);
  const goals = evaluateGoals(data, rows, now);
  return { ...report, ...reportBlocks(report.groups, goals, window, now), goals, window, generatedAt: now.toISOString() };
}

async function listGoals(organizationId) {
  const goals = await storedGoals(organizationId);
  if (!goals.length) return [];
  return evaluateGoals(await loadData(organizationId), goals, new Date());
}

async function saveGoal({ organizationId, id: userId }, body, id) {
  const { status, ...value } = goalSchema.parse(body);
  const empty = Object.fromEntries(['customers', 'services', 'entries', 'opportunities', 'proposals', 'trips', 'titles', 'settlements', 'accounts', 'vehicles', 'orders', 'cargo', 'locations', 'projects'].map(key => [key, []]));
  const metric = buildMetrics(empty, resolveWindow()).groups.flatMap(group => group.metrics).find(row => row.id === value.metricId);
  if (!metric) throw failure('Indicador inválido.');
  if (metric.unit === 'percent' && [value.target, value.baseline, value.currentValue].some(amount => amount != null && (amount < 0 || amount > 100))) {
    throw failure('Percentuais devem estar entre 0 e 100.');
  }
  const data = {
    ...value, statusOverride: status, updatedById: userId,
    startDate: new Date(`${value.startDate}T00:00:00Z`),
    endDate: new Date(`${value.endDate}T00:00:00Z`)
  };
  return auditedTransaction(organizationId, tx => id
    ? tx.reportGoal.update({ where: { id, organizationId }, data })
    : tx.reportGoal.create({ data: { ...data, organizationId, createdById: userId } }));
}

async function deleteGoal(organizationId, id) {
  await auditedTransaction(organizationId, tx => tx.reportGoal.delete({ where: { id, organizationId } }));
}
module.exports = { getReport, listGoals, saveGoal, deleteGoal, goalSchema };

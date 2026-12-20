const prisma = require('../config/prisma');
const { auditedTransaction, organizationTransaction, owned, failure } = require('../utils/transaction');
const { periodStart } = require('../utils/manualIndicatorPeriod');

const entryInclude = { author: { select: { id: true, name: true } } };

async function list(organizationId, { page, limit }) {
  const where = { organizationId };
  const [total, items] = await Promise.all([
    prisma.manualIndicator.count({ where }),
    prisma.manualIndicator.findMany({
      where, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit
    })
  ]);
  return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

function get(organizationId, id) {
  return owned(prisma, 'manualIndicator', id, organizationId);
}

function create(organizationId, data) {
  return auditedTransaction(organizationId, tx => tx.manualIndicator.create({ data: { ...data, organizationId } }));
}

function update(organizationId, id, { version, ...data }) {
  return organizationTransaction(organizationId, async tx => {
    const indicator = await owned(tx, 'manualIndicator', id, organizationId);
    if (indicator.version !== version) throw failure('Indicador alterado por outro usuário.', 409);
    if (data.periodicity && indicator.periodicity !== data.periodicity &&
        await tx.manualIndicatorEntry.count({ where: { organizationId, indicatorId: id } })) {
      throw failure('A periodicidade só pode mudar enquanto não há lançamentos.', 409);
    }
    return tx.manualIndicator.update({ where: { id, organizationId }, data: { ...data, version: { increment: 1 } } });
  });
}

function remove(organizationId, id) {
  return organizationTransaction(organizationId, tx => tx.manualIndicator.delete({ where: { id, organizationId } }));
}

async function listEntries(organizationId, indicatorId, { page, limit, from, to }) {
  await get(organizationId, indicatorId);
  const where = { organizationId, indicatorId, ...(from || to ? { date: { gte: from, lte: to } } : {}) };
  const [total, items] = await Promise.all([
    prisma.manualIndicatorEntry.count({ where }),
    prisma.manualIndicatorEntry.findMany({
      where, include: entryInclude, orderBy: { periodStart: 'desc' }, skip: (page - 1) * limit, take: limit
    })
  ]);
  return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

function createEntry({ organizationId, id: authorId }, indicatorId, data) {
  return organizationTransaction(organizationId, async tx => {
    const indicator = await owned(tx, 'manualIndicator', indicatorId, organizationId);
    return tx.manualIndicatorEntry.create({
      data: { ...data, organizationId, indicatorId, authorId, periodStart: periodStart(data.date, indicator.periodicity) },
      include: entryInclude
    });
  });
}

async function getEntry(organizationId, indicatorId, id) {
  const entry = await prisma.manualIndicatorEntry.findFirst({ where: { id, organizationId, indicatorId }, include: entryInclude });
  if (!entry) throw failure('Lançamento não encontrado.', 404);
  return entry;
}

function updateEntry(organizationId, indicatorId, id, { version, ...data }) {
  return organizationTransaction(organizationId, async tx => {
    const indicator = await owned(tx, 'manualIndicator', indicatorId, organizationId);
    const where = { id, organizationId, indicatorId };
    const entry = await owned(tx, 'manualIndicatorEntry', id, organizationId, { organizationId, indicatorId });
    if (entry.version !== version) throw failure('Lançamento alterado por outro usuário.', 409);
    const period = data.date ? { periodStart: periodStart(data.date, indicator.periodicity) } : {};
    return tx.manualIndicatorEntry.update({
      where, data: { ...data, ...period, version: { increment: 1 } }, include: entryInclude
    });
  });
}

function removeEntry(organizationId, indicatorId, id) {
  return organizationTransaction(organizationId, tx => tx.manualIndicatorEntry.delete({ where: { id, organizationId, indicatorId } }));
}

module.exports = { list, get, create, update, remove, listEntries, createEntry, getEntry, updateEntry, removeEntry };

const prisma = require('../config/prisma');
const { auditedTransaction, owned, failure } = require('../utils/transaction');

const userDisplay = { id: true, name: true, username: true, active: true };
const include = { user: { select: userDisplay } };

async function list(organizationId, { search, status, page, limit }) {
  const where = {
    organizationId,
    ...(status ? { status } : {}),
    ...(search ? {
      OR: ['name', 'position', 'document', 'email'].map(field => ({ [field]: { contains: search, mode: 'insensitive' } }))
    } : {})
  };
  const [total, items] = await Promise.all([
    prisma.collaborator.count({ where }),
    prisma.collaborator.findMany({
      where, include, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit
    })
  ]);
  return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

function linkableUsers(organizationId) {
  return prisma.user.findMany({
    where: { organizationId },
    select: { ...userDisplay, collaborator: { select: { id: true } } },
    orderBy: [{ name: 'asc' }, { id: 'asc' }]
  });
}

async function get(organizationId, id) {
  const row = await prisma.collaborator.findFirst({ where: { id, organizationId }, include });
  if (!row) throw failure('Colaborador não encontrado.', 404);
  return row;
}

function create(organizationId, data) {
  return auditedTransaction(organizationId, async tx => {
    if (data.userId) await owned(tx, 'user', data.userId, organizationId);
    return tx.collaborator.create({ data: { ...data, organizationId }, include });
  });
}

function update(organizationId, id, { version, ...data }) {
  return auditedTransaction(organizationId, async tx => {
    const existing = await owned(tx, 'collaborator', id, organizationId);
    if (existing.version !== version) throw failure('Colaborador alterado por outro usuário.', 409);
    if (data.userId) await owned(tx, 'user', data.userId, organizationId);
    const result = await tx.collaborator.updateMany({
      where: { id, organizationId, version }, data: { ...data, version: { increment: 1 } }
    });
    if (result.count !== 1) throw failure('Colaborador alterado por outro usuário.', 409);
    return tx.collaborator.findFirst({ where: { id, organizationId }, include });
  });
}

module.exports = { list, linkableUsers, get, create, update };

function unmocked() {
  throw new Error('A consulta precisa ser simulada no teste unitário.');
}

const prisma = {
  $transaction: unmocked,
  $disconnect: async () => {},
  user: { findFirst: unmocked, findMany: unmocked },
  auditLog: { findMany: unmocked },
  opportunity: { findFirst: unmocked, findMany: unmocked },
  activity: { create: unmocked },
  customer: { count: unmocked, findMany: unmocked },
  trip: { count: unmocked, findMany: unmocked },
  transportOrder: { count: unmocked },
  consultingProject: { count: unmocked },
  cargoItem: { count: unmocked },
  financialAccount: { findMany: unmocked },
  financialTitle: { groupBy: unmocked },
  service: { findMany: unmocked },
  economicEntry: { findMany: unmocked }
};

// O cliente de teste é instalado antes que a aplicação carregue seus serviços.
global.__prismaInstance = prisma;
module.exports = prisma;

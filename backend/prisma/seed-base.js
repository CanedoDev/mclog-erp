const prisma = require('../src/config/prisma');
const bcrypt = require('bcryptjs');

const organizationId = '10000000-0000-4000-8000-000000000001';
const accounts = [
  { id: '10000000-0000-4000-8000-000000000010', name: 'Conta operacional de demonstração', type: 'CORRENTE' },
  { id: '10000000-0000-4000-8000-000000000011', name: 'Caixa pequeno de demonstração', type: 'CAIXA' }
];
const customers = [
  { id: '10000000-0000-4000-8000-000000000020', name: 'Cliente fictício Aurora', email: 'aurora@example.invalid' },
  { id: '10000000-0000-4000-8000-000000000021', name: 'Cliente fictício Horizonte', email: 'horizonte@example.invalid' }
];

async function seedDemo() {
  if (process.env.NODE_ENV !== 'development') throw new Error('Carga exclusiva do ambiente de demonstração.');
  const passwordHash = await bcrypt.hash('123456', 10);
  await prisma.$transaction(async tx => {
    await tx.organization.upsert({
      where: { id: organizationId },
      update: {},
      create: { id: organizationId, name: 'MCLog Demonstração' }
    });
    await tx.user.upsert({
      where: { username: 'test' },
      update: {},
      create: {
        organizationId, username: 'test', name: 'Test User',
        email: 'test@mclog.invalid', role: 'ADMIN', passwordHash
      }
    });
    for (const account of accounts) {
      await tx.financialAccount.upsert({
        where: { id: account.id }, update: {}, create: { organizationId, ...account }
      });
    }
    for (const customer of customers) {
      await tx.customer.upsert({
        where: { id: customer.id }, update: {}, create: { organizationId, ...customer }
      });
    }
  });
  console.log('Conta e cadastros fictícios de demonstração disponíveis.');
}

seedDemo().catch(error => {
  console.error('Falha na carga de demonstração:', error.code || 'SEED_FAILED');
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());

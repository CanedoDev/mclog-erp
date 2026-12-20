const prisma = require('./prisma');
let lastProbe;
let expiresAt = 0;
async function checkDatabase() {
  if (!lastProbe || Date.now() >= expiresAt) {
    expiresAt = Date.now() + 5000;
    lastProbe = probe();
  }
  return lastProbe;
}

async function probe() {
  try {
    await prisma.user.count();
    return { ready: true };
  } catch (error) {
    return { ready: false, code: ['P1000','P1001','P1002','P2021','P2022'].includes(error.code) ? error.code : 'DATABASE_UNAVAILABLE' };
  }
}
module.exports = { checkDatabase };

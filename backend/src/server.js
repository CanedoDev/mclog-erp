const createApp = require('./app');
const app = createApp();
const env = require('./config/env');
const prisma = require('./config/prisma');

const PORT = env.PORT || 3002;

const server = app.listen(PORT, '127.0.0.1', () => {
  console.log(`[MC Logistics ERP] Backend API running at http://localhost:${PORT}`);
  console.log(`[MC Logistics ERP] Environment: ${env.NODE_ENV}`);
});

function gracefulShutdown(signal) {
  console.log(`\n[MC Logistics ERP] Received ${signal}. Shutting down gracefully...`);
  server.close(async () => {
    console.log('[MC Logistics ERP] Closed HTTP server.');
    try {
      await prisma.$disconnect();
      if (app.locals.sessionStore?.close) await app.locals.sessionStore.close();
      console.log('[MC Logistics ERP] Disconnected database client.');
    } catch (e) {
      console.error('[MC Logistics ERP] Falha ao encerrar conexão de banco.');
    }
    process.exit(0);
  });

  setTimeout(() => {
    console.error('[MC Logistics ERP] Forced shutdown after timeout.');
    process.exit(1);
  }, 10000);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
server.on('error', err => { console.error(`[MC Logistics ERP] Não foi possível abrir a porta: ${err.code || 'SERVER_ERROR'}`); process.exit(1); });

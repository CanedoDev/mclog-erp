const path = require('node:path');
const { z } = require('zod');

const root = path.resolve(__dirname, '../../..');
const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(58912),
  NODE_ENV: z.enum(['development', 'test']).default('development'),
  DATABASE_URL: z.string().url(),
  SESSION_SECRET: z.string().min(32),
  DB_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(10).default(6),
  CORS_ORIGIN: z.string().url().optional(),
  STORAGE_DIR: z.enum(['storage/attachments', 'storage/attachments-test']).default('storage/attachments'),
  ATTACHMENT_MAX_FILE_MB: z.coerce.number().int().min(1).max(20).default(4),
  SERVE_STATIC_FRONTEND: z.string().optional()
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Configuração local inválida: ${parsed.error.issues.map(issue => issue.path.join('.')).join(', ')}. Use npm run setup.`);
}

const config = parsed.data;
const url = new URL(config.DATABASE_URL);
const database = config.NODE_ENV === 'test' ? '/mclog_erp_test' : '/mclog_erp_demo';
if (url.protocol !== 'postgresql:' || url.hostname !== '127.0.0.1' ||
    url.pathname !== database || url.searchParams.get('schema') !== 'mclog') {
  throw new Error('Use o banco local da demonstração ou o banco separado de teste.');
}

const corsOrigin = config.CORS_ORIGIN || 'http://127.0.0.1:' + config.PORT;
if (![('http://127.0.0.1:' + config.PORT), 'http://localhost:5174'].includes(corsOrigin)) {
  throw new Error('Origem da interface deve usar a porta local da aplicação.');
}

module.exports = { ...config, CORS_ORIGIN: corsOrigin,  STORAGE_DIR: path.resolve(root, config.STORAGE_DIR), ROOT_DIR: root };

const env = require('./env');
const { PrismaClient } = require('@prisma/client');

const url = new URL(env.DATABASE_URL);
url.searchParams.set('connection_limit', String(env.DB_CONNECTION_LIMIT));
url.searchParams.set('pool_timeout', '5');
url.searchParams.set('connect_timeout', '5');

const fixture = env.NODE_ENV === 'test' && global.__prismaInstance;
module.exports = fixture || new PrismaClient({ datasources: { db: { url: url.toString() } } });

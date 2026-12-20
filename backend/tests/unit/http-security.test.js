process.env.NODE_ENV='test';
process.env.DATABASE_URL='postgresql://fixture@127.0.0.1:5432/mclog_erp_test?schema=mclog';
process.env.SESSION_SECRET=require('node:crypto').randomBytes(32).toString('hex');
const test=require('node:test');
const assert=require('node:assert/strict');
const request=require('supertest');
const session=require('express-session');
const prisma=require('./fixtures/prisma');
const createApp=require('../../src/app');
const authService=require('../../src/services/authService');
const bcrypt=require('bcryptjs');
const auditService=require('../../src/services/auditService');
const user={id:'fixture-user',username:'adminalpha',name:'Admin A',role:'ADMIN',organizationId:'fixture-org',sessionVersion:'fixture-version',active:true};
const app=()=>createApp({sessionStore:new session.MemoryStore(),checkDatabase:async()=>({ready:true})});

test.beforeEach(t => {
  t.mock.method(auditService, 'log', async () => null);
  t.mock.method(auditService, 'logRejectedLogin', async () => null);
});

test('API: banco indisponível gera 503, sem fingir prontidão',async()=>{
  const isolated=createApp({sessionStore:new session.MemoryStore(),checkDatabase:async()=>({ready:false,code:'P1000'})});
  assert.equal((await request(isolated).get('/api/v1/health')).body.status,'DEGRADED');
  const readiness = await request(isolated).get('/api/v1/health/ready');
  assert.equal(readiness.status, 503);
  assert.deepEqual(readiness.body, { database: { ready: false } });
  const res=await request(isolated).post('/api/v1/auth/login').send({username:'adminalpha',password:'fixture'});
  assert.equal(res.status,503);assert.equal(res.body.error.code,'DATABASE_UNAVAILABLE');
});
test('API: CORS rejeita outra origem e aceita frontend local',async()=>{
  assert.equal((await request(app()).get('/api/v1/health').set('Origin','https://untrusted.example')).status,403);
  const allowed=await request(app()).get('/api/v1/health').set('Origin','http://127.0.0.1:58912');
  assert.equal(allowed.headers['access-control-allow-origin'],'http://127.0.0.1:58912');
});
test('API: cliente e anexos exigem autenticação',async()=>{
  for(const endpoint of ['/clients','/attachments']) assert.equal((await request(app()).get('/api/v1'+endpoint)).status,401);
  const response = await request(app()).patch('/api/v1/orders/00000000-0000-4000-8000-000000000001/status').send({ status: 'CONFIRMADO' });
  assert.equal(response.status, 401);
});
test('API: login exige CSRF e não cria atalho sem proteção',async()=>{
  const res=await request(app()).post('/api/v1/auth/login').send({username:'adminalpha',password:'fixture'});
  assert.equal(res.status,403);assert.equal(res.body.error.code,'CSRF_INVALID');
});
test('API: login regenera sessão/token e logout aceita somente token novo',async t=>{
  t.mock.method(authService,'login',async()=>user);
  t.mock.method(authService,'getSessionContext',async()=>user);
  const agent=request.agent(app());
  const initial=await agent.get('/api/v1/auth/csrf');
  const old=initial.body.csrfToken;
  const login=await agent.post('/api/v1/auth/login').set('x-csrf-token',old).send({username:'adminalpha',password:'fixture'});
  assert.equal(login.status,200);assert.ok(login.body.csrfToken);assert.notEqual(login.body.csrfToken,old);
  assert.equal((await agent.post('/api/v1/auth/logout').set('x-csrf-token',old)).status,403);
  assert.equal((await agent.post('/api/v1/auth/logout').set('x-csrf-token',login.body.csrfToken)).status,200);
  assert.equal((await agent.get('/api/v1/auth/me')).status,401);
});
test('API: credenciais inválidas retornam 401, sem vazar mensagem interna',async t=>{
  t.mock.method(authService,'login',async()=>{throw Object.assign(new Error('private-debug-info'),{statusCode:401,code:'INVALID_CREDENTIALS'});});
  const agent=request.agent(app());
  const csrf=(await agent.get('/api/v1/auth/csrf')).body.csrfToken;
  const res=await agent.post('/api/v1/auth/login').set('x-csrf-token',csrf).send({username:'adminalpha',password:'fixture'});
  assert.equal(res.status,401);assert.equal(res.body.error.code,'INVALID_CREDENTIALS');assert.ok(!JSON.stringify(res.body).includes('private-debug-info'));
});
test('API: JSON malformado gera 400 com requestId',async()=>{
  const res=await request(app()).post('/api/v1/auth/login').set('Content-Type','application/json').send('{');
  assert.equal(res.status,400);assert.equal(res.body.error.code,'INVALID_JSON');assert.ok(res.body.error.requestId);
});
test.after(async()=>require('../../src/config/prisma').$disconnect());

test('API: relatórios exigem sessão e encaminham organização autenticada', async t => {
  const management = require('../../src/services/managementReportService');
  t.mock.method(authService, 'login', async () => user);
  t.mock.method(authService, 'getSessionContext', async () => user);
  t.mock.method(management, 'getReport', async (organizationId, options) => {
    assert.equal(organizationId, user.organizationId);
    assert.equal(options.period, '30D');
    return { metricCount: 57, groups: [] };
  });
  const agent = request.agent(app());
  assert.equal((await agent.get('/api/v1/reports/management')).status, 401);
  const initial = await agent.get('/api/v1/auth/csrf');
  const login = await agent.post('/api/v1/auth/login').set('x-csrf-token', initial.body.csrfToken).send({ username: 'adminalpha', password: 'fixture' });
  assert.equal(login.status, 200);
  const report = await agent.get('/api/v1/reports/management?period=30D&organizationId=other');
  assert.equal(report.status, 200);
  assert.equal(report.body.metricCount, 57);
  const invalid = await agent.post('/api/v1/reports/goals').set('x-csrf-token', login.body.csrfToken).send({title:'incomplete'});
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
});

test('API: Admin A e Admin B têm o mesmo acesso, com papel e versão conferidos no banco', async t => {
  const accounts = {
    adminalpha: user,
    adminbeta: { ...user, id: 'fixture-adminbeta', username: 'adminbeta', name: 'Admin B' },
    operator: { ...user, id: 'fixture-operator', username: 'operator', role: 'OPERATOR' }
  };
  const sessions = new Map(Object.values(accounts).map(account => [account.id, account]));
  t.mock.method(authService, 'login', async ({ username }) => accounts[username]);
  t.mock.method(authService, 'getSessionContext', async id => sessions.get(id));
  t.mock.method(authService, 'getCurrentUser', async id => sessions.get(id));
  t.mock.method(prisma.auditLog, 'findMany', async ({ where }) => {
    assert.equal(where.organizationId, user.organizationId);
    return [];
  });

  const api = app();
  async function signIn(username) {
    const agent = request.agent(api);
    const csrf = (await agent.get('/api/v1/auth/csrf')).body.csrfToken;
    const login = await agent.post('/api/v1/auth/login').set('x-csrf-token', csrf).send({ username, password: 'fixture' });
    assert.equal(login.status, 200);
    return { agent, csrf: login.body.csrfToken };
  }
  for (const username of ['adminalpha', 'adminbeta']) {
    const { agent } = await signIn(username);
    const me = await agent.get('/api/v1/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.user.username, username);
    assert.equal(me.body.user.role, 'ADMIN');
    assert.equal((await agent.get('/api/v1/actions')).status, 200);
  }

  const { agent: operator, csrf } = await signIn('operator');
  assert.equal((await operator.get('/api/v1/auth/me')).body.error.code, 'FORBIDDEN');
  const mutation = await operator.post('/api/v1/financial/accounts').set('x-csrf-token', csrf).send({});
  assert.equal(mutation.status, 403);
  assert.equal(mutation.body.error.code, 'FORBIDDEN');

  const { agent: adminbeta } = await signIn('adminbeta');
  sessions.set(accounts.adminbeta.id, { ...accounts.adminbeta, role: 'OPERATOR' });
  assert.equal((await adminbeta.get('/api/v1/actions')).status, 403);
  sessions.set(accounts.adminbeta.id, { ...accounts.adminbeta, sessionVersion: 'new-version' });
  const revoked = await adminbeta.get('/api/v1/actions');
  assert.equal(revoked.status, 401);
  assert.equal(revoked.body.error.code, 'SESSION_REVOKED');

  const { agent: adminalpha } = await signIn('adminalpha');
  sessions.set(user.id, { ...user, active: false });
  assert.equal((await adminalpha.get('/api/v1/actions')).status, 401);
});

test('Login exige administrador ativo e compara com bcrypt mesmo quando o usuário não existe', async t => {
  t.mock.method(prisma.user, 'findFirst', async ({ where }) => {
    assert.equal(where.role, 'ADMIN');
    assert.equal(where.active, true);
    return null;
  });
  const compare = t.mock.method(bcrypt, 'compare', async (password, hash) => {
    assert.equal(password, 'fixture');
    assert.equal(bcrypt.getRounds(hash), 10);
    return true;
  });
  await assert.rejects(authService.login({ username: 'fixture-ausente', password: 'fixture' }), {
    code: 'INVALID_CREDENTIALS', statusCode: 401
  });
  assert.equal(compare.mock.callCount(), 1);
});

test('API: falha de banco na leitura da sessão chega ao tratador de erro como 503', async t => {
  t.mock.method(authService, 'login', async () => user);
  t.mock.method(authService, 'getSessionContext', async () => {
    throw Object.assign(new Error('Database unavailable'), { code: 'P2024' });
  });
  const agent = request.agent(app());
  const csrf = (await agent.get('/api/v1/auth/csrf')).body.csrfToken;
  const login = await agent.post('/api/v1/auth/login').set('x-csrf-token', csrf)
    .send({ username: user.username, password: 'fixture' });
  assert.equal(login.status, 200);

  const response = await agent.get('/api/v1/actions');
  assert.equal(response.status, 503);
  assert.equal(response.body.error.code, 'DATABASE_UNAVAILABLE');
  assert.equal(response.headers['cache-control'], 'private, no-store');
});

test('API: troca de senha não está disponível mesmo com sessão administrativa válida', async t => {
  t.mock.method(authService, 'login', async () => user);
  t.mock.method(authService, 'getSessionContext', async () => user);
  const agent = request.agent(app());
  const csrf = (await agent.get('/api/v1/auth/csrf')).body.csrfToken;
  const login = await agent.post('/api/v1/auth/login').set('x-csrf-token', csrf)
    .send({ username: user.username, password: 'fixture' });
  assert.equal(login.status, 200);
  const removed = await agent.post('/api/v1/auth/change-password')
    .set('x-csrf-token', login.body.csrfToken).send({});
  assert.equal(removed.status, 404);
  assert.equal((await agent.post('/api/v1/auth/logout').set('x-csrf-token', login.body.csrfToken)).status, 200);
});

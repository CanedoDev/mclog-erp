process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://fixture@127.0.0.1:5432/mclog_erp_test?schema=mclog';
process.env.SESSION_SECRET = require('node:crypto').randomBytes(32).toString('hex');

const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const session = require('express-session');
const prisma = require('./fixtures/prisma');
const createApp = require('../../src/app');
const authService = require('../../src/services/authService');
const auditService = require('../../src/services/auditService');

const user = {
  id: 'fixture-user', username: 'adminfixture', name: 'Admin de teste', role: 'ADMIN',
  active: true, organizationId: 'fixture-org', sessionVersion: 'fixture-version'
};
const orderId = '00000000-0000-4000-8000-000000000001';
const missingId = '00000000-0000-4000-8000-000000000002';

async function signIn(t) {
  t.mock.method(authService, 'login', async () => user);
  t.mock.method(authService, 'getSessionContext', async () => user);
  t.mock.method(auditService, 'log', async () => null);
  const api = createApp({ sessionStore: new session.MemoryStore(), checkDatabase: async () => ({ ready: true }) });
  const client = request.agent(api);
  const initial = await client.get('/api/v1/auth/csrf');
  const login = await client.post('/api/v1/auth/login')
    .set('x-csrf-token', initial.body.csrfToken)
    .send({ username: user.username, password: 'fixture' });
  assert.equal(login.status, 200);
  return { client, csrf: login.body.csrfToken };
}

test('Ordens validam entrada, organização, transição e versão antes de gravar', async t => {
  const { client, csrf } = await signIn(t);
  let order = { id: orderId, organizationId: user.organizationId, status: 'PREVISTO', version: 3 };
  let result = 'success';
  const tx = {
    $queryRaw: async (query, organizationId, ip) => {
      if (query.join('').includes('set_config')) {
        assert.equal(organizationId, user.id);
        assert.ok(ip);
        return [];
      }
      assert.equal(organizationId, user.organizationId);
      return [{ id: organizationId }];
    },
    transportOrder: {
      async findFirst({ where }) {
        assert.equal(where.organizationId, user.organizationId);
        return where.id === order.id ? order : null;
      },
      async updateMany({ where, data }) {
        assert.deepEqual(where, { id: order.id, organizationId: order.organizationId, version: order.version });
        assert.deepEqual(data.version, { increment: 1 });
        if (result === 'missing') throw Object.assign(new Error('internal detail'), { code: 'P2025' });
        if (result === 'conflict') return { count: 0 };
        order = { ...order, notes: data.notes, status: data.status, version: order.version + data.version.increment };
        return { count: 1 };
      }
    }
  };
  t.mock.method(prisma, '$transaction', async run => run(tx));
  const update = t.mock.method(tx.transportOrder, 'updateMany');
  const patch = (id, data) => client.patch(`/api/v1/orders/${id}/status`).set('x-csrf-token', csrf).send(data);
  assert.equal((await patch(orderId, { status: 'INVALIDO' })).body.error.code, 'VALIDATION_ERROR');
  assert.equal((await patch(missingId, { status: 'CONFIRMADO' })).status, 404);
  assert.equal((await patch(orderId, { status: 'ENTREGUE' })).status, 400);
  assert.equal(update.mock.callCount(), 0);

  const confirmed = await patch(orderId, { status: 'CONFIRMADO', notes: 'Agendado' });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.body.status, 'CONFIRMADO');
  assert.equal(confirmed.body.version, 4);
  assert.equal(confirmed.body.notes, 'Agendado');
  result = 'conflict';
  assert.equal((await patch(orderId, { status: 'ALOCADO' })).status, 409);
  result = 'missing';
  const missing = await patch(orderId, { status: 'ALOCADO' });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'NOT_FOUND');
  assert.equal(missing.body.error.message, 'Recurso não encontrado.');
});

test('Paginação valida os quatro endpoints e mantém padrões e limites aceitos', async t => {
  const { client } = await signIn(t);
  const endpoints = [
    ['/clients', require('../../src/services/clientService'), 'list'],
    ['/orders', require('../../src/services/orderService'), 'list'],
    ['/trips', require('../../src/services/tripService'), 'list'],
    ['/financial/titles', require('../../src/services/financialService'), 'listTitles']
  ];
  for (const [path, service, method] of endpoints) {
    const list = t.mock.method(service, method, async (organizationId, { page, limit }) => {
      assert.equal(organizationId, user.organizationId);
      return { page, limit };
    });
    for (const query of ['limit=abc', 'page=-1', 'limit=0', 'page=1.5', 'page=1&page=2', 'page=214748365&limit=100']) {
      const response = await client.get(`/api/v1${path}?${query}`);
      assert.equal(response.status, 400);
      assert.equal(response.body.error.code, 'VALIDATION_ERROR');
    }
    assert.equal(list.mock.callCount(), 0);
    assert.deepEqual((await client.get(`/api/v1${path}`)).body, { page: 1, limit: 20 });
    assert.deepEqual((await client.get(`/api/v1${path}?page=2&limit=100`)).body, { page: 2, limit: 100 });
    assert.deepEqual((await client.get(`/api/v1${path}?limit=300`)).body, { page: 1, limit: 100 });
  }
});

test('CRM lista e registra atividades com autor da empresa, inclusive histórico sem autor', async t => {
  const { client, csrf } = await signIn(t);
  const opportunityId = 'fixture-opportunity';
  const actor = { id: user.id, name: user.name, username: user.username };
  t.mock.method(prisma.opportunity, 'findMany', async ({ where, include }) => {
    assert.equal(where.organizationId, user.organizationId);
    assert.deepEqual(include.activities, { orderBy: { createdAt: 'desc' }, take: 15 });
    return [{ id: opportunityId, activities: [{ userId: user.id }, { userId: 'fixture-author-ausente' }, { userId: null }] }];
  });
  t.mock.method(prisma.user, 'findMany', async ({ where, select }) => {
    assert.equal(where.organizationId, user.organizationId);
    assert.ok(where.id.in.includes(actor.id));
    assert.deepEqual(select, { id: true, name: true, username: true });
    return [actor];
  });
  t.mock.method(prisma.opportunity, 'findFirst', async ({ where }) => {
    assert.deepEqual(where, { id: opportunityId, organizationId: user.organizationId });
    return { id: opportunityId };
  });
  t.mock.method(prisma.activity, 'create', async ({ data, include }) => {
    assert.equal(include, undefined);
    assert.deepEqual(data, { opportunityId, userId: actor.id, type: 'NOTE', description: 'Aguardando retorno' });
    return { id: 'fixture-activity', ...data };
  });
  t.mock.method(prisma, '$transaction', async run => run({
    $queryRaw: async () => [],
    activity: prisma.activity
  }));

  const list = await client.get('/api/v1/crm/opportunities');
  assert.equal(list.status, 200);
  assert.deepEqual(list.body[0].activities.map(activity => activity.user), [actor, null, null]);
  const activity = await client.post(`/api/v1/crm/opportunities/${opportunityId}/activities`)
    .set('x-csrf-token', csrf).send({ description: 'Aguardando retorno' });
  assert.equal(activity.status, 201);
  assert.deepEqual(activity.body.user, actor);
});

test('Consultoria e frota rejeitam status, progresso e intervalo inválidos', async t => {
  const { client, csrf } = await signIn(t);
  const consulting = require('../../src/services/consultingService');
  const fleet = require('../../src/services/fleetService');
  const progress = t.mock.method(consulting, 'updateProgress', async (org, id, body) => body);
  const action = t.mock.method(consulting, 'updateActionStatus', async (org, id, body) => body);
  const check = t.mock.method(fleet, 'checkConflicts', async () => ({ hasConflict: false }));
  const path = '/api/v1/consulting';
  const change = (url, body) => client.patch(path + url).set('x-csrf-token', csrf).send(body);
  assert.equal((await change('/projects/fixture/progress', { progress: 101 })).status, 400);
  assert.equal((await change('/projects/fixture/progress', { status: 'UNKNOWN' })).status, 400);
  assert.equal((await change('/actions/fixture', { status: 'UNKNOWN' })).status, 400);
  assert.equal(progress.mock.callCount(), 0);
  assert.equal(action.mock.callCount(), 0);
  assert.deepEqual((await change('/projects/fixture/progress', { progress: 0, status: 'PLANO' })).body, { progress: 0, status: 'PLANO' });

  const availability = '/api/v1/fleet/conflicts';
  const filters = { vehicleId: orderId, driverId: missingId };
  assert.equal((await client.get(availability).query({ ...filters, startAt: '2026-02-30', endAt: '2026-03-03' })).status, 400);
  assert.equal((await client.get(availability).query({ ...filters, startAt: '2026-11-30', endAt: '2026-11-29' })).status, 400);
  assert.equal(check.mock.callCount(), 0);
  assert.equal((await client.get(availability).query({ ...filters, startAt: '2026-11-29T09:00:00-03:00', endAt: '2026-11-30' })).status, 200);
});

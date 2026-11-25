// node --test test-data/   (no dependencies). Runs seed() against an in-memory API Gateway and SQL runner.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { assertLocal, idsTable, SEED_FILE, seed, validateSeed } from './seed.mjs';

const data = () => JSON.parse(readFileSync(SEED_FILE, 'utf8'));

/** The parts of Identity, Sales, Catalog and Repair that seed() uses, with Repair's status rules. */
function fakeStack() {
  const state = { users: [], customers: [], categories: [], products: [], product_variants: [], records: new Map(), requests: 0, posts: [], sql: [] };
  const NEXT = { RECEIVED: ['DIAGNOSING'], DIAGNOSING: ['WAITING_FOR_CUSTOMER_APPROVAL'], WAITING_FOR_CUSTOMER_APPROVAL: ['REPAIRING', 'CANCELLED'], REPAIRING: ['COMPLETED'] };
  const tokenOf = (user) => `token-${user.userId}-${user.roleId}`;
  const caller = (token) => state.users.find((user) => token === `Bearer ${tokenOf(user)}`);
  const api = async (method, path, { token, body, idempotent, allow = [] } = {}) => {
    const who = token ? caller(`Bearer ${token}`) : null;
    const reply = (status, payload) => {
      if (status >= 300 && !allow.includes(status)) throw new Error(`${method} ${path} trả ${status}`);
      return { status, body: payload };
    };
    if (method === 'POST') state.posts.push(path);
    if (path === '/api/v1/identity/auth/register') {
      if (state.users.some((user) => user.username === body.username)) return reply(409, null);
      state.users.push({ userId: state.users.length + 1, roleId: 4, ...body });
      return reply(201, null);
    }
    if (path === '/api/v1/identity/auth/login') {
      const user = state.users.find((row) => row.username === body.username && row.password === body.password);
      return user ? reply(200, { userId: user.userId, roleId: user.roleId, accessToken: tokenOf(user) }) : reply(401, null);
    }
    if (!who) return reply(401, null);
    if (path.startsWith('/api/v1/sales/customers')) {
      if (method === 'GET') return reply(200, state.customers.filter((row) => path.includes(encodeURIComponent(row.phone))));
      const row = { customerId: 100 + state.customers.length, userId: null, ...body };
      state.customers.push(row);
      return reply(201, row);
    }
    const catalog = path.match(/^\/api\/v1\/catalog\/(\w+)$/);
    if (catalog) {
      const [, resource] = catalog;
      if (method === 'GET') return reply(200, state[resource]);
      assert.ok(who.roleId <= 3, 'catalog writes need a staff token');
      const idKey = { categories: 'category_id', products: 'product_id', product_variants: 'variant_id' }[resource];
      const row = { [idKey]: state[resource].length + 1, ...body };
      state[resource].push(row);
      return reply(201, row);
    }
    if (path === '/api/v1/repair/service-requests') {
      assert.ok(idempotent && who.roleId <= 3 && body.created_by === who.userId);
      const requestId = 9100 + ++state.requests;
      const repairId = 7100 + state.requests;
      state.records.set(repairId, { status: 'RECEIVED', technician: null, customerId: body.customer_id });
      return reply(201, { request_id: requestId, items: [{ repair_id: repairId }] });
    }
    const repair = path.match(/^\/api\/v1\/repair\/repair-records\/(\d+)(\/\w+)?$/);
    if (repair) {
      const record = state.records.get(Number(repair[1]));
      if (!record) return reply(404, null);
      if (method === 'GET') return reply(200, { status: record.status });
      assert.ok(idempotent && body.repair_id === Number(repair[1]));
      const to = { '/status': body.status, '/diagnosis': 'WAITING_FOR_CUSTOMER_APPROVAL', '/decision': body.decision === 'APPROVE' ? 'REPAIRING' : 'CANCELLED', '/completion': 'COMPLETED' }[repair[2]];
      if (repair[2] === '/decision') {
        const owner = state.customers.find((row) => row.customerId === record.customerId);
        if (who.roleId !== 4 || owner?.userId !== who.userId || body.customer_id !== record.customerId) return reply(403, null);
      } else {
        if (who.roleId > 3 || body.updated_by !== who.userId) return reply(403, null);
        const takes = record.status === 'RECEIVED' && to === 'DIAGNOSING';
        if (!takes && record.technician !== who.userId) return reply(403, null);
        if (takes) record.technician = who.userId;
      }
      if (!NEXT[record.status]?.includes(to)) return reply(409, null);
      record.status = to;
      return reply(200, { status: to });
    }
    throw new Error(`unexpected ${method} ${path}`);
  };
  const sql = (database, statement) => {
    state.sql.push([database, statement]);
    let match = statement.match(/^UPDATE users SET role_id = (\d+) WHERE user_id = (\d+)$/);
    if (match) state.users.find((user) => user.userId === Number(match[2])).roleId = Number(match[1]);
    match = statement.match(/^UPDATE customers SET user_id = (\d+) WHERE customer_id = (\d+)$/);
    if (match) state.customers.find((row) => row.customerId === Number(match[2])).userId = Number(match[1]);
    return '';
  };
  return { state, api, sql };
}

describe('seed', () => {
  it('validates seed-data.json and names every problem', () => {
    validateSeed(data());
    const broken = data();
    broken.accounts[0].roleId = 9;
    broken.repairs[0].variant = 'none';
    broken.repairs[3].steps[2].as = 'technician';
    broken.customers[0].account = 'technician';
    assert.throws(() => validateSeed(broken), (error) => {
      const all = error.problems.join('\n');
      return ['accounts.technician.roleId', 'repairs.RECEIVED.variant', 'quyết định phải do tài khoản', 'customers.own.account'].every((part) => all.includes(part));
    });
  });

  it('refuses anything but a local stack', () => {
    assertLocal('http://localhost:8100');
    assertLocal('http://127.0.0.1:8100');
    assert.throws(() => assertLocal('https://retailcare.example.com'), /chỉ seed vào stack local/);
  });

  it('creates accounts, data and every scenario through the API; SQL only for roles and the customer link', async () => {
    const stack = fakeStack();
    const ids = await seed(data(), stack);
    assert.deepEqual(Object.fromEntries(Object.entries(ids.repairs).map(([key, repair]) => [key, repair.status])), {
      RECEIVED: 'RECEIVED', DIAGNOSING: 'DIAGNOSING', WAITING: 'WAITING_FOR_CUSTOMER_APPROVAL', REPAIRING: 'REPAIRING',
      COMPLETED: 'COMPLETED', OTHER_TECHNICIAN: 'DIAGNOSING', OTHER_CUSTOMER: 'WAITING_FOR_CUSTOMER_APPROVAL',
    });
    assert.equal(ids.accounts.technician.roleId, 3);
    assert.equal(ids.accounts.customer.roleId, 4);
    // OTHER_TECHNICIAN is held by technician2, so technician cannot act on it.
    assert.equal(stack.state.records.get(ids.repairs.OTHER_TECHNICIAN.repairId).technician, ids.accounts.technician2.userId);
    assert.equal(stack.state.customers.find((row) => row.customerId === ids.customers.own).userId, ids.accounts.customer.userId);
    assert.equal(stack.state.customers.find((row) => row.customerId === ids.customers.other).userId, null);
    assert.deepEqual(stack.state.sql.map(([database, statement]) => `${database}: ${statement.split(' WHERE')[0]}`), [
      'identity-db: UPDATE users SET role_id = 3', 'identity-db: UPDATE users SET role_id = 3',
      'sales-db: UPDATE customers SET user_id = NULL', 'sales-db: UPDATE customers SET user_id = 3',
    ]);
    assert.match(idsTable(ids), /WAITING\s+yêu cầu \d+\s+phiếu \d+\s+WAITING_FOR_CUSTOMER_APPROVAL/);
  });

  it('reuses what exists on the next run, and makes a fresh set of scenarios with --new', async () => {
    const stack = fakeStack();
    const first = await seed(data(), stack);
    stack.state.posts.length = 0;
    const again = await seed(data(), { ...stack, previous: first });
    assert.deepEqual(again.repairs, first.repairs);
    assert.deepEqual(again.customers, first.customers);
    assert.deepEqual(stack.state.posts.filter((path) => !path.includes('/identity/auth/')), []);
    const fresh = await seed(data(), { ...stack, previous: first, fresh: true });
    assert.notEqual(fresh.repairs.WAITING.repairId, first.repairs.WAITING.repairId);
    assert.equal(fresh.repairs.WAITING.status, 'WAITING_FOR_CUSTOMER_APPROVAL');
  });
});

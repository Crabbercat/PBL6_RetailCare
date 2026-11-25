// Seeds the local retailcare stack with the accounts and repair scenarios of seed-data.json, for testing the Repair
// Assistant by hand (docs/chatbot/manual-test-cases.md). Plain Node, no npm install.
//
//   node test-data/seed.mjs          create what is missing, reuse what exists
//   node test-data/seed.mjs --new    also create a fresh set of repair scenarios (tests move records to other states)
//
// Everything that has an API goes through the API Gateway, so the services validate it as usual: registration,
// customers, catalog, service requests and every repair status change (taking a job, diagnosis, the customer's
// decision, completion). Only what no API can do is written with SQL: the STAFF role of the technicians (Identity) and
// the link between a Sales customer and its account. Refuses to run against anything but localhost.
// The ids it ends with are printed and saved to seed-ids.json (git-ignored), which the next run reuses.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const SEED_FILE = join(HERE, 'seed-data.json');
export const IDS_FILE = join(HERE, 'seed-ids.json');
const REPO = resolve(HERE, '..', '..', '..');
const ROLE_IDS = [1, 2, 3, 4];

/* ---------- Seed file ---------- */

const text = (value) => typeof value === 'string' && value.trim() !== '';

/** Every problem of seed-data.json at once; throws when there is any. */
export function validateSeed(data) {
  const problems = [];
  const need = (ok, message) => { if (!ok) problems.push(message); };
  const stack = data?.stack ?? {};
  for (const key of ['apiGatewayUrl', 'composeFile', 'envFile', 'identityDb', 'salesDb']) need(text(stack[key]), `stack.${key}: thiếu`);
  const accounts = new Map((data?.accounts ?? []).map((account) => [account.key, account]));
  need(accounts.size > 0, 'accounts: thiếu');
  for (const [key, account] of accounts) {
    for (const field of ['key', 'label', 'username', 'email', 'password']) need(text(account[field]), `accounts.${key}.${field}: thiếu`);
    need(ROLE_IDS.includes(account.roleId), `accounts.${key}.roleId: phải là 1, 2, 3 hoặc 4`);
  }
  need([...accounts.values()].some((account) => account.roleId !== 4), 'accounts: cần ít nhất một kỹ thuật viên (roleId 1–3)');
  const customers = new Map((data?.customers ?? []).map((customer) => [customer.key, customer]));
  for (const [key, customer] of customers) {
    for (const field of ['fullname', 'phone']) need(text(customer[field]), `customers.${key}.${field}: thiếu`);
    if (customer.account !== null) need(accounts.get(customer.account)?.roleId === 4, `customers.${key}.account: phải là một tài khoản khách hàng (roleId 4) hoặc null`);
  }
  const variants = new Set();
  need(text(data?.catalog?.category?.name), 'catalog.category.name: thiếu');
  for (const product of data?.catalog?.products ?? []) {
    need(text(product.name), 'catalog.products[].name: thiếu');
    for (const variant of product.variants ?? []) {
      need(text(variant.key) && text(variant.sku) && text(variant.name), `catalog.products["${product.name}"].variants: cần key, sku, name`);
      variants.add(variant.key);
    }
  }
  for (const repair of data?.repairs ?? []) {
    const where = `repairs.${repair.key}`;
    need(text(repair.key) && text(repair.description) && text(repair.condition), `${where}: cần key, description, condition`);
    need(customers.has(repair.customer), `${where}.customer: không có khách "${repair.customer}"`);
    need(variants.has(repair.variant), `${where}.variant: không có biến thể "${repair.variant}"`);
    for (const step of repair.steps ?? []) {
      const actor = accounts.get(step.as);
      need(actor !== undefined, `${where}.steps: không có tài khoản "${step.as}"`);
      if (step.decision !== undefined) {
        need(customers.get(repair.customer)?.account === step.as, `${where}.steps: quyết định phải do tài khoản của khách "${repair.customer}" gửi`);
      } else if (actor) {
        need(actor.roleId !== 4, `${where}.steps: "${step.as}" không phải kỹ thuật viên`);
      }
    }
  }
  if (problems.length) throw Object.assign(new Error('seed-data.json không hợp lệ'), { problems });
  return data;
}

/** Only a local stack: this writes test accounts and data straight into its databases. */
export function assertLocal(url) {
  const host = new URL(url).hostname;
  if (!['localhost', '127.0.0.1', '[::1]', '::1'].includes(host)) {
    throw new Error(`chỉ seed vào stack local, không seed vào ${url}`);
  }
}

/* ---------- API and SQL ---------- */

/** JSON calls through the API Gateway; any non-2xx is an error naming the call (except the statuses in `allow`). */
export function createApi(baseUrl, fetchImpl = fetch) {
  return async function call(method, path, { token, body, idempotent = false, allow = [] } = {}) {
    const headers = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (idempotent) headers['Idempotency-Key'] = randomUUID();
    let response;
    try {
      response = await fetchImpl(`${baseUrl.replace(/\/+$/, '')}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch (error) {
      throw new Error(`không gọi được ${baseUrl} (${error.cause?.code ?? error.message}): stack retailcare có đang chạy không?`);
    }
    const raw = await response.text();
    if (!response.ok && !allow.includes(response.status)) {
      throw new Error(`${method} ${path} trả ${response.status}: ${raw.slice(0, 300)}`);
    }
    // Some errors (e.g. Identity's 409) are plain text, not JSON.
    let parsed = raw;
    try { parsed = raw ? JSON.parse(raw) : null; } catch { /* keep the text */ }
    return { status: response.status, body: parsed };
  };
}

export function sqlInt(value) {
  if (!Number.isInteger(value)) throw new Error(`không phải số nguyên: ${value}`);
  return String(value);
}

/** Runs one statement with psql inside a database container of the stack; returns psql's unaligned output. */
export function dockerSql(stack) {
  return (database, statement) => execFileSync('docker', [
    'compose', '--env-file', stack.envFile, '-f', stack.composeFile, 'exec', '-T', database,
    'sh', '-c', 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAq -v ON_ERROR_STOP=1 -c "$0"', statement,
  ], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/* ---------- Seeding ---------- */

/**
 * Creates or reuses everything in `data` and returns the ids. `previous` (seed-ids.json of a former run) lets repair
 * scenarios be reused; `fresh` creates new ones anyway.
 */
export async function seed(data, { api, sql, log = () => {}, previous = null, fresh = false }) {
  const { stack } = data;
  const ids = { accounts: {}, customers: {}, variants: {}, repairs: {} };
  const sessions = {};

  const login = async (account) => (await api('POST', '/api/v1/identity/auth/login',
    { body: { username: account.username, password: account.password } })).body;
  for (const account of data.accounts) {
    const registered = await api('POST', '/api/v1/identity/auth/register',
      { body: { username: account.username, email: account.email, password: account.password }, allow: [409] });
    let session = await login(account);
    if (session.roleId !== account.roleId) {
      // Identity has no API to change a role without an admin: set it directly, then sign in again for a new token.
      sql(stack.identityDb, `UPDATE users SET role_id = ${sqlInt(account.roleId)} WHERE user_id = ${sqlInt(session.userId)}`);
      session = await login(account);
    }
    if (session.roleId !== account.roleId) throw new Error(`${account.username}: role_id vẫn là ${session.roleId}, cần ${account.roleId}`);
    sessions[account.key] = session;
    ids.accounts[account.key] = { username: account.username, userId: session.userId, roleId: session.roleId };
    log(`tài khoản ${account.username}: ${registered.status === 409 ? 'đã có' : 'đã tạo'}, user_id ${session.userId}, role_id ${session.roleId}`);
  }
  const staff = sessions[data.accounts.find((account) => account.roleId !== 4).key];

  for (const customer of data.customers) {
    const found = (await api('GET', `/api/v1/sales/customers?keyword=${encodeURIComponent(customer.phone)}&size=100`, { token: staff.accessToken }))
      .body.find((row) => row.phone === customer.phone);
    const row = found ?? (await api('POST', '/api/v1/sales/customers', {
      token: staff.accessToken, body: { fullname: customer.fullname, phone: customer.phone, email: customer.email, address: customer.address },
    })).body;
    if (customer.account !== null) {
      // Sales cannot link a customer to an account through its API.
      const userId = sqlInt(sessions[customer.account].userId);
      sql(stack.salesDb, `UPDATE customers SET user_id = NULL WHERE user_id = ${userId} AND customer_id <> ${sqlInt(row.customerId)}`);
      sql(stack.salesDb, `UPDATE customers SET user_id = ${userId} WHERE customer_id = ${sqlInt(row.customerId)}`);
    }
    ids.customers[customer.key] = row.customerId;
    const owner = data.accounts.find((account) => account.key === customer.account);
    log(`khách ${customer.fullname}: ${found ? 'đã có' : 'đã tạo'}, customer_id ${row.customerId}${owner ? `, gắn với ${owner.username}` : ''}`);
  }

  const catalog = async (resource, match, values) => {
    const rows = (await api('GET', `/api/v1/catalog/${resource}`, { token: staff.accessToken })).body;
    return rows.find(match) ?? (await api('POST', `/api/v1/catalog/${resource}`, { token: staff.accessToken, body: values })).body;
  };
  const { category } = data.catalog;
  const categoryRow = await catalog('categories', (row) => row.name === category.name, { name: category.name, description: category.description });
  for (const product of data.catalog.products) {
    const productRow = await catalog('products', (row) => row.name === product.name,
      { category_id: categoryRow.category_id, name: product.name, brand: product.brand, description: product.description });
    for (const variant of product.variants) {
      const variantRow = await catalog('product_variants', (row) => String(row.sku).toLowerCase() === variant.sku.toLowerCase(),
        { product_id: productRow.product_id, sku: variant.sku, name: variant.name });
      ids.variants[variant.key] = variantRow.variant_id;
    }
  }
  log(`catalog: ${Object.keys(ids.variants).length} biến thể (${Object.entries(ids.variants).map(([key, id]) => `${key} #${id}`).join(', ')})`);

  const repairApi = (path) => `/api/v1/repair${path}`;
  const record = async (repairId) => (await api('GET', repairApi(`/repair-records/${repairId}`), { token: staff.accessToken, allow: [404] }));
  for (const repair of data.repairs) {
    const known = !fresh && previous?.repairs?.[repair.key];
    if (known) {
      const current = await record(known.repairId);
      if (current.status === 200) {
        ids.repairs[repair.key] = { ...known, status: current.body.status };
        log(`kịch bản ${repair.key}: đã có, phiếu ${known.repairId} (${current.body.status})`);
        continue;
      }
    }
    const created = (await api('POST', repairApi('/service-requests'), {
      token: staff.accessToken, idempotent: true,
      body: {
        created_by: staff.userId, customer_id: ids.customers[repair.customer], description: repair.description,
        items: [{ variant_id: ids.variants[repair.variant], condition: repair.condition }],
      },
    })).body;
    const repairId = created.items[0].repair_id;
    for (const step of repair.steps) {
      const actor = sessions[step.as];
      const write = (method, path, body) => api(method, repairApi(path), { token: actor.accessToken, idempotent: true, body: { repair_id: repairId, ...body } });
      if (step.take) await write('PATCH', `/repair-records/${repairId}/status`, { updated_by: actor.userId, status: 'DIAGNOSING' });
      if (step.diagnosis) await write('PUT', `/repair-records/${repairId}/diagnosis`, { updated_by: actor.userId, ...step.diagnosis });
      if (step.decision) await write('POST', `/repair-records/${repairId}/decision`, { customer_id: ids.customers[repair.customer], decision: step.decision });
      if (step.completion) await write('PUT', `/repair-records/${repairId}/completion`, { updated_by: actor.userId, repair_result: step.completion });
    }
    const status = (await record(repairId)).body.status;
    ids.repairs[repair.key] = { requestId: created.request_id, repairId, status };
    log(`kịch bản ${repair.key}: đã tạo yêu cầu ${created.request_id}, phiếu ${repairId} (${status})`);
  }
  return ids;
}

/** The ids as the table the test cases refer to. */
export function idsTable(ids) {
  const lines = ['', 'Mã dùng khi test (docs/chatbot/manual-test-cases.md):', ''];
  for (const [key, account] of Object.entries(ids.accounts)) lines.push(`  ${key.padEnd(18)} ${account.username} (user_id ${account.userId})`);
  for (const [key, id] of Object.entries(ids.customers)) lines.push(`  khách ${key.padEnd(12)} customer_id ${id}`);
  for (const [key, repair] of Object.entries(ids.repairs)) {
    lines.push(`  ${key.padEnd(18)} yêu cầu ${String(repair.requestId).padEnd(6)} phiếu ${String(repair.repairId).padEnd(6)} ${repair.status}`);
  }
  return lines.join('\n');
}

async function main(args) {
  const data = validateSeed(JSON.parse(readFileSync(SEED_FILE, 'utf8')));
  assertLocal(data.stack.apiGatewayUrl);
  const previous = existsSync(IDS_FILE) ? JSON.parse(readFileSync(IDS_FILE, 'utf8')) : null;
  const ids = await seed(data, {
    api: createApi(data.stack.apiGatewayUrl), sql: dockerSql(data.stack), log: (line) => console.log(`✔ ${line}`),
    previous, fresh: args.includes('--new'),
  });
  writeFileSync(IDS_FILE, `${JSON.stringify(ids, null, 2)}\n`);
  console.log(idsTable(ids));
  console.log(`\nĐã lưu ${IDS_FILE}.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    const lines = [error.message, ...(error.problems ?? []).map((problem) => `  • ${problem}`)];
    if (error.stderr) lines.push(String(error.stderr).trim());
    process.stderr.write(`\x1b[1;31m✖ ${lines.join('\n')}\x1b[0m\n`);
    process.exit(1);
  });
}

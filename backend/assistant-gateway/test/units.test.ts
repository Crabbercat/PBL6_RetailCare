import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { verifyAccessToken } from '../src/auth.js';
import { loadConfig, originAllowed } from '../src/config.js';
import { ConfigError, formatConfigError } from '../src/configError.js';
import { docsFor, loadKnowledgeBase } from '../src/kb.js';
import { PromptBuilder } from '../src/prompt.js';
import { RateLimiter } from '../src/rateLimit.js';
import { InteractionStore } from '../src/store.js';
import { loadToolContract, toOllamaTool, toolsFor } from '../src/tools.js';
import { accessToken, CONTRACT_PATH, fileConfig, SECRET, signToken, userConfig } from './helpers.js';

const KB_DIR = join(import.meta.dirname, '..', 'kb');
const PROMPTS_DIR = join(import.meta.dirname, '..', 'prompts');

describe('verifyAccessToken', () => {
  it('accepts a valid access token', () => {
    expect(verifyAccessToken(accessToken(7, 3), SECRET)).toEqual({ userId: 7, roleId: 3 });
  });

  it.each([
    ['wrong secret', signToken({ sub: '7', role_id: 3, type: 'access', exp: 9e9 }, 'other')],
    ['refresh token', signToken({ sub: '7', role_id: 3, type: 'refresh', exp: 9e9 })],
    ['expired', accessToken(7, 3, -1)],
    ['alg none', signToken({ sub: '7', role_id: 3, type: 'access', exp: 9e9 }, SECRET, 'none')],
    ['garbage', 'a.b.c'],
    ['not a jwt', 'abc'],
  ])('rejects %s', (_name, token) => {
    expect(verifyAccessToken(token, SECRET)).toBeNull();
  });
});

describe('knowledge base', () => {
  it('skips EMPTY files and filters by audience', () => {
    const kb = loadKnowledgeBase(KB_DIR);
    const paths = kb.docs.map((doc) => doc.path).sort();
    expect(paths).toEqual(['process/error-codes.md', 'process/status-transitions.md', 'process/use-cases.md']);
    expect(docsFor(kb, 'CUSTOMER')).toHaveLength(3);
  });

  it('refuses KB files without title, audience or status instead of guessing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kb-'));
    writeFileSync(join(dir, 'a.md'), '---\ntitle: A\nstatus: PUBLISHED\n---\nTài liệu nội bộ\n');
    expect(() => loadKnowledgeBase(dir)).toThrow('"audience" phải là');
  });

  it('publishes a file by changing its status, without code changes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kb-'));
    writeFileSync(join(dir, 'a.md'), '---\ntitle: A\naudience: TECHNICIAN\nstatus: EMPTY\n---\nNội dung\n');
    expect(loadKnowledgeBase(dir).docs).toHaveLength(0);
    writeFileSync(join(dir, 'a.md'), '---\ntitle: A\naudience: TECHNICIAN\nstatus: PUBLISHED\n---\nNội dung\n');
    const kb = loadKnowledgeBase(dir);
    expect(docsFor(kb, 'TECHNICIAN')).toHaveLength(1);
    expect(docsFor(kb, 'CUSTOMER')).toHaveLength(0);
  });
});

describe('PromptBuilder', () => {
  const builder = new PromptBuilder(PROMPTS_DIR, 'v1', loadKnowledgeBase(KB_DIR), 3500);

  it('builds a stable role-specific prompt with the KB', () => {
    const technician = builder.build('TECHNICIAN', 'MVP');
    expect(technician).toContain('Kỹ thuật viên');
    expect(technician).toContain('Chờ khách hàng xác nhận');
    expect(builder.build('TECHNICIAN', 'MVP')).toBe(technician);
    expect(builder.build('CUSTOMER', 'MVP')).toContain('Khách hàng');
  });

  it('describes the tool rules of each level', () => {
    expect(builder.build('CUSTOMER', 'MVP')).toContain('KHÔNG có công cụ');
    expect(builder.build('CUSTOMER', 'GOAL')).toContain('thẻ xác nhận');
  });
});

describe('tool contract', () => {
  const contract = loadToolContract(CONTRACT_PATH);
  const names = (role: 'TECHNICIAN' | 'CUSTOMER', level: 'OFF' | 'MVP' | 'GOAL_R' | 'GOAL') =>
    toolsFor(contract, role, level).map((tool) => tool.name);

  it('offers no tools at MVP, reads at GOAL_R, all role tools at GOAL', () => {
    expect(names('TECHNICIAN', 'MVP')).toEqual([]);
    expect(names('TECHNICIAN', 'OFF')).toEqual([]);
    expect(names('CUSTOMER', 'GOAL_R')).not.toContain('submit_customer_decision');
    expect(new Set(names('TECHNICIAN', 'GOAL_R'))).toEqual(new Set(['list_service_requests', 'get_service_request',
      'get_repair_record', 'get_repair_history', 'search_customers', 'search_product_variants']));
    expect(names('CUSTOMER', 'GOAL')).not.toContain('search_customers');
    expect(names('TECHNICIAN', 'GOAL')).toHaveLength(10);
    expect(names('CUSTOMER', 'GOAL')).toHaveLength(4);
  });

  it('describes every tool with an object JSON Schema and no identity fields', () => {
    for (const tool of contract) {
      const properties = Object.keys((tool.parameters as { properties?: object }).properties ?? {});
      expect(tool.parameters.type, tool.name).toBe('object');
      for (const identity of ['created_by', 'updated_by']) expect(properties, tool.name).not.toContain(identity);
    }
    // A customer's own customer_id comes from the session; only the technician's create request names a customer.
    const customerTools = contract.filter((tool) => tool.roles.includes('CUSTOMER'));
    for (const tool of customerTools) expect(Object.keys((tool.parameters as { properties?: object }).properties ?? {}), tool.name).not.toContain('customer_id');
  });

  it('turns a tool into the Ollama format', () => {
    const [first] = contract;
    expect(toOllamaTool(first)).toEqual({ type: 'function', function: { name: first.name, description: first.description, parameters: first.parameters } });
  });

  it('reports every problem of a broken contract at once', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'contract-')), 'tools.json');
    writeFileSync(file, JSON.stringify({ tools: [
      { name: 'get_x', kind: 'read', roles: ['CUSTOMER'], description: 'd', parameters: { type: 'object' } },
      { name: 'get_x', kind: 'delete', roles: ['ADMIN'], description: '', parameters: { type: 'string' }, extra: 1 },
    ] }));
    try {
      loadToolContract(file);
      throw new Error('expected a ConfigError');
    } catch (error) {
      expect((error as ConfigError).problems.map((problem) => problem.replace(`${file}: `, ''))).toEqual([
        'tools[1] (get_x): khóa lạ "extra"',
        'tools[1] (get_x): trùng tên',
        'tools[1] (get_x): "kind" phải là read hoặc write',
        'tools[1] (get_x): "roles" phải là mảng khác rỗng gồm TECHNICIAN, CUSTOMER',
        'tools[1] (get_x): "description" phải là chuỗi không rỗng',
        'tools[1] (get_x): "parameters" phải là JSON Schema có "type": "object"',
      ]);
    }
    writeFileSync(file, '[]');
    expect(() => loadToolContract(file)).toThrow('phải là { "tools": [...] }');
  });
});

describe('config', () => {
  const SECRETS = { JWT_SECRET: 'x', LOG_HASH_SECRET: 'x' };
  const load = (env: Record<string, string>, file: unknown, user: unknown = userConfig()) => loadConfig(env, file, user);

  it('loads the committed config.json, the endpoint from the user config and only secrets from env', () => {
    const config = load(SECRETS, fileConfig());
    expect(config.llm).toEqual({ baseUrl: 'http://localhost:11434', model: 'qwen3:4b-instruct' });
    expect(config.featureLevel).toEqual({ TECHNICIAN: 'GOAL', CUSTOMER: 'GOAL' });
    expect(config.think).toBeUndefined();
    expect(config.fallbackLlm).toBeUndefined();
    const remote = load(SECRETS, fileConfig(), { llm: { baseUrl: 'https://x.modal.run/', apiKey: 'k' } });
    expect(remote.llm).toEqual({ baseUrl: 'https://x.modal.run', model: 'qwen3:4b-instruct', apiKey: 'k' });
  });

  it('lets LLM_BASE_URL / LLM_API_KEY override the user config', () => {
    const config = load({ ...SECRETS, LLM_BASE_URL: 'https://m/', LLM_API_KEY: 'k' }, fileConfig());
    expect(config.llm).toMatchObject({ baseUrl: 'https://m', apiKey: 'k' });
    const blank = load({ ...SECRETS, LLM_BASE_URL: '', LLM_API_KEY: ' ' }, fileConfig());
    expect(blank.llm).toEqual({ baseUrl: 'http://localhost:11434', model: 'qwen3:4b-instruct' });
  });

  it('keeps the endpoint out of the repo config.json and checks the user config', () => {
    expect(() => load(SECRETS, { ...fileConfig(), llm: { baseUrl: 'http://x', model: 'm' } })).toThrow('khóa lạ "llm.baseUrl"');
    try {
      load(SECRETS, fileConfig(), { llm: { baseUrl: '', key: 'k' }, extra: 1 });
      throw new Error('expected a ConfigError');
    } catch (error) {
      expect((error as ConfigError).problems).toEqual([
        '~/.config/retail-care/assistant-gateway/config.json: khóa lạ "extra"',
        '~/.config/retail-care/assistant-gateway/config.json: khóa lạ "llm.key"',
        '~/.config/retail-care/assistant-gateway/config.json: "llm.baseUrl" phải là chuỗi không rỗng',
        '~/.config/retail-care/assistant-gateway/config.json: thiếu "llm.apiKey" (chuỗi, hoặc null khi không cần khoá)',
      ]);
    }
    expect(() => load(SECRETS, fileConfig(), [])).toThrow('assistant-gateway/config.json phải là object');
  });

  it('requires secrets and rejects invalid or unknown settings', () => {
    expect(() => load({ LOG_HASH_SECRET: 'x' }, fileConfig())).toThrow('JWT_SECRET');
    expect(() => load(SECRETS, { ...fileConfig(), featureLevel: { TECHNICIAN: 'MAX', CUSTOMER: 'MVP' } })).toThrow('featureLevel.TECHNICIAN');
    expect(() => load(SECRETS, { ...fileConfig(), numCtx: '8192' })).toThrow('numCtx');
    expect(() => load(SECRETS, { ...fileConfig(), chatModel: 'x' })).toThrow('khóa lạ "chatModel"');
    const { maxBodyBytes: _omitted, ...missing } = fileConfig();
    expect(() => load(SECRETS, missing)).toThrow('maxBodyBytes');
  });

  it('lists every problem at once, so one run shows all of them', () => {
    const { health: _health, port: _port, ...broken } = fileConfig();
    try {
      load({}, { ...broken, numCtx: 'x' });
      throw new Error('expected a ConfigError');
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as ConfigError).problems).toEqual(expect.arrayContaining([
        'config.json: thiếu "health"', 'config.json: thiếu "port"', 'config.json: "numCtx" phải là số nguyên ≥ 0',
        '.env: thiếu JWT_SECRET', '.env: thiếu LOG_HASH_SECRET']));
    }
  });

  it('formats configuration errors as a box that stands out', () => {
    const box = formatConfigError('KHÔNG KHỞI ĐỘNG ĐƯỢC', ['.env: thiếu JWT_SECRET'], 'Sửa rồi chạy lại.', false);
    const lines = box.split('\n');
    expect(lines[0]).toMatch(/^┏━+┓$/);
    expect(lines.at(-1)).toMatch(/^┗━+┛$/);
    expect(new Set(lines.map((line) => [...line].length)).size).toBe(1);
    expect(box).toContain('• .env: thiếu JWT_SECRET');
    expect(formatConfigError('X', ['y'], 'z', true)).toMatch(/^\x1b\[1;31m/);
  });

  it('lets an env var override any config.json key, named after its path', () => {
    const config = load({
      ...SECRETS, PORT: '9000', LLM_MODEL: 'qwen3:8b', THINK: 'false', FEATURE_LEVEL_CUSTOMER: 'MVP',
      RAG_MIN_SCORE: '0.6', CORS_ORIGINS: 'https://a.example, https://b.example',
      FALLBACK_LLM: '{"baseUrl":"http://cpu:11434","model":"qwen3:1.7b"}',
    }, fileConfig());
    expect(config.port).toBe(9000);
    expect(config.llm.model).toBe('qwen3:8b');
    expect(config.think).toBe(false);
    expect(config.featureLevel).toEqual({ TECHNICIAN: 'GOAL', CUSTOMER: 'MVP' });
    expect(config.rag.minScore).toBe(0.6);
    expect(config.corsOrigins).toEqual(['https://a.example', 'https://b.example']);
    expect(config.fallbackLlm).toEqual({ baseUrl: 'http://cpu:11434', model: 'qwen3:1.7b' });
  });

  it('accepts a key missing from config.json when its env var is set, and rejects bad env values', () => {
    const { numCtx: _numCtx, ...rest } = fileConfig();
    expect(load({ ...SECRETS, NUM_CTX: '4096' }, rest).numCtx).toBe(4096);
    expect(() => load({ ...SECRETS, NUM_CTX: 'nhiều' }, fileConfig())).toThrow('"numCtx" phải là số nguyên ≥ 0');
    expect(() => load({ ...SECRETS, FALLBACK_LLM: '{oops' }, fileConfig())).toThrow('FALLBACK_LLM: không phải JSON hợp lệ');
  });

  it('matches CORS origin patterns', () => {
    expect(originAllowed('http://localhost:5174', ['http://localhost:*'])).toBe(true);
    expect(originAllowed('http://evil.com', ['http://localhost:*'])).toBe(false);
    expect(originAllowed('http://localhost.evil.com:1', ['http://localhost:*'])).toBe(false);
  });
});

describe('RateLimiter', () => {
  it('limits per key in a sliding minute', () => {
    let now = 0;
    const limiter = new RateLimiter(2, () => now);
    expect([limiter.allow('a'), limiter.allow('a'), limiter.allow('a'), limiter.allow('b')]).toEqual([true, true, false, true]);
    now = 61_000;
    expect(limiter.allow('a')).toBe(true);
  });
});

describe('InteractionStore', () => {
  it('hashes user ids, persists consent and purges expired logs', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'store-'));
    const store = new InteractionStore(dir, 'secret', 180, () => new Date('2026-11-15T00:00:00Z'));
    const ref = store.userRef(7);
    expect(ref).toMatch(/^[0-9a-f]{32}$/);
    expect(ref).not.toBe(store.userRef(8));
    expect(store.getConsent(ref)).toBeNull();
    store.setConsent(ref, true, '1');
    expect(new InteractionStore(dir, 'secret', 180).getConsent(ref)).toBe(true);
    writeFileSync(join(dir, 'llm_calls-2026-01-01.jsonl'), '{}\n');
    writeFileSync(join(dir, 'llm_calls-2026-11-01.jsonl'), '{}\n');
    expect(await store.purgeExpired()).toBe(1);
    expect(readdirSync(dir).sort()).toEqual(['consent.json', 'llm_calls-2026-11-01.jsonl']);
  });
});

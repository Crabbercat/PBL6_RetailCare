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
import { allowedToolNames, filterTools } from '../src/tools.js';
import { accessToken, fileConfig, SECRET, signToken } from './helpers.js';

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

describe('tools filter', () => {
  const tool = (name: string) => ({ type: 'function', function: { name, description: 'd', parameters: {} } });

  it('offers no tools at MVP, reads at GOAL_R, all role tools at GOAL', () => {
    expect(allowedToolNames('TECHNICIAN', 'MVP').size).toBe(0);
    expect([...allowedToolNames('CUSTOMER', 'GOAL_R')]).not.toContain('submit_customer_decision');
    expect(allowedToolNames('TECHNICIAN', 'GOAL_R')).toEqual(new Set(['list_service_requests', 'get_service_request',
      'get_repair_record', 'get_repair_history', 'search_customers', 'search_product_variants']));
    expect([...allowedToolNames('CUSTOMER', 'GOAL')]).not.toContain('search_customers');
    expect(allowedToolNames('TECHNICIAN', 'GOAL').size).toBe(10);
    expect(allowedToolNames('CUSTOMER', 'GOAL').size).toBe(4);
  });

  it('drops tools of other roles and malformed entries', () => {
    const tools = [tool('get_repair_record'), tool('record_diagnosis'), { type: 'function' }, 'x'];
    expect(filterTools(tools, allowedToolNames('CUSTOMER', 'GOAL')).map((t) => t.function.name)).toEqual(['get_repair_record']);
  });
});

describe('config', () => {
  const SECRETS = { JWT_SECRET: 'x', LOG_HASH_SECRET: 'x' };

  it('loads the committed config.json and takes only secrets from env', () => {
    const config = loadConfig({ ...SECRETS, LLM_API_KEY: 'k' }, fileConfig());
    expect(config.llm).toEqual({ baseUrl: 'http://localhost:11434', model: 'qwen3:4b-instruct', apiKey: 'k' });
    expect(config.featureLevel).toEqual({ TECHNICIAN: 'GOAL', CUSTOMER: 'GOAL' });
    expect(config.think).toBeUndefined();
    expect(config.fallbackLlm).toBeUndefined();
  });

  it('lets LLM_BASE_URL override llm.baseUrl', () => {
    expect(loadConfig({ ...SECRETS, LLM_BASE_URL: 'https://m/' }, fileConfig()).llm.baseUrl).toBe('https://m');
  });

  it('requires secrets and rejects invalid or unknown settings', () => {
    expect(() => loadConfig({ LOG_HASH_SECRET: 'x' }, fileConfig())).toThrow('JWT_SECRET');
    expect(() => loadConfig(SECRETS, { ...fileConfig(), featureLevel: { TECHNICIAN: 'MAX', CUSTOMER: 'MVP' } })).toThrow('featureLevel.TECHNICIAN');
    expect(() => loadConfig(SECRETS, { ...fileConfig(), numCtx: '8192' })).toThrow('numCtx');
    expect(() => loadConfig(SECRETS, { ...fileConfig(), chatModel: 'x' })).toThrow('khóa lạ "chatModel"');
    const { maxBodyBytes: _omitted, ...missing } = fileConfig();
    expect(() => loadConfig(SECRETS, missing)).toThrow('maxBodyBytes');
  });

  it('lists every problem at once, so one run shows all of them', () => {
    const { health: _health, port: _port, ...broken } = fileConfig();
    try {
      loadConfig({}, { ...broken, numCtx: 'x' });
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
    const config = loadConfig({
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
    expect(loadConfig({ ...SECRETS, NUM_CTX: '4096' }, rest).numCtx).toBe(4096);
    expect(() => loadConfig({ ...SECRETS, NUM_CTX: 'nhiều' }, fileConfig())).toThrow('"numCtx" phải là số nguyên ≥ 0');
    expect(() => loadConfig({ ...SECRETS, FALLBACK_LLM: '{oops' }, fileConfig())).toThrow('FALLBACK_LLM: không phải JSON hợp lệ');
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

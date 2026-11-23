import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';
import { chatModel, check, normalizeUrl, USER_CONFIG_FILE, writeUserConfig } from '../scripts/llm-target.mjs';
import { fileConfig } from './helpers.ts';

describe('llm-target', () => {
  it('normalizes what the providers print', () => {
    expect(normalizeUrl(' https://abc.trycloudflare.com/v1/ ')).toBe('https://abc.trycloudflare.com');
    expect(normalizeUrl('http://localhost:11434/')).toBe('http://localhost:11434');
    expect(() => normalizeUrl('abc')).toThrow('URL không hợp lệ');
    expect(() => normalizeUrl('ftp://x')).toThrow('http://');
    expect(() => normalizeUrl(undefined)).toThrow('URL không hợp lệ');
  });

  it('writes the user config where the Gateway reads it, owner-only, in a shape the Gateway accepts', () => {
    expect(USER_CONFIG_FILE).toMatch(/[/\\]\.config[/\\]retail-care[/\\]assistant-gateway[/\\]config\.json$/);
    const path = join(mkdtempSync(join(tmpdir(), 'llm-target-')), 'nested', 'config.json');
    const secrets = { JWT_SECRET: 'x', LOG_HASH_SECRET: 'x' };

    writeUserConfig(path, 'https://x.modal.run', 'sk-1');
    expect(statSync(path).mode & 0o777).toBe(0o600);
    const remote = JSON.parse(readFileSync(path, 'utf8'));
    expect(remote).toEqual({ llm: { baseUrl: 'https://x.modal.run', apiKey: 'sk-1' } });
    expect(loadConfig(secrets, fileConfig(), remote).llm).toMatchObject({ baseUrl: 'https://x.modal.run', apiKey: 'sk-1' });

    writeUserConfig(path, 'http://localhost:11434', '');
    const local = JSON.parse(readFileSync(path, 'utf8'));
    expect(local).toEqual({ llm: { baseUrl: 'http://localhost:11434', apiKey: null } });
    expect(loadConfig(secrets, fileConfig(), local).llm.apiKey).toBeUndefined();
  });

  it('reads the model from config.json, LLM_MODEL overrides it, missing is an error', () => {
    expect(chatModel({ llm: { model: 'qwen3:4b-instruct' } }, {})).toBe('qwen3:4b-instruct');
    expect(chatModel({ llm: { model: 'a' } }, { LLM_MODEL: 'b' })).toBe('b');
    expect(() => chatModel({ llm: {} }, {})).toThrow('config.json: thiếu "llm.model"');
  });

  describe('check', () => {
    let server;
    let url;
    beforeAll(async () => {
      server = createServer((req, res) => {
        if (req.headers.authorization !== 'Bearer good') return res.writeHead(401).end();
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ models: [{ name: 'qwen3:4b-instruct' }, { name: 'bge-m3:latest' }] }));
      });
      await new Promise((done) => server.listen(0, '127.0.0.1', done));
      url = `http://127.0.0.1:${server.address().port}`;
    });
    afterAll(() => server.close());

    it('passes with the right key and model', async () => {
      await expect(check(url, 'good', 'qwen3:4b-instruct')).resolves.toBeUndefined();
      await expect(check(url, 'good', 'bge-m3')).resolves.toBeUndefined();
    });
    it('names the problem otherwise', async () => {
      await expect(check(url, 'bad', 'qwen3:4b-instruct')).rejects.toThrow('API key sai (401)');
      await expect(check(url, 'good', 'qwen3:8b')).rejects.toThrow('chưa có model qwen3:8b (đang có: qwen3:4b-instruct, bge-m3:latest)');
      await expect(check('http://127.0.0.1:1', 'good', 'x')).rejects.toThrow('không kết nối được');
    });
  });
});

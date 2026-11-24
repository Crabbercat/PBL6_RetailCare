// node --test scripts/   (no dependencies). That the Gateway accepts the written file is checked by
// internal/gateway/llmtarget_test.go, which runs this script.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { chatModel, check, normalizeUrl, USER_CONFIG_FILE, writeUserConfig } from './llm-target.mjs';

describe('llm-target', () => {
  it('normalizes what the providers print', () => {
    assert.equal(normalizeUrl(' https://abc.trycloudflare.com/v1/ '), 'https://abc.trycloudflare.com');
    assert.equal(normalizeUrl('http://localhost:11434/'), 'http://localhost:11434');
    assert.throws(() => normalizeUrl('abc'), /URL không hợp lệ/);
    assert.throws(() => normalizeUrl('ftp://x'), /http:\/\//);
    assert.throws(() => normalizeUrl(undefined), /URL không hợp lệ/);
  });

  it('writes the user config where the Gateway reads it, owner-only', () => {
    assert.match(USER_CONFIG_FILE, /[/\\]\.config[/\\]retail-care[/\\]assistant-gateway[/\\]config\.json$/);
    const path = join(mkdtempSync(join(tmpdir(), 'llm-target-')), 'nested', 'config.json');
    writeUserConfig(path, 'https://x.modal.run', 'sk-1');
    assert.equal(statSync(path).mode & 0o777, 0o600);
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), { llm: { baseUrl: 'https://x.modal.run', apiKey: 'sk-1' } });
    writeUserConfig(path, 'http://localhost:11434', '');
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), { llm: { baseUrl: 'http://localhost:11434', apiKey: null } });
  });

  it('reads the model from config.json, LLM_MODEL overrides it, missing is an error', () => {
    assert.equal(chatModel({ llm: { model: 'qwen3:4b-instruct' } }, {}), 'qwen3:4b-instruct');
    assert.equal(chatModel({ llm: { model: 'a' } }, { LLM_MODEL: 'b' }), 'b');
    assert.throws(() => chatModel({ llm: {} }, {}), /config\.json: thiếu "llm\.model"/);
  });

  describe('check', () => {
    let server;
    let url;
    before(async () => {
      server = createServer((req, res) => {
        if (req.headers.authorization !== 'Bearer good') return res.writeHead(401).end();
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ models: [{ name: 'qwen3:4b-instruct' }, { name: 'bge-m3:latest' }] }));
      });
      await new Promise((done) => server.listen(0, '127.0.0.1', done));
      url = `http://127.0.0.1:${server.address().port}`;
    });
    after(() => server.close());

    it('passes with the right key and model', async () => {
      await check(url, 'good', 'qwen3:4b-instruct');
      await check(url, 'good', 'bge-m3');
    });
    it('names the problem otherwise', async () => {
      await assert.rejects(check(url, 'bad', 'qwen3:4b-instruct'), /API key sai \(401\)/);
      await assert.rejects(check(url, 'good', 'qwen3:8b'), /chưa có model qwen3:8b \(đang có: qwen3:4b-instruct, bge-m3:latest\)/);
      await assert.rejects(check('http://127.0.0.1:1', 'good', 'x'), /không kết nối được/);
    });
  });
});

// node --test scripts/   (no dependencies). That the Gateway accepts the written file is checked by
// internal/gateway/llmtarget_test.go, which runs this script.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, it } from 'node:test';
import { check, llmApiFile, modelName, normalizeUrl, testUrl, writeLlmApiFile } from './llm-target.mjs';

describe('llm-target', () => {
  it('normalizes what the providers print', () => {
    assert.equal(normalizeUrl(' https://abc.trycloudflare.com/v1/ '), 'https://abc.trycloudflare.com');
    assert.equal(normalizeUrl('http://localhost:11434/'), 'http://localhost:11434');
    assert.throws(() => normalizeUrl('abc'), /URL không hợp lệ/);
    assert.throws(() => normalizeUrl('ftp://x'), /http:\/\//);
    assert.throws(() => normalizeUrl(undefined), /URL không hợp lệ/);
  });

  it('writes the file the Gateway reads (llmApiFile, LLM_API_FILE overrides), owner-only, no temp file left', () => {
    const gatewayDir = join(dirname(fileURLToPath(import.meta.url)), '..');
    assert.equal(llmApiFile({}), join(gatewayDir, 'llm-api', 'config.json'));
    assert.equal(llmApiFile({ LLM_API_FILE: '/tmp/x.json' }), '/tmp/x.json');
    const dir = mkdtempSync(join(tmpdir(), 'llm-target-'));
    const path = join(dir, 'nested', 'config.json');
    writeLlmApiFile(path, 'https://x.modal.run', 'sk-1', 'qwen3:4b-instruct');
    assert.deepEqual(readdirSync(join(dir, 'nested')), ['config.json']);
    assert.equal(statSync(path).mode & 0o777, 0o600);
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), { llm: { baseUrl: 'https://x.modal.run', apiKey: 'sk-1', model: 'qwen3:4b-instruct' } });
    writeLlmApiFile(path, 'http://localhost:11434', '', 'qwen2.5:7b');
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), { llm: { baseUrl: 'http://localhost:11434', apiKey: null, model: 'qwen2.5:7b' } });
  });

  it('tests a host.docker.internal URL through localhost', () => {
    assert.equal(testUrl('http://host.docker.internal:11434'), 'http://localhost:11434');
    assert.equal(testUrl('https://x.modal.run'), 'https://x.modal.run');
  });

  it('takes the model name as given, blank is an error', () => {
    assert.equal(modelName(' qwen3:4b-instruct '), 'qwen3:4b-instruct');
    assert.throws(() => modelName(''), /thiếu tên model/);
    assert.throws(() => modelName(undefined), /thiếu tên model/);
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

    // connect-llm.sh asks model, URL, key (in that order), tests, and writes only when the test passes. Async spawn:
    // the fake server above runs in this process.
    const connect = (answers) => new Promise((done) => {
      const file = join(mkdtempSync(join(tmpdir(), 'connect-llm-')), 'llm-api', 'config.json');
      const child = spawn('bash', [join(dirname(fileURLToPath(import.meta.url)), 'connect-llm.sh')], { env: { ...process.env, LLM_API_FILE: file } });
      let stderr = '';
      child.stderr.on('data', (chunk) => { stderr += chunk; });
      child.on('close', (status) => done({ status, stderr, file }));
      child.stdin.end(`${answers.join('\n')}\n`);
    });
    it('connect-llm.sh writes the user config when the test passes', { skip: process.platform === 'win32' }, async () => {
      const run = await connect(['qwen3:4b-instruct', `${url}/v1`, 'good']);
      assert.equal(run.status, 0, run.stderr);
      assert.deepEqual(JSON.parse(readFileSync(run.file, 'utf8')), { llm: { baseUrl: url, apiKey: 'good', model: 'qwen3:4b-instruct' } });
      // For a Gateway in Docker: tested through localhost, saved as typed.
      const docker = url.replace('127.0.0.1', 'host.docker.internal');
      const inDocker = await connect(['qwen3:4b-instruct', docker, 'good']);
      assert.equal(inDocker.status, 0, inDocker.stderr);
      assert.equal(JSON.parse(readFileSync(inDocker.file, 'utf8')).llm.baseUrl, docker);
    });
    it('connect-llm.sh stops and writes nothing when the test fails', { skip: process.platform === 'win32' }, async () => {
      for (const answers of [['qwen3:8b', url, 'good'], ['qwen3:4b-instruct', url, 'bad'], ['qwen3:4b-instruct', url, ''], ['', url, 'good']]) {
        const run = await connect(answers);
        assert.equal(run.status, 1, answers.join(' '));
        assert.match(run.stderr, /Chưa ghi gì\. Kiểm tra API server/);
        assert.equal(existsSync(run.file), false);
      }
    });
  });
});

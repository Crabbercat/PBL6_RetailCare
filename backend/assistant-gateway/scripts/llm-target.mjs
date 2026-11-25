// Points the Gateway at a chat model. Called by connect-llm.sh / connect-llm.cmd next to it, which ask the user for
// the model, URL and key; plain Node (no npm install needed).
//   node scripts/llm-target.mjs check <url> <model>  GET <url>/api/tags with LLM_API_KEY: must answer and list the model
//   node scripts/llm-target.mjs set <url> <model>    writes { llm: { baseUrl, apiKey, model } } to the file named by
//                                                    llmApiFile in config.json (apiKey null when LLM_API_KEY is empty)
// The key comes from the LLM_API_KEY env var, never from the command line. LLM_API_FILE overrides the file, as it does
// for the Gateway.
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const GATEWAY_DIR = fileURLToPath(new URL('..', import.meta.url));

/** The chat model file the Gateway reads: llmApiFile of config.json (relative to the Gateway folder), or LLM_API_FILE. */
export function llmApiFile(env) {
  const override = env.LLM_API_FILE?.trim();
  if (override) return resolve(GATEWAY_DIR, override);
  const value = JSON.parse(readFileSync(resolve(GATEWAY_DIR, 'config.json'), 'utf8')).llmApiFile;
  if (typeof value !== 'string' || !value.trim()) throw new Error('config.json: thiếu "llmApiFile"');
  return resolve(GATEWAY_DIR, value.trim());
}

/** Accepts what the providers print: trailing slash, or the OpenAI-style `/v1` suffix of the Colab notebook. */
export function normalizeUrl(raw) {
  const url = (raw ?? '').trim().replace(/\/+$/, '').replace(/\/v1$/, '');
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`URL không hợp lệ: "${raw ?? ''}"`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error(`URL phải bắt đầu bằng http:// hoặc https://: "${raw}"`);
  return url;
}

/**
 * The URL to test from this machine. host.docker.internal is how the Gateway's container reaches this machine; it
 * usually does not resolve outside a container, so the test goes to localhost (the same server). The saved URL is
 * unchanged.
 */
export function testUrl(url) {
  const parsed = new URL(url);
  if (parsed.hostname === 'host.docker.internal') parsed.hostname = 'localhost';
  return parsed.toString().replace(/\/+$/, '');
}

export function modelName(raw) {
  const value = (raw ?? '').trim();
  if (!value) throw new Error('thiếu tên model');
  return value;
}

/**
 * Writes the chat model file, owner-only since it may hold a key. Written to a temp file then renamed, so a running
 * Gateway never sees half a file.
 */
export function writeLlmApiFile(path, url, key, model) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify({ llm: { baseUrl: url, apiKey: key || null, model } }, null, 2)}\n`, { mode: 0o600 });
  chmodSync(temp, 0o600);
  renameSync(temp, path);
}

export async function check(url, key, model) {
  let response;
  try {
    response = await fetch(`${url}/api/tags`, { headers: key ? { Authorization: `Bearer ${key}` } : {} });
  } catch (error) {
    throw new Error(`không kết nối được ${url}: ${error.cause?.code ?? error.message}`);
  }
  if (response.status === 401) throw new Error('API key sai (401)');
  if (!response.ok) throw new Error(`${url}/api/tags trả ${response.status}`);
  const names = ((await response.json()).models ?? []).map((entry) => entry.name);
  if (!names.includes(model) && !names.includes(`${model}:latest`)) {
    throw new Error(`${url} chưa có model ${model} (đang có: ${names.join(', ') || 'không có'})`);
  }
}

async function main([command, rawUrl, rawModel], env) {
  const key = env.LLM_API_KEY?.trim() ?? '';
  if (command === 'check') {
    const url = normalizeUrl(rawUrl);
    const model = modelName(rawModel);
    await check(testUrl(url), key, model);
    console.log(`✔ ${url} trả lời, có model ${model}`);
  } else if (command === 'set') {
    const url = normalizeUrl(rawUrl);
    const model = modelName(rawModel);
    const path = llmApiFile(env);
    writeLlmApiFile(path, url, key, model);
    console.log(`✔ ${path}: llm.baseUrl = ${url}, llm.model = ${model}, llm.apiKey = ${key ? '(đã ghi)' : 'null'}`);
    console.log('  Gateway đang chạy sẽ dùng thông tin mới từ request kế tiếp, không cần khởi động lại.');
  } else {
    throw new Error('cách dùng: node scripts/llm-target.mjs check <url> <model> | set <url> <model>');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2), process.env).catch((error) => {
    process.stderr.write(`\x1b[1;31m✖ ${error.message}\x1b[0m\n`);
    process.exit(1);
  });
}

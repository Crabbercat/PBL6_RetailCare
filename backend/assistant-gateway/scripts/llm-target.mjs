// Points the Gateway at a chat model source. Called by chatbot-api-deploy/{local,colab,modal}/setup.sh|cmd;
// plain Node (no npm install needed).
//   node scripts/llm-target.mjs model        prints llm.model of the repo config.json (LLM_MODEL overrides it)
//   node scripts/llm-target.mjs check <url>  GET <url>/api/tags with LLM_API_KEY: must answer and list the model
//   node scripts/llm-target.mjs set <url>    writes { llm: { baseUrl, apiKey } } to the user config (apiKey null when
//                                            LLM_API_KEY is empty)
// The key comes from the LLM_API_KEY env var, never from the command line.
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CONFIG_FILE = fileURLToPath(new URL('../config.json', import.meta.url));
// Same path as USER_CONFIG_FILE in src/config.ts.
export const USER_CONFIG_FILE = resolve(homedir(), '.config', 'retail-care', 'assistant-gateway', 'config.json');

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

export function chatModel(config, env) {
  const value = env.LLM_MODEL?.trim() || (typeof config?.llm?.model === 'string' ? config.llm.model.trim() : '');
  if (!value) throw new Error('config.json: thiếu "llm.model"');
  return value;
}

/** The whole user config: it holds only the endpoint. Owner-only permissions, since it may hold a key. */
export function writeUserConfig(path, url, key) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify({ llm: { baseUrl: url, apiKey: key || null } }, null, 2)}\n`, { mode: 0o600 });
  chmodSync(path, 0o600);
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

const readConfig = () => JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));

async function main([command, arg], env) {
  const key = env.LLM_API_KEY?.trim() ?? '';
  if (command === 'model') {
    console.log(chatModel(readConfig(), env));
  } else if (command === 'check') {
    const url = normalizeUrl(arg);
    const model = chatModel(readConfig(), env);
    await check(url, key, model);
    console.log(`✔ ${url} trả lời, có model ${model}`);
  } else if (command === 'set') {
    const url = normalizeUrl(arg);
    writeUserConfig(USER_CONFIG_FILE, url, key);
    console.log(`✔ ${USER_CONFIG_FILE}: llm.baseUrl = ${url}, llm.apiKey = ${key ? '(đã ghi)' : 'null'}`);
    console.log('  Khởi động lại Gateway để nhận: `docker compose restart assistant-gateway`, hoặc chạy lại `npm run dev`.');
  } else {
    throw new Error('cách dùng: node scripts/llm-target.mjs model | check <url> | set <url>');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2), process.env).catch((error) => {
    process.stderr.write(`\x1b[1;31m✖ ${error.message}\x1b[0m\n`);
    process.exit(1);
  });
}

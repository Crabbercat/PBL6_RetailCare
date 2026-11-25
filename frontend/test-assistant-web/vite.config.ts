/// <reference types="vitest/config" />
import { existsSync, readFileSync } from 'node:fs';
import { configDefaults } from 'vitest/config';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { parseTestAccounts, type TestAccount } from './src/app/testAccounts';

/**
 * Settings of the page come from config.json (an env var overrides a key when set: apiGatewayUrl -> API_GATEWAY_URL).
 * Nothing has a default in code: dev server and build refuse to start without every key. The page reads them as
 * the compile-time constant __APP_CONFIG__. testAccountsFile names the seed file whose test accounts the page signs in
 * with (local test data, see test-data/seed.mjs); there is no other secret, so no .env.
 */
const URL_KEYS = ['apiGatewayUrl', 'assistantUrl', 'mainWebUrl'] as const;
const KEYS = [...URL_KEYS, 'timeZone', 'imageHosts', 'testAccountsFile'] as const;
type AppConfig = Record<(typeof URL_KEYS)[number], string> & { timeZone: string; imageHosts: string[]; testAccounts: TestAccount[] };

const envName = (key: string) => key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
const width = (text: string) => [...text.normalize('NFC')].length;

/** Same boxed, red message as the Assistant Gateway: short, and impossible to miss. */
function failBoxed(problems: string[]): never {
  const lines = ['✖  TRANG TRỢ LÝ KHÔNG CHẠY ĐƯỢC', '', ...problems.map((problem) => `   • ${problem}`), '', '   Sửa config.json rồi chạy lại.'];
  const inner = Math.max(...lines.map(width)) + 2;
  const box = [`┏${'━'.repeat(inner)}┓`, ...lines.map((line) => `┃ ${line}${' '.repeat(inner - width(line) - 1)}┃`), `┗${'━'.repeat(inner)}┛`].join('\n');
  process.stderr.write(`\n${process.stderr.isTTY ? `\x1b[1;31m${box}\x1b[0m` : box}\n\n`);
  process.exit(1);
}

function loadAppConfig(): AppConfig {
  if (!existsSync('config.json')) failBoxed(['không tìm thấy config.json trong frontend/test-assistant-web']);
  let file: Record<string, unknown>;
  try {
    file = JSON.parse(readFileSync('config.json', 'utf8')) as Record<string, unknown>;
  } catch (error) {
    failBoxed([`config.json không phải JSON hợp lệ: ${(error as Error).message}`]);
  }
  const problems = Object.keys(file).filter((key) => !(KEYS as readonly string[]).includes(key)).map((key) => `config.json: khóa lạ "${key}"`);
  const config = { testAccounts: [] } as unknown as AppConfig;
  for (const key of URL_KEYS) {
    const value = process.env[envName(key)] ?? file[key];
    if (typeof value === 'string' && value.trim()) config[key] = value.trim().replace(/\/+$/, '');
    else problems.push(`config.json: thiếu "${key}" (chuỗi URL)`);
  }
  // IANA zone the times in answers are shown in; APIs return UTC (docs/chatbot/ADR.md ADR-034).
  const timeZone = process.env[envName('timeZone')] ?? file.timeZone;
  try {
    if (typeof timeZone !== 'string' || !timeZone.trim()) throw new Error('missing');
    new Intl.DateTimeFormat('en', { timeZone: timeZone.trim() });
    config.timeZone = timeZone.trim();
  } catch {
    problems.push('config.json: thiếu hoặc sai "timeZone" (múi giờ IANA, ví dụ "Asia/Ho_Chi_Minh")');
  }
  // Hosts images in answers may come from (ADR-032); an empty list allows none. The env var is comma-separated.
  const hostsEnv = process.env[envName('imageHosts')];
  const imageHosts = hostsEnv !== undefined ? hostsEnv.split(',').map((host) => host.trim()).filter(Boolean) : file.imageHosts;
  if (Array.isArray(imageHosts) && imageHosts.every((host) => typeof host === 'string' && host.trim() && !host.includes('/'))) {
    config.imageHosts = imageHosts.map((host) => host.trim());
  } else {
    problems.push('config.json: thiếu hoặc sai "imageHosts" (mảng tên host, ví dụ ["cdn.retailcare.vn"]; [] là không cho ảnh nào)');
  }
  const accountsFile = process.env[envName('testAccountsFile')] ?? file.testAccountsFile;
  if (typeof accountsFile !== 'string' || !accountsFile.trim()) {
    problems.push('config.json: thiếu "testAccountsFile" (đường dẫn tới seed-data.json)');
  } else if (!existsSync(accountsFile)) {
    problems.push(`không tìm thấy ${accountsFile} (testAccountsFile trong config.json)`);
  } else {
    try {
      const parsed = parseTestAccounts(JSON.parse(readFileSync(accountsFile, 'utf8')), accountsFile);
      config.testAccounts = parsed.accounts;
      problems.push(...parsed.problems);
    } catch (error) {
      problems.push(`${accountsFile} không phải JSON hợp lệ: ${(error as Error).message}`);
    }
  }
  if (problems.length) failBoxed(problems);
  return config;
}

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: { port: 5174 },
  // Unit tests never read the page settings; dev server and build must have all of them.
  define: mode === 'test' ? {} : { __APP_CONFIG__: JSON.stringify(loadAppConfig()) },
  // test-data/ has its own node:test suite (npm test runs both).
  test: { environment: 'node', exclude: [...configDefaults.exclude, 'test-data/**'] },
}));

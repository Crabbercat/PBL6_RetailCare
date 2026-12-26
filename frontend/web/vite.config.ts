/// <reference types="vitest/config" />
import { existsSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

interface AssistantWebConfig {
  apiGatewayUrl: string;
  assistantUrl: string;
  timeZone: string;
  imageHosts: string[];
}

function failConfig(problems: string[]): never {
  const lines = [
    '✖  THIẾU CẤU HÌNH TRỢ LÝ SỬA CHỮA (frontend/web/config.json)',
    '',
    ...problems.map((p) => `   • ${p}`),
    '',
    '   Kiểm tra lại frontend/web/config.json hoặc biến môi trường rồi chạy lại.',
  ];
  const msg = lines.join('\n');
  process.stderr.write(`\n${process.stderr.isTTY ? `\x1b[1;31m${msg}\x1b[0m` : msg}\n\n`);
  process.exit(1);
}

function loadAssistantConfig(): AssistantWebConfig {
  if (!existsSync('config.json')) {
    failConfig(['Không tìm thấy frontend/web/config.json']);
  }
  let file: Record<string, unknown>;
  try {
    file = JSON.parse(readFileSync('config.json', 'utf8')) as Record<string, unknown>;
  } catch (error) {
    failConfig([`config.json không phải JSON hợp lệ: ${(error as Error).message}`]);
  }
  const problems: string[] = [];

  const readUrl = (key: 'apiGatewayUrl' | 'assistantUrl', envKeys: string[]) => {
    const envVal = envKeys.map((k) => process.env[k]).find((v) => v !== undefined);
    const raw = envVal ?? file[key];
    if (typeof raw === 'string' && raw.trim()) return raw.trim().replace(/\/+$/, '');
    problems.push(`Thiếu "${key}" trong frontend/web/config.json (hoặc biến ${envKeys.join(' / ')})`);
    return '';
  };

  const apiGatewayUrl = readUrl('apiGatewayUrl', ['VITE_API_GATEWAY_URL', 'API_GATEWAY_URL']);
  const assistantUrl = readUrl('assistantUrl', ['VITE_ASSISTANT_URL', 'ASSISTANT_URL']);

  const rawTz = process.env.VITE_TIME_ZONE ?? process.env.TIME_ZONE ?? file.timeZone;
  let timeZone = '';
  try {
    if (typeof rawTz !== 'string' || !rawTz.trim()) throw new Error('missing');
    new Intl.DateTimeFormat('en', { timeZone: rawTz.trim() });
    timeZone = rawTz.trim();
  } catch {
    problems.push('Thiếu hoặc sai "timeZone" trong frontend/web/config.json (IANA, ví dụ "Asia/Ho_Chi_Minh")');
  }

  const hostsEnv = process.env.VITE_IMAGE_HOSTS ?? process.env.IMAGE_HOSTS;
  const rawHosts = hostsEnv !== undefined
    ? hostsEnv.split(',').map((h) => h.trim()).filter(Boolean)
    : file.imageHosts;
  let imageHosts: string[] = [];
  if (Array.isArray(rawHosts) && rawHosts.every((h) => typeof h === 'string' && h.trim() && !h.includes('/'))) {
    imageHosts = rawHosts.map((h) => h.trim());
  } else {
    problems.push('Thiếu hoặc sai "imageHosts" trong frontend/web/config.json (mảng tên host, ví dụ [])');
  }

  if (problems.length) failConfig(problems);
  return { apiGatewayUrl, assistantUrl, timeZone, imageHosts };
}

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: mode === 'test' ? {} : { __ASSISTANT_CONFIG__: JSON.stringify(loadAssistantConfig()) },
  test: { environment: 'node' },
}));

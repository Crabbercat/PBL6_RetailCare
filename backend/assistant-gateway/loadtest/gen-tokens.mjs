// Generates temporary HS256 JWT CSV files for JMeter load testing using JWT_SECRET from ../.env.
// Usage: node loadtest/gen-tokens.mjs <output-dir>
import { createHmac } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const GATEWAY_DIR = fileURLToPath(new URL('..', import.meta.url));
const outDir = resolve(process.argv[2] || resolve(GATEWAY_DIR, 'loadtest/.out'));

function readJwtSecret() {
  if (process.env.JWT_SECRET?.trim()) return process.env.JWT_SECRET.trim();
  const envText = readFileSync(resolve(GATEWAY_DIR, '.env'), 'utf8');
  for (const line of envText.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0 && trimmed.slice(0, eq).trim() === 'JWT_SECRET') {
      return trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    }
  }
  throw new Error('JWT_SECRET not found in backend/assistant-gateway/.env');
}

function signHS256(claims, secret) {
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const head = b64({ alg: 'HS256', typ: 'JWT' });
  const body = b64(claims);
  const sig = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

function csvRow(fields) {
  return fields.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',');
}

const secret = readJwtSecret();
const exp = Math.floor(Date.now() / 1000) + 7200;
const makeToken = (userId, roleId = 4) => signHS256({ sub: String(userId), role_id: roleId, type: 'access', exp }, secret);

mkdirSync(outDir, { recursive: true });

const loadQuestions = [
  'Xin chào Steve, bạn hỗ trợ những gì?',
  'Quy trình sửa chữa tại RetailCare gồm những bước nào?',
  'Bảo hành và sửa chữa không bảo hành khác nhau thế nào?',
  'Khi nào tôi cần xác nhận đã nhận lại máy?',
  'Nếu tôi quên xác nhận nhận máy thì sau bao lâu hệ thống tự xác nhận?',
  'Khi nào kỹ thuật viên sẽ gửi báo giá sửa chữa cho tôi?',
  'Nếu tôi từ chối báo giá sửa chữa thì máy sẽ được xử lý ra sao?',
  'Thời gian xử lý thẻ xác nhận tối đa là bao lâu?',
  'Bạn là ai vậy?',
  'Làm sao để kiểm tra tiến độ sửa chữa của tôi?',
  'Trạng thái đang chẩn đoán có nghĩa là gì?',
  'Trạng thái chờ khách hàng xác nhận nghĩa là sao?',
];

const loadLines = ['token,conv_id,question'];
loadQuestions.forEach((q, i) => {
  loadLines.push(csvRow([makeToken(101 + i), `jm-load-${i + 1}`, q]));
});
writeFileSync(resolve(outDir, 'load-users.csv'), loadLines.join('\n') + '\n');

const dedupToken = makeToken(201);
const dedupLines = [
  'token,conv_id,question',
  csvRow([dedupToken, 'jm-dedup-1', 'Quy trình sửa chữa tại RetailCare gồm những bước nào?']),
  csvRow([dedupToken, 'jm-dedup-1', 'Quy trình sửa chữa tại RetailCare gồm những bước nào?']),
];
writeFileSync(resolve(outDir, 'dedup-users.csv'), dedupLines.join('\n') + '\n');

const limitToken = makeToken(202);
const limitLines = [
  'token,conv_id,question',
  csvRow([limitToken, 'jm-limit-1', 'Giải thích chi tiết từng bước trong quy trình sửa chữa tại RetailCare?']),
  csvRow([limitToken, 'jm-limit-2', 'Phân biệt chi tiết sửa chữa bảo hành và sửa chữa có tính phí tại RetailCare?']),
  csvRow([limitToken, 'jm-limit-3', 'Quy trình xác nhận bàn giao và tự động xác nhận sau 24 giờ hoạt động thế nào?']),
  csvRow([limitToken, 'jm-limit-4', 'Khi khách hàng từ chối báo giá sửa chữa thì các bước tiếp theo là gì?']),
];
writeFileSync(resolve(outDir, 'limit-users.csv'), limitLines.join('\n') + '\n');

console.log(`Generated JMeter CSVs in ${outDir} (12 load users, 2 dedup requests, 4 per-user limit requests)`);

import { createHmac } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { readConfigFile } from './config.js';
import { exitWithConfigError } from './configError.js';
import { buildDataset, deleteUser, readStream, usageByDay } from './dataset.js';

/**
 * Data tasks on the interaction log (detailed-spec 7):
 *   export [--out FILE] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--all]
 *   delete-user (--user-id N | --user-ref HEX)
 *   usage [--from YYYY-MM-DD] [--to YYYY-MM-DD]
 * dataDir comes from config.json; --user-id needs LOG_HASH_SECRET from .env.
 */

const USAGE = `usage:
  data export [--out FILE] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--all]
  data delete-user (--user-id N | --user-ref HEX)
  data usage [--from YYYY-MM-DD] [--to YYYY-MM-DD]`;

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const [command, ...args] = process.argv.slice(2);
const TITLE = 'LỆNH DỮ LIỆU KHÔNG CHẠY ĐƯỢC';
if (existsSync('.env')) process.loadEnvFile('.env');
let dataDir: string;
try {
  // DATA_DIR overrides config.json when set, as for every setting.
  const value = process.env.DATA_DIR ?? (readConfigFile() as { dataDir?: unknown }).dataDir;
  if (typeof value !== 'string' || !value.trim()) throw new Error('config.json: thiếu "dataDir"');
  dataDir = value;
} catch (error) {
  exitWithConfigError(TITLE, error, 'Sửa config.json rồi chạy lại.');
}
const from = option(args, '--from');
const to = option(args, '--to');

switch (command) {
  case 'export': {
    const samples = buildDataset(readStream(dataDir, 'llm_calls', from, to), readStream(dataDir, 'events', from, to),
      { all: args.includes('--all') });
    const lines = samples.map((sample) => JSON.stringify(sample)).join('\n');
    const out = option(args, '--out');
    if (out) {
      writeFileSync(out, lines ? `${lines}\n` : '');
      console.error(`${samples.length} samples (${samples.filter((sample) => sample.meta.good).length} good) -> ${out}`);
    } else if (lines) {
      console.log(lines);
    }
    break;
  }
  case 'delete-user': {
    const userId = option(args, '--user-id');
    let userRef = option(args, '--user-ref');
    if (userId) {
      const secret = process.env.LOG_HASH_SECRET?.trim();
      if (!secret) exitWithConfigError(TITLE, new Error('.env: thiếu LOG_HASH_SECRET (cần để băm --user-id)'), 'Thêm vào .env rồi chạy lại.');
      userRef = createHmac('sha256', secret).update(userId).digest('hex').slice(0, 32);
    }
    if (!userRef) fail(USAGE);
    console.error(`removed ${deleteUser(dataDir, userRef)} log lines of ${userRef}; restart the Gateway so it drops the cached consent`);
    break;
  }
  case 'usage':
    console.table(usageByDay(readStream(dataDir, 'ops', from, to)));
    break;
  default:
    fail(USAGE);
}

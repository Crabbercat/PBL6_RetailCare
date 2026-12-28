/**
 * The page has no sign-in form: it is a test page, and signs in with the test accounts seeded by
 * test-data/chatbot/seed.py (repo root). vite.config.ts reads them from the file named by testAccountsFile (config.json) with
 * this function, so the accounts and their password live in one place, docs/final/repair-seed-data.json.
 */
export interface TestAccount {
  label: string;
  username: string;
  password: string;
}

const text = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

/** The accounts of a seed file, or the problems that make it unusable (file names it in messages). */
export function parseTestAccounts(seed: unknown, file: string): { accounts: TestAccount[]; problems: string[] } {
  const list = (seed as { accounts?: unknown } | null)?.accounts;
  if (!Array.isArray(list) || list.length === 0) return { accounts: [], problems: [`${file}: thiếu "accounts"`] };
  const problems: string[] = [];
  const accounts = list.flatMap((entry: Record<string, unknown>, index) => {
    const missing = ['label', 'username', 'password'].filter((key) => !text(entry?.[key]));
    if (missing.length) {
      problems.push(`${file}: accounts[${index}] thiếu ${missing.join(', ')}`);
      return [];
    }
    return [{ label: String(entry.label), username: String(entry.username), password: String(entry.password) }];
  });
  return { accounts, problems };
}

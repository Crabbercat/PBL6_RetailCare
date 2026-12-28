import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseTestAccounts } from './testAccounts';

describe('parseTestAccounts', () => {
  it('reads the accounts the seed script creates', () => {
    const seed = JSON.parse(readFileSync('../../docs/final/repair-seed-data.json', 'utf8'));
    const { accounts, problems } = parseTestAccounts(seed, 'repair-seed-data.json');
    expect(problems).toEqual([]);
    expect(accounts.map((account) => account.username)).toEqual(['test.technician', 'test.technician2', 'test.customer']);
    expect(accounts[0]).toEqual({ label: 'Kỹ thuật viên test', username: 'test.technician', password: 'RetailCare123!' });
  });

  it('names what is missing', () => {
    expect(parseTestAccounts({}, 'f.json').problems).toEqual(['f.json: thiếu "accounts"']);
    expect(parseTestAccounts({ accounts: [{ label: 'A', username: '' }] }, 'f.json').problems)
      .toEqual(['f.json: accounts[0] thiếu username, password']);
  });
});

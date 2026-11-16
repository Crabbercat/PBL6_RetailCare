import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { UserRole } from './auth.js';
import { ConfigError } from './configError.js';

export type Audience = 'CUSTOMER' | 'TECHNICIAN' | 'ALL';

export interface KbDoc {
  path: string;
  title: string;
  audience: Audience;
  body: string;
}

export interface KnowledgeBase {
  docs: KbDoc[];
  /** Short hash of every loaded document, logged with each LLM call. */
  version: string;
}

function parseFrontMatter(text: string): { meta: Record<string, string>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!match) return { meta: {}, body: text };
  const meta: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const separator = line.indexOf(':');
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).replace(/\s+#.*$/, '').trim();
    if (key) meta[key] = value;
  }
  return { meta, body: match[2] };
}

function listMarkdown(dir: string): string[] {
  return readdirSync(dir).sort().flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return listMarkdown(path);
    return name.endsWith('.md') ? [path] : [];
  });
}

const AUDIENCES = ['CUSTOMER', 'TECHNICIAN', 'ALL'];
const STATUSES = ['EMPTY', 'DRAFT', 'PUBLISHED'];

/**
 * Loads every KB file that has content. Files with `status: EMPTY` or an empty body are skipped silently
 * (detailed-spec 4.2), so adding content needs no code change. `title`, `audience` and `status` are required in the
 * front-matter: a missing audience must never quietly show a technician document to customers.
 */
export function loadKnowledgeBase(dir: string): KnowledgeBase {
  const hash = createHash('sha256');
  const docs: KbDoc[] = [];
  const problems: string[] = [];
  let files: string[];
  try {
    files = listMarkdown(dir);
  } catch {
    throw new ConfigError([`không đọc được thư mục KB "${dir}" (kbDir trong config.json)`]);
  }
  for (const path of files) {
    const { meta, body } = parseFrontMatter(readFileSync(path, 'utf8'));
    const name = `${dir}/${relative(dir, path)}`;
    const status = meta.status?.toUpperCase();
    const audience = meta.audience?.toUpperCase();
    if (!meta.title) problems.push(`${name}: thiếu "title" trong front-matter`);
    if (!audience || !AUDIENCES.includes(audience)) problems.push(`${name}: "audience" phải là ${AUDIENCES.join(' | ')}`);
    if (!status || !STATUSES.includes(status)) problems.push(`${name}: "status" phải là ${STATUSES.join(' | ')}`);
    if (status === 'EMPTY' || !body.trim() || !meta.title || !audience || !AUDIENCES.includes(audience)) continue;
    const doc: KbDoc = {
      path: relative(dir, path),
      title: meta.title,
      audience: audience as Audience,
      body: body.trim(),
    };
    hash.update(doc.path).update('\0').update(doc.body).update('\0');
    docs.push(doc);
  }
  if (problems.length) throw new ConfigError(problems);
  return { docs, version: hash.digest('hex').slice(0, 12) };
}

export function docsFor(kb: KnowledgeBase, role: UserRole): KbDoc[] {
  return kb.docs.filter((doc) => doc.audience === 'ALL' || doc.audience === role);
}

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { UserRole } from './auth.js';

export type Audience = 'CUSTOMER' | 'TECHNICIAN' | 'ALL';

export interface KbDoc {
  path: string;
  title: string;
  audience: Audience;
  version: string;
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

/**
 * Loads every published KB file. Files with `status: EMPTY` or an empty body are
 * skipped silently (detailed-spec 4.2), so adding content needs no code change.
 */
export function loadKnowledgeBase(dir: string): KnowledgeBase {
  const hash = createHash('sha256');
  const docs: KbDoc[] = [];
  for (const path of listMarkdown(dir)) {
    const { meta, body } = parseFrontMatter(readFileSync(path, 'utf8'));
    if ((meta.status ?? '').toUpperCase() === 'EMPTY' || !body.trim()) continue;
    const audience = (meta.audience ?? 'ALL').toUpperCase();
    const doc: KbDoc = {
      path: relative(dir, path),
      title: meta.title || relative(dir, path),
      audience: audience === 'CUSTOMER' || audience === 'TECHNICIAN' ? audience : 'ALL',
      version: meta.version ?? '0',
      body: body.trim(),
    };
    hash.update(doc.path).update('\0').update(doc.body).update('\0');
    docs.push(doc);
  }
  return { docs, version: hash.digest('hex').slice(0, 12) };
}

export function docsFor(kb: KnowledgeBase, role: UserRole): KbDoc[] {
  return kb.docs.filter((doc) => doc.audience === 'ALL' || doc.audience === role);
}

import { createHmac } from 'node:crypto';
import { appendFile, mkdir, readdir, unlink } from 'node:fs/promises';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

interface ConsentRecord {
  granted: boolean;
  noticeVersion: string;
  updatedAt: string;
}

type LogStream = 'conversations' | 'llm_calls' | 'events' | 'ops';

/**
 * Interaction log for fine-tuning (detailed-spec 7). Daily JSONL files under
 * DATA_DIR; old files are purged after LOG_RETENTION_DAYS. Raw user ids and
 * tokens are never written: users are identified by a keyed hash.
 */
export class InteractionStore {
  private readonly consentFile: string;
  private readonly consent: Record<string, ConsentRecord>;
  private readonly seenConversations = new Set<string>();

  constructor(
    private readonly dir: string,
    private readonly hashSecret: string,
    private readonly retentionDays: number,
    private readonly now: () => Date = () => new Date(),
  ) {
    mkdirSync(dir, { recursive: true });
    this.consentFile = join(dir, 'consent.json');
    this.consent = existsSync(this.consentFile)
      ? JSON.parse(readFileSync(this.consentFile, 'utf8')) as Record<string, ConsentRecord>
      : {};
  }

  userRef(userId: number): string {
    return createHmac('sha256', this.hashSecret).update(String(userId)).digest('hex').slice(0, 32);
  }

  getConsent(userRef: string): boolean | null {
    return this.consent[userRef]?.granted ?? null;
  }

  setConsent(userRef: string, granted: boolean, noticeVersion: string): void {
    this.consent[userRef] = { granted, noticeVersion, updatedAt: this.now().toISOString() };
    writeFileSync(this.consentFile, JSON.stringify(this.consent, null, 2));
  }

  /** Content logs are written only for users who agreed; the caller passes the decision. */
  logConversation(record: { conversation_id: string; user_ref: string; role: string; feature_level: string }): void {
    if (this.seenConversations.has(record.conversation_id)) return;
    this.seenConversations.add(record.conversation_id);
    this.append('conversations', { ...record, started_at: this.now().toISOString() });
  }

  logLlmCall(record: Record<string, unknown>): void {
    this.append('llm_calls', record);
  }

  logEvent(record: Record<string, unknown>): void {
    this.append('events', record);
  }

  /** Operational metrics without content; always written. */
  logOps(record: Record<string, unknown>): void {
    this.append('ops', record);
  }

  async purgeExpired(): Promise<number> {
    const cutoff = this.now().getTime() - this.retentionDays * 24 * 60 * 60 * 1000;
    let removed = 0;
    for (const name of await readdir(this.dir)) {
      const match = /-(\d{4}-\d{2}-\d{2})\.jsonl$/.exec(name);
      if (match && Date.parse(`${match[1]}T00:00:00Z`) < cutoff) {
        await unlink(join(this.dir, name));
        removed += 1;
      }
    }
    return removed;
  }

  private append(stream: LogStream, record: Record<string, unknown>): void {
    const at = this.now();
    const file = join(this.dir, `${stream}-${at.toISOString().slice(0, 10)}.jsonl`);
    const line = `${JSON.stringify({ at: at.toISOString(), ...record })}\n`;
    mkdir(this.dir, { recursive: true })
      .then(() => appendFile(file, line))
      .catch((error: unknown) => console.error(`[store] cannot write ${stream}:`, error));
  }
}

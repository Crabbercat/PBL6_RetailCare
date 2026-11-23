import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { UserRole } from './auth.js';
import type { Audience, KbDoc } from './kb.js';

/** MVP-b (detailed-spec 4.3): retrieval at the Gateway, so raw KB documents never reach the browser. */

export interface Chunk {
  id: string;
  title: string;
  audience: Audience;
  text: string;
}

export interface ScoredChunk extends Chunk {
  score: number;
}

/** Turns texts into vectors (Ollama /api/embed); one vector per input, same order. */
export type Embedder = (inputs: string[]) => Promise<number[][]>;

/** Rough token count for Vietnamese text with a multilingual tokenizer: about 3 characters per token. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3);
}

/** Splits documents by markdown heading, then windows long sections with overlap (sizes in tokens). */
export function chunkDocs(docs: readonly KbDoc[], chunkTokens: number, overlapTokens: number): Chunk[] {
  const size = chunkTokens * 3;
  const step = Math.max(1, size - overlapTokens * 3);
  return docs.flatMap((doc) => {
    const sections = doc.body.split(/\n(?=#{1,6}\s)/).map((section) => section.trim()).filter(Boolean);
    return sections.flatMap((section, s) => {
      const pieces: string[] = [];
      for (let start = 0; start < section.length; start += step) {
        pieces.push(section.slice(start, start + size));
        if (start + size >= section.length) break;
      }
      return pieces.map((text, p) => ({ id: `${doc.path}#${s}.${p}`, title: doc.title, audience: doc.audience, text }));
    });
  });
}

export function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

const BATCH = 16;

/**
 * KB chunk vectors on disk, keyed by sha256 of the embedding model and the chunk text, so a restart or a KB reload
 * embeds only new or edited chunks; another model never reuses them. Only KB text is cached, never user questions.
 * One .json file (not .jsonl): the log retention and `delete-user` jobs process every *.jsonl of the data dir.
 */
export class EmbeddingCache {
  private entries: Record<string, number[]> = {};

  constructor(private readonly file: string, private readonly model: string) {
    if (!existsSync(file)) return;
    try {
      this.entries = JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
      // Re-embedding is the real path, not placeholder data: the cache only saves time.
      console.warn(`[rag] ${file} unreadable, embedding the KB again:`, (error as Error).message);
    }
  }

  private key(text: string): string {
    return createHash('sha256').update(`${this.model}\0${text}`).digest('hex');
  }

  get(text: string): number[] | undefined {
    const vector = this.entries[this.key(text)];
    return Array.isArray(vector) && vector.length ? vector : undefined;
  }

  /** Keeps exactly the given texts' vectors, so chunks removed from the KB leave the file too. */
  replace(texts: readonly string[], vectors: readonly number[][]): void {
    this.entries = Object.fromEntries(texts.map((text, i) => [this.key(text), vectors[i]]));
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.entries));
    renameSync(`${this.file}.tmp`, this.file);
  }
}

export class KbIndex {
  private constructor(private readonly chunks: Chunk[], private readonly vectors: number[][]) {}

  get size(): number {
    return this.chunks.length;
  }

  static async build(chunks: Chunk[], embed: Embedder, cache?: EmbeddingCache): Promise<KbIndex> {
    const texts = chunks.map((chunk) => `${chunk.title}\n${chunk.text}`);
    const vectors = texts.map((text) => cache?.get(text));
    const missing = texts.flatMap((_, i) => (vectors[i] ? [] : [i]));
    for (let i = 0; i < missing.length; i += BATCH) {
      const batch = missing.slice(i, i + BATCH);
      const embedded = await embed(batch.map((index) => texts[index]));
      batch.forEach((index, j) => { vectors[index] = embedded[j]; });
    }
    const all = vectors as number[][];
    cache?.replace(texts, all);
    return new KbIndex(chunks, all);
  }

  /** Top-k chunks the role may read, at or above minScore; empty means "no document" (MVP-06). */
  search(query: readonly number[], role: UserRole, topK: number, minScore: number): ScoredChunk[] {
    return this.chunks
      .map((chunk, i) => ({ ...chunk, score: cosine(query, this.vectors[i]) }))
      .filter((chunk) => (chunk.audience === 'ALL' || chunk.audience === role) && chunk.score >= minScore)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }
}

export interface RagOptions {
  chunkTokens: number;
  overlapTokens: number;
  topK: number;
  minScore: number;
  /** Wait this long before trying to build the index again after a failure. */
  retryMs: number;
}

/**
 * Builds the index lazily and keeps retrying after failures (the embedding model may still be loading),
 * so a Gateway started before Ollama recovers on its own.
 */
export class KbRetriever {
  private index: KbIndex | null = null;
  private building: Promise<KbIndex | null> | null = null;
  private failedAt = Number.NEGATIVE_INFINITY;

  constructor(
    private docs: readonly KbDoc[],
    private readonly embed: Embedder,
    private readonly options: RagOptions,
    private readonly now: () => number = Date.now,
    private readonly cache?: EmbeddingCache,
  ) {}

  reload(docs: readonly KbDoc[]): void {
    this.docs = docs;
    this.index = null;
    this.failedAt = Number.NEGATIVE_INFINITY;
  }

  private async ensureIndex(): Promise<KbIndex | null> {
    if (this.index) return this.index;
    if (this.now() - this.failedAt < this.options.retryMs) return null;
    this.building ??= KbIndex.build(chunkDocs(this.docs, this.options.chunkTokens, this.options.overlapTokens), this.embed, this.cache)
      .then((index) => (this.index = index))
      .catch((error: unknown) => {
        this.failedAt = this.now();
        console.warn('[rag] index build failed', (error as Error).message);
        return null;
      })
      .finally(() => { this.building = null; });
    return this.building;
  }

  /** Warm the index at startup; failures are retried on the next request. */
  async warm(): Promise<void> {
    await this.ensureIndex();
  }

  async retrieve(role: UserRole, query: string): Promise<ScoredChunk[]> {
    const index = await this.ensureIndex();
    if (!index || !query.trim()) return [];
    const [vector] = await this.embed([query]);
    return index.search(vector, role, this.options.topK, this.options.minScore);
  }
}

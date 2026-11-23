import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { KbDoc } from '../src/kb.js';
import { embed } from '../src/llm.js';
import { PromptBuilder } from '../src/prompt.js';
import { chunkDocs, EmbeddingCache, KbIndex, KbRetriever, type Embedder } from '../src/rag.js';
import { accessToken, buildApp, fakeLlm, okStream } from './helpers.js';

const PROMPTS = join(import.meta.dirname, '..', 'prompts');

/** Bag-of-words over a fixed vocabulary: enough to rank chunks deterministically. */
const VOCAB = ['bảo', 'hành', 'giá', 'phí', 'trạng', 'thái', 'mật', 'khẩu', 'giờ', 'mở', 'cửa'];
const fakeEmbed: Embedder = async (inputs) => inputs.map((text) => {
  const words = text.toLowerCase().split(/[^\p{L}]+/u);
  return VOCAB.map((word) => words.filter((w) => w === word).length);
});

const doc = (path: string, body: string, audience: KbDoc['audience'] = 'ALL'): KbDoc =>
  ({ path, title: path, audience, body });

const DOCS = [
  doc('policy.md', '# Bảo hành\nĐiều kiện bảo hành 12 tháng.\n\n# Phí\nGiá kiểm tra là 0 đồng, phí sửa theo báo giá.'),
  doc('hours.md', '# Giờ mở cửa\nCửa hàng mở cửa 8 giờ tới 21 giờ.'),
  doc('tech.md', '# Trạng thái\nBảng trạng thái nội bộ cho kỹ thuật viên.', 'TECHNICIAN'),
];

describe('chunking', () => {
  it('splits by heading and windows long sections with overlap', () => {
    const chunks = chunkDocs(DOCS, 400, 50);
    expect(chunks.map((chunk) => chunk.id)).toEqual(['policy.md#0.0', 'policy.md#1.0', 'hours.md#0.0', 'tech.md#0.0']);
    const long = chunkDocs([doc('long.md', 'a'.repeat(3000))], 400, 50);
    expect(long).toHaveLength(3);
    expect(long[0].text).toHaveLength(1200);
    expect(long[1].text.slice(0, 150)).toBe(long[0].text.slice(-150));
  });
});

describe('index', () => {
  it('ranks by similarity, keeps only the role\'s documents and drops weak matches', async () => {
    const index = await KbIndex.build(chunkDocs(DOCS, 400, 50), fakeEmbed);
    const [query] = await fakeEmbed(['giá phí sửa bao nhiêu']);
    expect(index.search(query, 'CUSTOMER', 4, 0.3).map((chunk) => chunk.id)).toEqual(['policy.md#1.0']);
    const [status] = await fakeEmbed(['trạng thái']);
    expect(index.search(status, 'CUSTOMER', 4, 0.3)).toEqual([]);
    expect(index.search(status, 'TECHNICIAN', 4, 0.3).map((chunk) => chunk.id)).toEqual(['tech.md#0.0']);
    const [unrelated] = await fakeEmbed(['mật khẩu']);
    expect(index.search(unrelated, 'TECHNICIAN', 4, 0.3)).toEqual([]);
  });

  it('retries building the index after a failure, not on every request', async () => {
    let clock = 0;
    let calls = 0;
    const flaky: Embedder = async (inputs) => {
      calls += 1;
      if (calls === 1) throw new Error('model loading');
      return fakeEmbed(inputs);
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const retriever = new KbRetriever(DOCS, flaky, { chunkTokens: 400, overlapTokens: 50, topK: 4, minScore: 0.3, retryMs: 1000 }, () => clock);
    expect(await retriever.retrieve('CUSTOMER', 'giá')).toEqual([]);
    clock = 500;
    expect(await retriever.retrieve('CUSTOMER', 'giá')).toEqual([]);
    expect(calls).toBe(1);
    clock = 1500;
    expect((await retriever.retrieve('CUSTOMER', 'giá phí')).map((chunk) => chunk.id)).toEqual(['policy.md#1.0']);
    warn.mockRestore();
  });
});

describe('embedding cache', () => {
  const OPTIONS = { chunkTokens: 400, overlapTokens: 50, topK: 4, minScore: 0.3, retryMs: 1000 };
  /** fakeEmbed that records every text it was asked to embed. */
  const counting = () => {
    const seen: string[] = [];
    const embedder: Embedder = async (inputs) => { seen.push(...inputs); return fakeEmbed(inputs); };
    return { seen, embedder };
  };
  const cacheFile = () => join(mkdtempSync(join(tmpdir(), 'emb-cache-')), 'data', 'embedding-cache.json');
  const entries = (file: string) => Object.keys(JSON.parse(readFileSync(file, 'utf8'))).length;

  it('embeds the KB once; a restart reuses the vectors and ranks the same', async () => {
    const file = cacheFile();
    const first = counting();
    const fresh = await KbIndex.build(chunkDocs(DOCS, 400, 50), first.embedder, new EmbeddingCache(file, 'bge-m3'));
    expect(first.seen).toHaveLength(4);
    expect(entries(file)).toBe(4);

    const second = counting();
    const cached = await KbIndex.build(chunkDocs(DOCS, 400, 50), second.embedder, new EmbeddingCache(file, 'bge-m3'));
    expect(second.seen).toEqual([]);
    const [query] = await fakeEmbed(['giá phí sửa bao nhiêu']);
    expect(cached.search(query, 'CUSTOMER', 4, 0.3)).toEqual(fresh.search(query, 'CUSTOMER', 4, 0.3));
  });

  it('embeds only edited chunks and forgets removed ones', async () => {
    const file = cacheFile();
    await KbIndex.build(chunkDocs(DOCS, 400, 50), fakeEmbed, new EmbeddingCache(file, 'bge-m3'));
    const edited = [doc('hours.md', '# Giờ mở cửa\nCửa hàng mở cửa 7 giờ tới 22 giờ.'), DOCS[2]];
    const run = counting();
    await KbIndex.build(chunkDocs(edited, 400, 50), run.embedder, new EmbeddingCache(file, 'bge-m3'));
    expect(run.seen).toEqual(['hours.md\n# Giờ mở cửa\nCửa hàng mở cửa 7 giờ tới 22 giờ.']);
    expect(entries(file)).toBe(2);
  });

  it('never reuses vectors of another embedding model', async () => {
    const file = cacheFile();
    await KbIndex.build(chunkDocs(DOCS, 400, 50), fakeEmbed, new EmbeddingCache(file, 'bge-m3'));
    const run = counting();
    await KbIndex.build(chunkDocs(DOCS, 400, 50), run.embedder, new EmbeddingCache(file, 'nomic-embed-text'));
    expect(run.seen).toHaveLength(4);
  });

  it('embeds again when the file is unreadable', async () => {
    const file = cacheFile();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '{broken');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const run = counting();
    await KbIndex.build(chunkDocs(DOCS, 400, 50), run.embedder, new EmbeddingCache(file, 'bge-m3'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('unreadable'), expect.any(String));
    expect(run.seen).toHaveLength(4);
    expect(entries(file)).toBe(4);
    warn.mockRestore();
  });

  it('never writes user questions to the file', async () => {
    const file = cacheFile();
    const retriever = new KbRetriever(DOCS, fakeEmbed, OPTIONS, Date.now, new EmbeddingCache(file, 'bge-m3'));
    expect((await retriever.retrieve('CUSTOMER', 'giá phí')).map((chunk) => chunk.id)).toEqual(['policy.md#1.0']);
    await retriever.retrieve('CUSTOMER', 'mật khẩu của tôi là 1234');
    expect(entries(file)).toBe(4);
    expect(readFileSync(file, 'utf8')).not.toContain('1234');
  });

  it('calls Ollama /api/embed with the embedding model', async () => {
    const llm = fakeLlm(() => new Response(JSON.stringify({ embeddings: [[1, 0], [0, 1]] })));
    const vectors = await embed({ baseUrl: 'http://ollama', model: 'bge-m3', apiKey: 'k', timeoutMs: 1000 }, ['a', 'b'], llm.fetchImpl);
    expect(vectors).toEqual([[1, 0], [0, 1]]);
    expect(llm.calls[0]).toMatchObject({ url: 'http://ollama/api/embed', body: { model: 'bge-m3', input: ['a', 'b'] } });
    expect(llm.calls[0].headers.authorization).toBe('Bearer k');
  });
});

describe('prompt mode', () => {
  const kb = { docs: DOCS, version: 'v' };

  it('stuffs the KB while it fits the budget and retrieves past it', () => {
    expect(new PromptBuilder(PROMPTS, 'v1', kb, 3500).usesRag('CUSTOMER')).toBe(false);
    const small = new PromptBuilder(PROMPTS, 'v1', kb, 10);
    expect(small.usesRag('CUSTOMER')).toBe(true);
    const prompt = small.build('CUSTOMER', 'MVP', [{ ...chunkDocs(DOCS, 400, 50)[1], score: 0.9 }]);
    expect(prompt).toContain('Giá kiểm tra là 0 đồng');
    expect(prompt).not.toContain('Điều kiện bảo hành 12 tháng');
    expect(small.build('CUSTOMER', 'MVP', [])).toContain('Không tìm thấy tài liệu liên quan');
    // The stable prefix comes first so Ollama can reuse its cache.
    expect(prompt.indexOf('# Tài liệu tham khảo')).toBeLessThan(prompt.indexOf('Giá kiểm tra'));
  });
});

describe('POST /chat with retrieval', () => {
  it('retrieves for the latest user message and logs the chunks used', async () => {
    const llm = fakeLlm(() => okStream('Phí kiểm tra là 0 đồng.'));
    const retrieve = vi.fn(async () => [{ id: 'kb#1', title: 'Phí', audience: 'ALL' as const, text: 'Giá kiểm tra là 0 đồng.', score: 0.8 }]);
    const { app, dataDir } = buildApp({ rag: { promptBudgetTokens: 10, chunkTokens: 400, overlapTokens: 50, topK: 4, minScore: 0.45, retryMs: 60000 } },
      llm.fetchImpl, { retrieve });
    const token = accessToken(42, 4);
    await app.request('/api/assistant/v1/consent', { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ granted: true }) });
    const response = await app.request('/api/assistant/v1/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'chào' }, { role: 'assistant', content: 'Chào bạn' }, { role: 'user', content: 'phí kiểm tra?' }] }),
    });
    await response.text();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(retrieve).toHaveBeenCalledWith('CUSTOMER', 'phí kiểm tra?');
    const system = (llm.calls[0].body.messages as { role: string; content: string }[])[0].content;
    expect(system).toContain('Giá kiểm tra là 0 đồng.');
    const file = readdirSync(dataDir).find((name) => name.startsWith('llm_calls-'))!;
    expect(JSON.parse(readFileSync(join(dataDir, file), 'utf8').trim()).kb_chunks).toEqual([{ id: 'kb#1', score: 0.8 }]);
  });

  it('answers without documents when retrieval fails', async () => {
    const llm = fakeLlm(() => okStream());
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { app } = buildApp({ rag: { promptBudgetTokens: 10, chunkTokens: 400, overlapTokens: 50, topK: 4, minScore: 0.45, retryMs: 60000 } },
      llm.fetchImpl, { retrieve: async () => { throw new Error('embed down'); } });
    const response = await app.request('/api/assistant/v1/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken(42, 4)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'phí?' }] }),
    });
    expect(response.status).toBe(200);
    expect((llm.calls[0].body.messages as { content: string }[])[0].content).toContain('Không tìm thấy tài liệu liên quan');
    warn.mockRestore();
  });

  it('does not retrieve while the KB fits the prompt', async () => {
    const retrieve = vi.fn(async () => []);
    const { app } = buildApp({}, fakeLlm(() => okStream()).fetchImpl, { retrieve });
    await (await app.request('/api/assistant/v1/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken(42, 4)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'phí?' }] }),
    })).text();
    expect(retrieve).not.toHaveBeenCalled();
  });
});

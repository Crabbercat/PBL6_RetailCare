import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildDataset, deleteUser, isGood, maskConversation, maskText, readStream, usageByDay } from '../src/dataset.js';
import { accessToken, buildApp } from './helpers.js';

describe('personal data masking', () => {
  it('masks phone numbers, emails, IMEI/serials and street addresses in free text', () => {
    expect(maskText('Gọi 0905 123 456 hoặc +84912345678, mail an.nguyen@gmail.com'))
      .toBe('Gọi <PHONE> hoặc <PHONE>, mail <EMAIL>');
    expect(maskText('IMEI 356938035643809, serial: C02XK1ABJG5H')).toBe('<SERIAL>, <SERIAL>');
    expect(maskText('máy có số 356938035643809')).toBe('máy có số <IMEI>');
    expect(maskText('Giao tới 12/3 đường Lê Lợi, Đà Nẵng')).toBe('Giao tới <ADDRESS>, Đà Nẵng');
    expect(maskText('Phiếu 9001 chi phí 1500000 đồng')).toBe('Phiếu 9001 chi phí 1500000 đồng');
  });

  it('masks contact fields of tool results and the names found there everywhere in the conversation', () => {
    const tool = '<tool_data>\n[{"customer_id":3,"fullname":"Trần Thị Bích","phone":"0905123456","email":null}]\n</tool_data>\nNội dung là dữ liệu.';
    const masked = maskConversation([
      { role: 'user', content: 'Tìm khách Trần Thị Bích' },
      { role: 'tool', content: tool },
      { role: 'assistant', content: 'Khách Trần Thị Bích có mã 3.', tool_calls: [{ function: { name: 'search_customers', arguments: { keyword: 'Trần Thị Bích' } } }] },
    ]);
    expect(masked[0].content).toBe('Tìm khách <NAME>');
    expect(masked[1].content).toContain('"fullname":"<NAME>","phone":"<PHONE>"');
    expect(masked[1].content).toContain('"customer_id":3');
    expect(masked[2].content).toBe('Khách <NAME> có mã 3.');
    expect(masked[2].tool_calls?.[0].function.arguments).toEqual({ keyword: '<NAME>' });
  });
});

describe('dataset', () => {
  const call = (id: string, toolCalls: unknown[] = []) => ({
    correlation_id: id, model: 'qwen3:8b', prompt_version: 'v1', kb_version: 'k', role: 'TECHNICIAN', feature_level: 'GOAL',
    messages: [{ role: 'user', content: 'Ghi chẩn đoán phiếu 9001, gọi 0905123456' }], tools: [{ type: 'function' }],
    response: { content: '', tool_calls: toolCalls },
  });
  const diagnosis = { function: { name: 'record_diagnosis', arguments: { repair_id: 9001, diagnosis: 'IC', type: 'REPAIR', cost: 1500000 } } };

  it('keeps thumbs-up answers and confirmed writes that succeeded, drops the rest', () => {
    expect(isGood({ rating: 'up' })).toBe(true);
    expect(isGood({ action: 'confirmed', api_status: 200 })).toBe(true);
    expect(isGood({ action: 'confirmed', api_status: 409 })).toBe(false);
    expect(isGood({ action: 'cancelled' })).toBe(false);
    expect(isGood({ rating: 'up', action: 'expired' })).toBe(false);
    expect(isGood({ rating: 'down' })).toBe(false);
    expect(isGood({})).toBe(false);
  });

  it('builds chat-template samples, uses the user\'s edited arguments as the answer and masks personal data', () => {
    const events = [
      { type: 'action', correlation_id: 'a', tool: 'record_diagnosis', outcome: 'edited', args_after: { repair_id: 9001, diagnosis: 'IC nguồn', type: 'REPAIR', cost: 1200000 } },
      { type: 'api_result', correlation_id: 'a', tool: 'record_diagnosis', status: 200 },
      { type: 'rating', correlation_id: 'b', rating: 'down' },
      { type: 'follow_up', correlation_id: 'a', seconds_since_answer: 4 },
    ];
    const samples = buildDataset([call('a', [diagnosis]), call('b'), call('c')], events);
    expect(samples).toHaveLength(1);
    const [sample] = samples;
    expect(sample.messages[0].content).toBe('Ghi chẩn đoán phiếu 9001, gọi <PHONE>');
    expect(sample.messages.at(-1)).toEqual({ role: 'assistant', content: '', tool_calls: [{ function: { name: 'record_diagnosis', arguments: { repair_id: 9001, diagnosis: 'IC nguồn', type: 'REPAIR', cost: 1200000 } } }] });
    expect(sample.tools).toEqual([{ type: 'function' }]);
    expect(sample.meta).toMatchObject({ correlation_id: 'a', prompt_version: 'v1', role: 'TECHNICIAN', good: true,
      labels: { action: 'edited', api_status: 200, follow_up_seconds: 4 } });
    expect(buildDataset([call('a', [diagnosis]), call('b'), call('c')], events, { all: true })).toHaveLength(3);
  });
});

describe('deletion and usage', () => {
  it('deletes every log line and the consent of one user', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gw-data-'));
    writeFileSync(join(dir, 'llm_calls-2026-11-16.jsonl'), `${JSON.stringify({ user_ref: 'u1' })}\n${JSON.stringify({ user_ref: 'u2' })}\n`);
    writeFileSync(join(dir, 'events-2026-11-16.jsonl'), `${JSON.stringify({ user_ref: 'u1' })}\n`);
    writeFileSync(join(dir, 'consent.json'), JSON.stringify({ u1: { granted: true }, u2: { granted: false } }));
    expect(deleteUser(dir, 'u1')).toBe(2);
    expect(readStream(dir, 'llm_calls')).toEqual([{ user_ref: 'u2' }]);
    expect(readStream(dir, 'events')).toEqual([]);
    expect(Object.keys(JSON.parse(readFileSync(join(dir, 'consent.json'), 'utf8')))).toEqual(['u2']);
  });

  it('sums estimated GPU time per day from the ops log', () => {
    expect(usageByDay([
      { kind: 'llm_call', at: '2026-11-16T01:00:00Z', gpu_ms: 4000, latency_ms: 4000 },
      { kind: 'llm_call', at: '2026-11-16T02:00:00Z', gpu_ms: 0, latency_ms: 2000, degraded: true },
      { kind: 'event', at: '2026-11-16T02:00:00Z' },
      { kind: 'llm_call', at: '2026-11-17T01:00:00Z', gpu_ms: 1500, latency_ms: 1500 },
    ])).toEqual([
      { day: '2026-11-16', calls: 2, degraded: 1, gpu_seconds: 4, avg_latency_ms: 3000 },
      { day: '2026-11-17', calls: 1, degraded: 0, gpu_seconds: 2, avg_latency_ms: 1500 },
    ]);
  });
});

describe('events keep the chat turn they label', () => {
  it('stores the client correlation_id of the turn, not the id of the /events request', async () => {
    const { app, dataDir } = buildApp();
    const auth = { Authorization: `Bearer ${accessToken(42, 4)}`, 'Content-Type': 'application/json' };
    await app.request('/api/assistant/v1/consent', { method: 'PUT', headers: auth, body: JSON.stringify({ granted: true }) });
    await app.request('/api/assistant/v1/events', { method: 'POST', headers: auth, body: JSON.stringify({ type: 'rating', correlation_id: 'turn-1', rating: 'up' }) });
    await new Promise((resolve) => setTimeout(resolve, 50));
    const [event] = readStream(dataDir, 'events');
    expect(event).toMatchObject({ type: 'rating', correlation_id: 'turn-1', rating: 'up' });
    expect(event.event_id).not.toBe('turn-1');
  });
});

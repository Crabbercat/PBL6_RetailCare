import { describe, expect, it } from 'vitest';
import { LlmHealth } from '../src/health.js';
import { accessToken, buildApp, fakeLlm, okStream } from './helpers.js';

const OPTIONS = { intervalMs: 1000, timeoutMs: 100, activeWindowMs: 10_000, retryAfterMs: 5000 };
const target = { baseUrl: 'https://modal.example', model: 'qwen3:8b', apiKey: 'k' };

describe('LlmHealth', () => {
  it('checks only while the assistant is in use, so an idle Modal container can scale to zero', async () => {
    let clock = 0;
    const llm = fakeLlm(() => new Response('{"models":[]}'));
    const health = new LlmHealth(target, OPTIONS, true, llm.fetchImpl, () => clock);
    await health.tick();
    expect(llm.calls).toHaveLength(0);
    health.touch();
    clock = 5000;
    await health.tick();
    expect(llm.calls[0]).toMatchObject({ url: 'https://modal.example/api/tags' });
    expect(llm.calls[0].headers.authorization).toBe('Bearer k');
    expect(health.value).toBe('ok');
    clock = 20_000;
    await health.tick();
    expect(llm.calls).toHaveLength(1);
  });

  it('drops to MVP while down with a fallback, and restores the level when the model is back', async () => {
    let clock = 0;
    let up = false;
    const llm = fakeLlm(() => new Response('', { status: up ? 200 : 503 }));
    const health = new LlmHealth(target, OPTIONS, true, llm.fetchImpl, () => clock);
    await health.check();
    expect(health.value).toBe('degraded');
    expect(health.effectiveLevel('GOAL')).toBe('MVP');
    expect(health.skipPrimary()).toBe(true);
    clock = 6000;
    expect(health.skipPrimary()).toBe(false);
    up = true;
    await health.check();
    expect(health.effectiveLevel('GOAL')).toBe('GOAL');
    expect(health.value).toBe('ok');
  });

  it('without a fallback reports unavailable and keeps trying the main model', async () => {
    const health = new LlmHealth(target, OPTIONS, false, fakeLlm(() => { throw new Error('down'); }).fetchImpl);
    await health.check();
    expect(health.value).toBe('unavailable');
    expect(health.effectiveLevel('GOAL')).toBe('GOAL');
    expect(health.skipPrimary()).toBe(false);
  });
});

describe('Gateway with an unhealthy main model', () => {
  const fallback = { fallbackLlm: { baseUrl: 'http://ollama:11434', model: 'qwen3:1.7b' }, featureLevel: { TECHNICIAN: 'GOAL', CUSTOMER: 'GOAL' } };
  const chat = (app: ReturnType<typeof buildApp>['app']) => app.request('/api/assistant/v1/chat', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken(7, 3)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: 'chào' }] }),
  });

  it('serves later turns from the fallback without waiting for the main model again, and says MVP in /config', async () => {
    const llm = fakeLlm((call) => (call.url.startsWith('https://modal.example') ? new Response('', { status: 503 }) : okStream()));
    const { app } = buildApp(fallback, llm.fetchImpl);
    expect((await chat(app)).headers.get('x-assistant-feature-level')).toBe('MVP');
    const mainCalls = () => llm.calls.filter((call) => call.url === 'https://modal.example/api/chat').length;
    expect(mainCalls()).toBe(1);
    await (await chat(app)).text();
    expect(mainCalls()).toBe(1);
    const config = await (await app.request('/api/assistant/v1/config', { headers: { Authorization: `Bearer ${accessToken(7, 3)}` } })).json();
    expect(config).toMatchObject({ feature_level: 'MVP', configured_feature_level: 'GOAL', llm_status: 'degraded' });
  });
});

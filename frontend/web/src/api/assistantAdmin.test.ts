import { errorMessage } from './errorMessages';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { checkSteveLlmTarget, getSteveLlmTarget, updateSteveLlmTarget } from './assistantAdmin';

vi.mock('./authFetch', () => ({
	authFetch: vi.fn(),
}));

import { authFetch } from './authFetch';

const mockAuthFetch = vi.mocked(authFetch);

describe('assistantAdmin API', () => {
	beforeAll(() => {
		vi.stubGlobal('__ASSISTANT_CONFIG__', { assistantUrl: 'http://localhost:8090' });
	});

	afterAll(() => {
		vi.unstubAllGlobals();
	});

	afterEach(() => {
		mockAuthFetch.mockReset();
	});

	it('fetches current Steve LLM target from assistant gateway', async () => {
		mockAuthFetch.mockResolvedValueOnce(new Response(JSON.stringify({
			base_url: 'http://host.docker.internal:11434',
			model: 'qwen3:8b',
			has_api_key: true,
			llm_status: 'ok',
		}), { status: 200 }));

		const target = await getSteveLlmTarget();
		expect(target).toEqual({
			base_url: 'http://host.docker.internal:11434',
			model: 'qwen3:8b',
			has_api_key: true,
			llm_status: 'ok',
		});
		expect(mockAuthFetch).toHaveBeenCalledWith(
			expect.stringMatching(/\/api\/assistant\/v1\/admin\/llm-target$/),
			expect.objectContaining({ headers: expect.objectContaining({ 'Content-Type': 'application/json' }) }),
		);
	});

	it('posts check payload and hides raw gateway diagnostics on failure', async () => {
		mockAuthFetch.mockResolvedValueOnce(new Response(JSON.stringify({
			code: 'LLM_CHECK_FAILED',
			message: 'API key sai (401)',
		}), { status: 502 }));

		await expect(checkSteveLlmTarget({
			base_url: 'http://localhost:11434',
			model: 'qwen3:8b',
			api_key: 'bad',
		})).rejects.toThrow(errorMessage(502));
	});

	it('puts updated LLM target', async () => {
		mockAuthFetch.mockResolvedValueOnce(new Response(JSON.stringify({
			base_url: 'http://localhost:11434',
			model: 'llama3',
			has_api_key: false,
			llm_status: 'ok',
		}), { status: 200 }));

		const updated = await updateSteveLlmTarget({
			base_url: 'http://localhost:11434',
			model: 'llama3',
			clear_api_key: true,
		});
		expect(updated.model).toBe('llama3');
		expect(mockAuthFetch).toHaveBeenCalledWith(
			expect.stringMatching(/\/api\/assistant\/v1\/admin\/llm-target$/),
			expect.objectContaining({
				method: 'PUT',
				body: JSON.stringify({ base_url: 'http://localhost:11434', model: 'llama3', clear_api_key: true }),
			}),
		);
	});
});

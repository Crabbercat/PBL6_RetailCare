import { authFetch } from './authFetch';

const BASE_PATH = '/api/assistant/v1/admin';

export type SteveLlmTarget = {
	base_url: string;
	model: string;
	has_api_key: boolean;
	llm_status: 'unknown' | 'ok' | 'degraded' | 'unavailable';
};

export type SteveLlmCheckResult = {
	ok: boolean;
	base_url: string;
	model: string;
};

export type SteveLlmUpdatePayload = {
	base_url: string;
	model: string;
	api_key?: string;
	clear_api_key?: boolean;
};

function assistantAdminUrl(path: string): string {
	const base = __ASSISTANT_CONFIG__.assistantUrl.replace(/\/+$/, '');
	return `${base}${BASE_PATH}${path}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await authFetch(assistantAdminUrl(path), {
		...init,
		headers: {
			'Content-Type': 'application/json',
			...init?.headers,
		},
	});
	const body = await response.json().catch(() => null) as { message?: string; code?: string } | null;
	if (!response.ok) {
		throw new Error(body?.message ?? `Assistant Gateway trả mã ${response.status}`);
	}
	return body as T;
}

export function getSteveLlmTarget(): Promise<SteveLlmTarget> {
	return request<SteveLlmTarget>('/llm-target');
}

export function checkSteveLlmTarget(payload: SteveLlmUpdatePayload): Promise<SteveLlmCheckResult> {
	return request<SteveLlmCheckResult>('/llm-target/check', {
		method: 'POST',
		body: JSON.stringify(payload),
	});
}

export function updateSteveLlmTarget(payload: SteveLlmUpdatePayload): Promise<SteveLlmTarget> {
	return request<SteveLlmTarget>('/llm-target', {
		method: 'PUT',
		body: JSON.stringify(payload),
	});
}

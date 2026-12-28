import { connectionError, errorMessage } from './errorMessages';
const DEFAULT_TIMEOUT_MS = 15000;

function requestId() {
	return typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

export async function apiRequest(input: RequestInfo | URL, init: RequestInit = {}) {
	const controller = new AbortController();
	const timeoutMs = Number(import.meta.env.VITE_API_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS);
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	const headers = new Headers(init.headers);
	if (!headers.has('X-Request-ID')) headers.set('X-Request-ID', requestId());

	const forwardAbort = () => controller.abort();
	if (init.signal) {
		if (init.signal.aborted) controller.abort();
		else init.signal.addEventListener('abort', forwardAbort, { once: true });
	}

	try {
		return await fetch(input, { ...init, headers, signal: controller.signal });
	} catch (error) {
		if (!init.signal?.aborted && controller.signal.aborted) {
			throw new Error(errorMessage(408));
		}
		if (init.signal?.aborted) throw error;
		throw new Error(connectionError);
	} finally {
		clearTimeout(timer);
		init.signal?.removeEventListener('abort', forwardAbort);
	}
}

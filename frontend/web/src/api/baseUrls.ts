// Production can use a same-origin reverse proxy (`/api/...`). Local development
// uses the standalone Gateway port unless VITE_API_GATEWAY_URL overrides it.
const gatewayApiBaseUrl = import.meta.env.VITE_API_GATEWAY_URL
	?? (import.meta.env.PROD ? '' : 'http://localhost:8083');

function appendPath(baseUrl: string, path: string) {
	const base = baseUrl.replace(/\/+$/, '');
	const suffix = path.replace(/^\/+/, '');
	if (!base) return suffix ? `/${suffix}` : '/';
	return suffix ? `${base}/${suffix}` : base;
}

export function salesApiUrl(path: string) {
	return appendPath(gatewayApiBaseUrl, `api/v1/sales/${path.replace(/^\/+/, '')}`);
}

export function salesV1ApiUrl(path: string) {
	return appendPath(gatewayApiBaseUrl, `api/v1/sales/${path.replace(/^\/+/, '')}`);
}

export function inventoryApiUrl(path: string) {
	const suffix = path.replace(/^\/+/, '');
	return appendPath(gatewayApiBaseUrl, suffix ? `api/inventory/${suffix}` : 'api/inventory');
}

export function catalogApiUrl(path: string) {
	return appendPath(gatewayApiBaseUrl, `api/catalog/${path.replace(/^\/+/, '')}`);
}

export function catalogAssetUrl(path: string | null | undefined) {
	if (!path) return undefined;
	if (/^https?:\/\//i.test(path) || !path.startsWith('/')) return path;
	return appendPath(gatewayApiBaseUrl, path);
}

export function identityApiUrl(path: string) {
	return appendPath(gatewayApiBaseUrl, `api/v1/identity/${path.replace(/^\/+/, '')}`);
}

export function repairApiUrl(path: string) {
	return appendPath(gatewayApiBaseUrl, `api/repair/${path.replace(/^\/+/, '')}`);
}

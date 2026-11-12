// Production can use a same-origin reverse proxy (`/api/...`). Local development
// keeps the existing Gateway port unless VITE_API_GATEWAY_URL overrides it.
const gatewayApiBaseUrl = import.meta.env.VITE_API_GATEWAY_URL
	?? (import.meta.env.PROD ? '' : 'http://localhost:8100');

function appendPath(baseUrl: string, path: string) {
	const base = baseUrl.replace(/\/+$/, '');
	const suffix = path.replace(/^\/+/, '');
	if (!base) return suffix ? `/${suffix}` : '/';
	return suffix ? `${base}/${suffix}` : base;
}

export function salesApiUrl(path: string) {
	return appendPath(gatewayApiBaseUrl, `api/v1/sales/${path.replace(/^\/+/, '')}`);
}

export function inventoryApiUrl(path: string) {
	const resourcePath = path.replace(/^\/+/, '');
	const basePath = 'api/v1/inventory';
	return appendPath(gatewayApiBaseUrl, resourcePath ? `${basePath}/${resourcePath}` : basePath);
}

export function procurementApiUrl(path: string) {
	return appendPath(gatewayApiBaseUrl, `api/v1/procurement/${path.replace(/^\/+/, '')}`);
}

export function catalogApiUrl(path: string) {
	return appendPath(gatewayApiBaseUrl, `api/v1/catalog/${path.replace(/^\/+/, '')}`);
}

export function identityApiUrl(path: string) {
	return appendPath(gatewayApiBaseUrl, `api/v1/identity/${path.replace(/^\/+/, '')}`);
}

export function repairApiUrl(path: string) {
	return appendPath(gatewayApiBaseUrl, `api/v1/repair/${path.replace(/^\/+/, '')}`);
}

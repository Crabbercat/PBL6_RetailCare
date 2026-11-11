const gatewayApiBaseUrl = import.meta.env.VITE_API_GATEWAY_URL ?? 'http://localhost:8083';

function appendPath(baseUrl: string, path: string) {
	return `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

export function salesApiUrl(path: string) {
	return appendPath(gatewayApiBaseUrl, `api/sales/${path.replace(/^\/+/, '')}`);
}

export function inventoryApiUrl(path: string) {
	return appendPath(gatewayApiBaseUrl, `api/inventory/${path.replace(/^\/+/, '')}`);
}

export function procurementApiUrl(path: string) {
	return appendPath(gatewayApiBaseUrl, `api/procurement/${path.replace(/^\/+/, '')}`);
}

export function catalogApiUrl(path: string) {
	return appendPath(gatewayApiBaseUrl, `api/catalog/${path.replace(/^\/+/, '')}`);
}

export function identityApiUrl(path: string) {
	return appendPath(gatewayApiBaseUrl, `api/identity/${path.replace(/^\/+/, '')}`);
}

export function repairApiUrl(path: string) {
	return appendPath(gatewayApiBaseUrl, `api/repair/${path.replace(/^\/+/, '')}`);
}

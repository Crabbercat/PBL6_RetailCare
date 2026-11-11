const gatewayApiBaseUrl = import.meta.env.VITE_API_GATEWAY_URL ?? 'http://localhost:8100';

function appendPath(baseUrl: string, path: string) {
	return `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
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

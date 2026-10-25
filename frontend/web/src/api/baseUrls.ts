const salesApiBaseUrl = import.meta.env.VITE_SALES_API_URL ?? 'http://localhost:8080';
const inventoryApiBaseUrl = import.meta.env.VITE_INVENTORY_API_URL ?? 'http://localhost:8082';

function appendPath(baseUrl: string, path: string) {
	return `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

export function salesApiUrl(path: string) {
	return appendPath(salesApiBaseUrl, `api/${path.replace(/^\/+/, '')}`);
}

export function inventoryApiUrl(path: string) {
	return appendPath(inventoryApiBaseUrl, path);
}

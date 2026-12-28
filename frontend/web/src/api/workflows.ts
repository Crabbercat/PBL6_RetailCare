import { readApi } from './errorMessages';
import { authFetch } from './authFetch';
import { identityApiUrl, salesApiUrl, catalogApiUrl } from './baseUrls';

export async function call<T>(service: 'identity' | 'sales' | 'catalog', path: string, method = 'GET', data?: object) {
  const url = {identity: identityApiUrl, sales: salesApiUrl, catalog: catalogApiUrl}[service];
  const response = await authFetch(url(path), {method, body: data ? JSON.stringify(data) : undefined});
  return readApi<T>(response, path, 'null');
}

export type CaseActivity = {
  notes: {author_id:number; body:string; action:string; created_at:string}[];
  lines: {order_item_id:number; quantity:number; disposition:string}[];
};

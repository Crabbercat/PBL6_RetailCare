import { authFetch } from './authFetch';
import { identityApiUrl, salesApiUrl, catalogApiUrl } from './baseUrls';

export async function call<T>(service: 'identity' | 'sales' | 'catalog', path: string, method = 'GET', data?: object) {
  const url = {identity: identityApiUrl, sales: salesApiUrl, catalog: catalogApiUrl}[service];
  const response = await authFetch(url(path), {method, body: data ? JSON.stringify(data) : undefined});
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    throw new Error(problem?.message || problem?.detail || 'Request failed (' + response.status + ')');
  }
  const result = await response.text();
  return (result ? JSON.parse(result) : null) as T;
}

export type CaseActivity = {
  notes: {author_id:number; body:string; action:string; created_at:string}[];
  lines: {order_item_id:number; quantity:number; disposition:string}[];
};

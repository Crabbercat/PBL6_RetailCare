// Only display reviewed messages. Server bodies can contain HTML, SQL or personal data.
const messages: Record<number, string> = {
  400: 'Some details are invalid. Check the information you entered.',
  401: 'Please sign in again to continue.',
  402: 'Payment is required. Check your payment status before paying again.',
  403: 'You do not have permission to perform this action.',
  404: 'We could not find the information you requested. Check the link or reference number.',
  405: 'This action is not supported. Refresh the page to see the available options.',
  406: 'We cannot display the information in the requested format. Refresh the page.',
  408: 'The request timed out. Check your connection and transaction status before trying again.',
  409: 'This information already exists or has changed. Refresh the page before continuing.',
  410: 'This content is no longer available. Return to the list.',
  412: 'The information has changed. Refresh the page before saving.',
  413: 'The upload is too large. Choose a smaller file or shorten the text.',
  414: 'The link is too long. Try a shorter search.',
  415: 'This file format is not supported. Check the file type and try again.',
  422: 'We could not process your information. Check the required fields and their formats.',
  423: 'This record is locked. Please try again later.',
  429: 'Too many requests. Please wait a moment before trying again.',
  500: 'Something went wrong while processing your request. Check whether it went through before trying again.',
  501: 'This feature is not supported yet.',
  502: 'The service returned an invalid response. Please try again later.',
  503: 'The service is temporarily unavailable. Please try again in a few minutes.',
  504: 'The service took too long to respond. Check your transaction status before trying again.',
};

const resources: Record<string, string> = {
  orders: 'order', payments: 'payment', customers: 'customer profile',
  'product-units': 'device', warranties: 'warranty information', products: 'product',
  categories: 'category', notifications: 'notification', 'service-requests': 'repair request',
  'repair-records': 'repair record', 'purchase-orders': 'purchase order', suppliers: 'supplier',
  warehouses: 'warehouse', inventory: 'stock information', 'payment-cases': 'payment case',
};

export function errorMessage(status: number, path = ''): string {
  const parts = path.split('?')[0].split('/');
  if (status === 401 && parts.includes('login')) return 'Incorrect username or password. Please try again.';
  if (status === 409 && parts.includes('register')) return 'This username or email is already in use. Sign in or choose another one.';
  if (status === 400 && path === 'verify') return 'The verification code is invalid or has expired. Check the code or request a new one.';
  if (status === 404) {
    const name = parts.reverse().find(part => Object.prototype.hasOwnProperty.call(resources, part));
    if (name) return 'We could not find the ' + resources[name] + '. Check the reference number or refresh the list.';
  }
  if (status === 409 && parts.includes('checkout')) return 'We could not complete checkout. Check your orders, current prices and available stock before trying again.';
  if (status === 409 && parts.includes('repair-records')) return 'The current repair status does not allow this action. Refresh the repair record.';
  return messages[status] ?? (status >= 500 ? messages[503] : 'We could not complete your request. Check your information or contact support if the problem continues.');
}

export const connectionError = 'We could not connect to the service. Check your internet connection and try again.';
export const invalidData = 'We received data in an unexpected format. Refresh the page or contact support.';

export async function readApi<T>(response: Response, path: string, empty: 'reject' | 'void' | 'null' = 'reject'): Promise<T> {
  if (!response.ok) throw new Error(errorMessage(response.status, path));
  const text = await response.text().catch(() => { throw new Error(connectionError); });
  if (!text.trim() && (response.status === 204 || empty !== 'reject')) {
    return (empty === 'null' ? null : undefined) as T;
  }
  try { return JSON.parse(text) as T; }
  catch { throw new Error(invalidData); }
}

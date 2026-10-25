import 'dotenv/config';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;
const port = Number(process.env.API_PORT ?? 3001);
const temporaryContentPath = fileURLToPath(new URL('./data/catalog.json', import.meta.url));
const schemaTables = [
	'customers', 'orders', 'order_items', 'payments', 'product_units', 'warranties',
];
const primaryKeys = {
	customers: ['customer_id'],
	orders: ['order_id'],
	order_items: ['order_item_id'],
	payments: ['payment_id'],
	product_units: ['unit_id'],
	warranties: ['warranty_id'],
};
const readOnlyFields = {
	orders: ['created_at'],
};

const pool = new Pool({
	host: process.env.PGHOST ?? 'localhost',
	port: Number(process.env.PGPORT ?? 5432),
	database: process.env.PGDATABASE ?? 'Sales',
	user: process.env.PGUSER ?? 'postgres',
	password: process.env.PGPASSWORD,
});

class ApiError extends Error {
	constructor(statusCode, message) {
		super(message);
		this.statusCode = statusCode;
	}
}

function sendJson(response, statusCode, body) {
	response.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
	response.end(JSON.stringify(body));
}

function quoteIdentifier(identifier) {
	return `"${identifier.replace(/"/g, '""')}"`;
}

function readRequestBody(request) {
	return new Promise((resolve, reject) => {
		let body = '';
		request.on('data', (chunk) => {
			body += chunk;
			if (body.length > 1_000_000) {
				reject(new ApiError(413, 'Request body exceeds 1 MB'));
				request.destroy();
			}
		});
		request.on('end', () => {
			try {
				const parsed = JSON.parse(body || '{}');
				if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
					reject(new ApiError(400, 'Request body must be a JSON object'));
					return;
				}
				resolve(parsed);
			} catch (error) {
				reject(error instanceof ApiError ? error : new ApiError(400, 'Request body must contain valid JSON'));
			}
		});
		request.on('error', reject);
	});
}

function mapDatabaseError(error) {
	if (error.code === '23505') return new ApiError(409, 'A record with the same unique value already exists');
	if (error.code === '23503') return new ApiError(409, 'This record is referenced by another database record');
	if (error.code === '23502' || error.code === '22P02' || error.code === '22007') {
		return new ApiError(400, 'A field value is invalid or a required value is missing');
	}
	if (error.code === '42P01' || error.code === '3F000') {
		return new ApiError(503, 'Database tables are not initialized. Run npm run db:init first.');
	}
	if (error.code === 'ECONNREFUSED' || error.code === '28P01' || error.code === '3D000') {
		return new ApiError(503, 'Unable to connect to PostgreSQL. Check PGHOST, PGPORT, PGDATABASE, PGUSER, and PGPASSWORD.');
	}
	return error;
}

async function getTableColumns(collection) {
	const result = await pool.query(
		'SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2',
		['public', collection],
	);
	if (result.rowCount === 0) {
		throw new ApiError(503, `Table "${collection}" is missing. Run npm run db:init first.`);
	}
	return new Set(result.rows.map((row) => row.column_name));
}

async function getAdminRecords(collection, url, id) {
	await getTableColumns(collection);
	const keys = primaryKeys[collection];
	if (id) {
		if (keys.length !== 1) throw new ApiError(400, 'This table uses a composite key');
		const key = keys[0];
		const result = await pool.query(
			`SELECT * FROM ${quoteIdentifier(collection)} WHERE ${quoteIdentifier(key)} = $1`,
			[id],
		);
		if (result.rowCount === 0) throw new ApiError(404, `${collection} record not found`);
		return result.rows[0];
	}

	const allowedFilters = {
		customers: [],
		orders: ['customer_id'],
		order_items: ['order_id'],
		payments: ['order_id'],
		product_units: ['order_item_id', 'customer_id'],
		warranties: ['unit_id'],
	}[collection];
	const filters = [...url.searchParams.entries()];
	if (filters.some(([field]) => !allowedFilters.includes(field))) {
		throw new ApiError(400, `Unsupported filter for ${collection}`);
	}
	const where = filters.map(([field], index) => `${quoteIdentifier(field)} = $${index + 1}`);
	const orderBy = keys.map(quoteIdentifier).join(', ');
	const query = `SELECT * FROM ${quoteIdentifier(collection)}${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY ${orderBy}`;
	const result = await pool.query(query, filters.map(([, value]) => value));
	return result.rows;
}

async function saveAdminRecord(collection, input, id) {
	const columns = await getTableColumns(collection);
	const keys = primaryKeys[collection];
	const record = { ...input };

	for (const key of Object.keys(record)) {
		const generatedPrimaryKey = keys.length === 1 && keys.includes(key);
		if (!columns.has(key) || generatedPrimaryKey || readOnlyFields[collection]?.includes(key)) {
			throw new ApiError(400, `Unknown or read-only field "${key}" for ${collection}`);
		}
	}
	const fieldNames = Object.keys(record);
	if (fieldNames.length === 0) throw new ApiError(400, 'Provide at least one field to save');
	const values = fieldNames.map((key) => record[key]);
	const fields = fieldNames.map(quoteIdentifier);

	let query;
	if (id) {
		if (keys.length !== 1) throw new ApiError(400, 'This table uses a composite key and cannot be updated here');
		const assignments = fields.map((field, index) => `${field} = $${index + 1}`).join(', ');
		values.push(id);
		query = `UPDATE ${quoteIdentifier(collection)} SET ${assignments} WHERE ${quoteIdentifier(keys[0])} = $${values.length} RETURNING *`;
	} else {
		const placeholders = fieldNames.map((_, index) => `$${index + 1}`).join(', ');
		query = `INSERT INTO ${quoteIdentifier(collection)} (${fields.join(', ')}) VALUES (${placeholders}) RETURNING *`;
	}

	const result = await pool.query(query, values);
	if (result.rowCount === 0) throw new ApiError(404, `${collection} record not found`);
	return result.rows[0];
}

async function deleteAdminRecord(collection, url, id) {
	const keys = primaryKeys[collection];
	let where;
	let values;

	if (keys.length > 1) {
		if (!keys.every((key) => url.searchParams.has(key))) {
			throw new ApiError(400, `${keys.join(' and ')} are required`);
		}
		values = keys.map((key) => url.searchParams.get(key));
		where = keys.map((key, index) => `${quoteIdentifier(key)} = $${index + 1}`).join(' AND ');
	} else {
		if (!id) throw new ApiError(400, `${keys[0]} is required`);
		values = [id];
		where = `${quoteIdentifier(keys[0])} = $1`;
	}

	const result = await pool.query(
		`DELETE FROM ${quoteIdentifier(collection)} WHERE ${where} RETURNING 1`,
		values,
	);
	if (result.rowCount === 0) throw new ApiError(404, `${collection} record not found`);
}

async function proxyCatalogRequest(path, query) {
	const baseUrl = process.env.CATALOG_API_BASE_URL;
	if (!baseUrl) {
		throw new ApiError(503, 'Set CATALOG_API_BASE_URL to the Catalog Service URL; the Sales & Warranty service does not read Catalog tables.');
	}
	const endpoint = new URL(path, baseUrl);
	for (const [key, value] of query) endpoint.searchParams.set(key, value);
	let response;
	try {
		response = await fetch(endpoint, { signal: AbortSignal.timeout(5_000) });
	} catch {
		throw new ApiError(503, 'Catalog Service is unavailable; check CATALOG_API_BASE_URL and start the Catalog Service.');
	}
	if (!response.ok) {
		throw new ApiError(502, `Catalog Service returned HTTP ${response.status}`);
	}
	return response.json();
}

async function getIdentityUsers() {
	const baseUrl = process.env.IDENTITY_API_BASE_URL;
	if (!baseUrl) {
		throw new ApiError(503, 'Set IDENTITY_API_BASE_URL to the Identity Service URL to look up user IDs.');
	}
	let response;
	try {
		response = await fetch(new URL('/api/v1/users', baseUrl), {
			signal: AbortSignal.timeout(5_000),
		});
	} catch {
		throw new ApiError(503, 'Identity Service is unavailable; check IDENTITY_API_BASE_URL and start the Identity Service.');
	}
	if (!response.ok) {
		throw new ApiError(502, `Identity Service returned HTTP ${response.status}`);
	}
	return response.json();
}

const server = createServer(async (request, response) => {
	try {
		const url = new URL(request.url ?? '/', `http://localhost:${port}`);
		if (request.method === 'GET' && url.pathname === '/api/health') {
			const result = await pool.query('SELECT current_database() AS database, current_user AS username');
			sendJson(response, 200, { status: 'ok', ...result.rows[0] });
			return;
		}
		if (request.method === 'GET' && url.pathname === '/api/references/identity/users') {
			sendJson(response, 200, await getIdentityUsers());
			return;
		}
		const adminMatch = url.pathname.match(/^\/api\/v1\/([a-z-]+)(?:\/(\d+))?$/);

		if (adminMatch && schemaTables.includes(adminMatch[1].replace(/-/g, '_'))) {
			const [, resource, id] = adminMatch;
			const collection = resource.replace(/-/g, '_');
			if (request.method === 'GET') {
				sendJson(response, 200, await getAdminRecords(collection, url, id));
				return;
			}
			if (request.method === 'POST') {
				sendJson(response, 201, await saveAdminRecord(collection, await readRequestBody(request)));
				return;
			}
			if (request.method === 'PUT' && id) {
				sendJson(response, 200, await saveAdminRecord(collection, await readRequestBody(request), id));
				return;
			}
			if (request.method === 'DELETE') {
				await deleteAdminRecord(collection, url, id);
				response.writeHead(204);
				response.end();
				return;
			}
			sendJson(response, 405, { message: 'Method not allowed for this resource' });
			return;
		}

		if (url.pathname.startsWith('/api/admin/') || url.pathname.startsWith('/api/v1/')) {
			sendJson(response, 404, { message: `Unknown admin resource: ${url.pathname}` });
			return;
		}

		// TEMPORARY adapter: the Catalog Service contract is not checked into this repository.
		if (request.method === 'GET' && url.pathname === '/api/catalog/categories') {
			const path = process.env.CATALOG_CATEGORIES_PATH ?? '/api/v1/categories';
			sendJson(response, 200, await proxyCatalogRequest(path, []));
			return;
		}
		if (request.method === 'GET' && url.pathname === '/api/catalog/products') {
			const path = process.env.CATALOG_PRODUCTS_PATH ?? '/api/v1/products';
			const query = url.searchParams.has('category_id')
				? [['category_id', url.searchParams.get('category_id')]]
				: [];
			sendJson(response, 200, await proxyCatalogRequest(path, query));
			return;
		}

		// TEMPORARY: promotions and reviews have no owning table in the current schema.
		if (request.method === 'GET' && ['/api/catalog/home-content', '/api/catalog/reviews'].includes(url.pathname)) {
			const temporaryContent = JSON.parse(await readFile(temporaryContentPath, 'utf8'));
			sendJson(response, 200, url.pathname.endsWith('reviews')
				? temporaryContent.reviews
				: temporaryContent.homeContent);
			return;
		}

		if (url.pathname.startsWith('/api/catalog/')) {
			sendJson(response, 404, { message: `No catalog API route for ${url.pathname}` });
			return;
		}

		if (url.pathname.startsWith('/api/admin/')) {
			sendJson(response, 404, { message: 'Use the documented Sales & Warranty API under /api/v1.' });
			return;
		}

		if (request.method !== 'GET') {
			sendJson(response, 405, { message: 'Method not allowed' });
			return;
		}
		sendJson(response, 404, { message: `No API route for ${url.pathname}` });
	} catch (error) {
		const apiError = mapDatabaseError(error);
		if (!apiError.statusCode || apiError.statusCode >= 500) console.error('API request failed:', error);
		sendJson(response, apiError.statusCode ?? 500, {
			message: apiError.statusCode ? apiError.message : 'Unexpected server error',
		});
	}
});

pool.on('error', (error) => console.error('Unexpected PostgreSQL pool error:', error));

server.listen(port, () => {
	console.log(`RetailCare API listening on http://localhost:${port}`);
	console.log(`PostgreSQL target: ${process.env.PGHOST ?? 'localhost'}:${process.env.PGPORT ?? 5432}/${process.env.PGDATABASE ?? 'Sales'}`);
});

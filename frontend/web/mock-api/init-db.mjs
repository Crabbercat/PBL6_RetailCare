import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;
const pool = new Pool({
	host: process.env.PGHOST ?? 'localhost',
	port: Number(process.env.PGPORT ?? 5432),
	database: process.env.PGDATABASE ?? 'Sales',
	user: process.env.PGUSER ?? 'postgres',
	password: process.env.PGPASSWORD,
});
const schemaPath = fileURLToPath(new URL('../../../docs/database/sales-schema.sql', import.meta.url));
const tableNames = [
	'customers', 'orders', 'order_items', 'payments', 'product_units', 'warranties',
];
const serialKeys = {
	customers: 'customer_id',
	orders: 'order_id',
	order_items: 'order_item_id',
	payments: 'payment_id',
	product_units: 'unit_id',
	warranties: 'warranty_id',
};

function getTableDefinitions(sql) {
	const definitions = new Map();
	const tablePattern = /CREATE TABLE\s+([a-z_]+)\s*\(([\s\S]*?)\);/gi;
	for (const [, tableName, body] of sql.matchAll(tablePattern)) {
		const columns = [...body.matchAll(/^\s{4}([a-z_]+)\s+(?:SERIAL\b|INT\b|VARCHAR\(|TEXT\b|NUMERIC\(|TIMESTAMP\b|BOOLEAN\b)/gim)]
			.map(([, columnName]) => columnName);
		definitions.set(tableName, columns);
	}
	return definitions;
}

async function initializeDatabase() {
	const client = await pool.connect();
	try {
		const sql = await readFile(schemaPath, 'utf8');
		const definitions = getTableDefinitions(sql);
		if (definitions.size !== tableNames.length) {
			throw new Error(`Expected ${tableNames.length} table definitions in sales-schema.sql, found ${definitions.size}.`);
		}
		const existingResult = await client.query(
			'SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_name = ANY($2)',
			['public', tableNames],
		);
		const existingTables = existingResult.rows.map((row) => row.table_name);
		for (const tableName of existingTables) {
			const columnResult = await client.query(
				'SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2',
				['public', tableName],
			);
			const existingColumns = new Set(columnResult.rows.map((row) => row.column_name));
			const missingColumns = (definitions.get(tableName) ?? []).filter((column) => !existingColumns.has(column));
			if (missingColumns.length > 0) {
				throw new Error(`Table "${tableName}" exists but is missing required columns (${missingColumns.join(', ')}). No SQL was executed; migrate this table explicitly first.`);
			}
		}

		await client.query('BEGIN');
		try {
			if (existingTables.length < tableNames.length) {
				const safeSql = sql.replace(/CREATE TABLE\s+([a-z_]+)\s*\(/gi, 'CREATE TABLE IF NOT EXISTS $1 (');
				await client.query(safeSql);
			}
			const createdResult = await client.query(
				'SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_name = ANY($2)',
				['public', tableNames],
			);
			const createdTables = new Set(createdResult.rows.map((row) => row.table_name));
			if (createdTables.size !== tableNames.length) {
				throw new Error(`Schema verification failed: expected ${tableNames.length} tables, found ${createdTables.size}.`);
			}
			for (const [tableName, idColumn] of Object.entries(serialKeys)) {
				const table = `"${tableName}"`;
				const column = `"${idColumn}"`;
				await client.query(
					`SELECT setval(pg_get_serial_sequence($1, $2), COALESCE(MAX(${column}), 1), MAX(${column}) IS NOT NULL) FROM ${table}`,
					[tableName, idColumn],
				);
			}
			await client.query('COMMIT');
			const addedTables = tableNames.filter((tableName) => !existingTables.includes(tableName));
			if (addedTables.length === 0) {
				console.log(`All ${createdTables.size} Sales & Warranty tables already exist in "${process.env.PGDATABASE ?? 'Sales'}"; ID sequences are synchronized.`);
			} else {
				console.log(`Created ${addedTables.length} missing Sales & Warranty tables and verified all ${createdTables.size} owned tables in "${process.env.PGDATABASE ?? 'Sales'}".`);
			}
			if (existingTables.length > 0) {
				console.log(`Preserved existing tables and data: ${existingTables.sort().join(', ')}.`);
			}
		} catch (error) {
			await client.query('ROLLBACK');
			throw error;
		}
	} finally {
		client.release();
	}
}

initializeDatabase()
	.catch((error) => {
	console.error('Database initialization failed:', error instanceof Error ? error.message : error);
	process.exitCode = 1;
	})
	.finally(() => pool.end());

export type AdminCollection =
	| 'customers'
	| 'orders'
	| 'payments'
	| 'payment_cases'
	| 'product_units'
	| 'warranties';

export type AdminRecord = Record<string, string | number | boolean | null | undefined>;

export type AdminField = {
	name: string;
	label: string;
	type: 'text' | 'textarea' | 'number' | 'email' | 'datetime-local' | 'reference' | 'external-id';
	required?: boolean;
	reference?: AdminCollection;
	help?: string;
};

export type AdminEntity = {
	collection: AdminCollection;
	label: string;
	plural: string;
	idField: string;
	fields: AdminField[];
	columns: string[];
};

const field = (
	name: string,
	label: string,
	type: AdminField['type'] = 'text',
	options: Pick<AdminField, 'required' | 'reference' | 'help'> = {},
): AdminField => ({ name, label, type, ...options });

export const ADMIN_GROUPS: Array<{ label: string; collections: AdminCollection[] }> = [
	{ label: 'Sales', collections: ['customers', 'orders', 'payments', 'payment_cases', 'product_units', 'warranties'] },
];

export const ADMIN_ENTITIES: AdminEntity[] = [
	{
		collection: 'customers', label: 'Customer', plural: 'Customers', idField: 'customer_id',
		fields: [
			field('fullname', 'Full name', 'text', { required: true }),
			field('phone', 'Phone', 'text', { required: true }),
			field('address', 'Address', 'textarea'),
			field('email', 'Email', 'email'),
		],
		columns: ['customer_id', 'user_id', 'fullname', 'phone', 'email', 'address'],
	},
	{
		collection: 'orders', label: 'Order', plural: 'Orders', idField: 'order_id',
		fields: [
			field('customer_id', 'Customer', 'reference', { required: true, reference: 'customers' }),
			field('variant_id', 'Catalog variant ID', 'external-id', { required: true, help: 'Owned by Inventory Service; provide the variant ID.' }),
			field('quantity', 'Quantity', 'number', { required: true }),
			field('unit_price', 'Unit price', 'number', { required: true }),
			field('status', 'Status', 'text', { required: true }),
		],
		columns: ['order_id', 'customer_id', 'created_by', 'total_amount', 'status', 'created_at'],
	},
	{
		collection: 'payments', label: 'Payment', plural: 'Payments', idField: 'payment_id',
		fields: [field('order_id', 'Order ID', 'number', { required: true }), field('amount', 'Amount', 'number', { required: true }), field('method', 'Method', 'text', { required: true }), field('status', 'Status', 'text', { required: true })],
		columns: ['payment_id', 'order_id', 'amount', 'method', 'status', 'paid_at'],
	},
	{
		collection: 'payment_cases', label: 'Payment case', plural: 'Payment cases', idField: 'case_id',
		fields: [field('status', 'Decision', 'text', { required: true }), field('decision_reason', 'Decision reason', 'textarea')],
		columns: ['case_id', 'order_id', 'payment_id', 'type', 'status', 'amount', 'reason', 'decision_reason', 'restocked_at', 'created_at', 'approved_at'],
	},
	{
		collection: 'product_units', label: 'Product unit', plural: 'Product units', idField: 'unit_id',
		fields: [field('order_item_id', 'Order item ID', 'number', { required: true }), field('customer_id', 'Customer ID', 'number'), field('serial_number', 'Serial number', 'text', { required: true }), field('status', 'Status', 'text', { required: true })],
		columns: ['unit_id', 'order_item_id', 'customer_id', 'serial_number', 'sold_at', 'status'],
	},
	{
		collection: 'warranties', label: 'Warranty', plural: 'Warranties', idField: 'warranty_id',
		fields: [field('unit_id', 'Unit ID', 'number', { required: true }), field('type', 'Type'), field('start_date', 'Start date', 'datetime-local'), field('end_date', 'End date', 'datetime-local'), field('status', 'Status')],
		columns: ['warranty_id', 'unit_id', 'type', 'start_date', 'end_date', 'status'],
	},
];

export function getAdminEntity(collection: AdminCollection) {
	const entity = ADMIN_ENTITIES.find((item) => item.collection === collection);
	if (!entity) throw new Error(`Unknown admin collection: ${collection}`);
	return entity;
}

export function getRecordKey(entity: AdminEntity, record: AdminRecord) {
	return String(record[entity.idField]);
}

export function getRecordLabel(entity: AdminEntity, record: AdminRecord) {
	const name = record.fullname ?? record.serial_number ?? record.email ?? record.status;
	return name ? `${name} (#${getRecordKey(entity, record)})` : `#${getRecordKey(entity, record)}`;
}

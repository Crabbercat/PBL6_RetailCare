import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { createInventoryTableRow, createInventoryTransaction, deleteInventoryTableRow, listInventory, listInventoryTable, updateInventoryTableRow, type InventoryRow, type InventoryTable } from '../../api/inventory';
import './Admin.css';

const TABLES: Array<{ key: InventoryTable; label: string }> = [
  { key: 'products', label: 'Products' }, { key: 'categories', label: 'Categories' }, { key: 'product_variants', label: 'Variants' },
  { key: 'product_prices', label: 'Prices' }, { key: 'warehouses', label: 'Warehouses' }, { key: 'inventory', label: 'Inventory' },
  { key: 'inventory_transactions', label: 'Stock transactions' }, { key: 'suppliers', label: 'Suppliers' },
  { key: 'purchase_orders', label: 'Purchase orders' }, { key: 'purchase_order_items', label: 'Purchase order items' },
];

const PRIMARY_KEYS: Record<InventoryTable, string> = {
  categories: 'category_id', products: 'product_id', product_variants: 'variant_id', product_prices: 'price_id', warehouses: 'warehouse_id',
  inventory: 'inventory_id', inventory_transactions: 'transaction_id', suppliers: 'supplier_id', purchase_orders: 'purchase_order_id', purchase_order_items: 'item_id',
};
const IMMUTABLE_COLUMNS = new Set(['updated_at', 'created_at', 'created_by']);
// Purchase orders are read-only in the generic grid. Creation must use the
// typed procurement endpoint so the backend can calculate totals and validate
// all items atomically; it must not accept arbitrary total_amount writes.
const EDITABLE_TABLES = new Set<InventoryTable>(['categories', 'products', 'product_variants', 'product_prices', 'warehouses', 'suppliers']);

function inputType(column: string) {
  if (column.endsWith('_at')) return 'datetime-local';
  if (column === 'price' || column.includes('quantity') || column.endsWith('_id') || column === 'total_amount') return 'number';
  return 'text';
}
function displayValue(value: unknown, column: string) {
  if (value === null || value === undefined || value === '') return '—';
  if (column.endsWith('_at')) { const date = new Date(String(value)); return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('en-US'); }
  return String(value);
}
function formValue(value: unknown, column: string) {
  if (value === null || value === undefined) return '';
  if (inputType(column) === 'datetime-local') { const date = new Date(String(value)); return Number.isNaN(date.getTime()) ? String(value) : new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }
  return String(value);
}
function prepareValue(value: string, column: string) {
  if (value === '') return null;
  if (inputType(column) === 'number') return Number(value);
  if (inputType(column) === 'datetime-local') return new Date(value).toISOString();
  return value;
}

function errorMessage(error: unknown) {
  const text = error instanceof Error ? error.message : 'Unable to save transaction';
  try { return String(JSON.parse(text).message ?? text); } catch { return text; }
}

export default function Inventory() {
  const [selected, setSelected] = useState<InventoryTable>('products');
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [transaction, setTransaction] = useState({ warehouseId: '', variantId: '', quantity: '', type: 'IN' as 'IN' | 'OUT' });
  const [transactionNotice, setTransactionNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const pendingTransaction = useRef<{ fingerprint: string; key: string } | null>(null);

  const load = () => { setError(''); Promise.all([listInventoryTable(selected), listInventory()]).then(([tableRows, inventoryRows]) => { setRows(tableRows); setInventory(inventoryRows); }).catch((e) => setError(e instanceof Error ? e.message : 'Unable to load inventory')); };
  useEffect(load, [selected]);
  const visible = useMemo(() => rows.filter((row) => !search || JSON.stringify(row).toLocaleLowerCase().includes(search.toLocaleLowerCase())), [rows, search]);
  const columns = useMemo(() => visible.length ? Object.keys(visible[0]) : rows.length ? Object.keys(rows[0]) : [], [rows, visible]);
  const primaryKey = PRIMARY_KEYS[selected];
  const editableColumns = columns.filter((column) => column !== primaryKey && !IMMUTABLE_COLUMNS.has(column));

  const openForm = (row?: Record<string, unknown>) => { setEditing(row ?? null); setFormValues(Object.fromEntries(editableColumns.map((column) => [column, formValue(row?.[column], column)]))); setError(''); };
  const closeForm = () => { setEditing(null); setFormValues({}); };
  const saveRow = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true);
    try { const payload = Object.fromEntries(editableColumns.map((column) => [column, prepareValue(formValues[column] ?? '', column)])); if (editing) await updateInventoryTableRow(selected, Number(editing[primaryKey]), payload); else await createInventoryTableRow(selected, payload); closeForm(); load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to save record'); } finally { setSaving(false); }
  };
  const removeRow = async (row: Record<string, unknown>) => {
    if (!window.confirm(`Delete record #${String(row[primaryKey])}?`)) return;
    try { await deleteInventoryTableRow(selected, Number(row[primaryKey])); load(); } catch (e) { setError(e instanceof Error ? e.message : 'Unable to delete record'); }
  };
  const submitTransaction = async () => {
    // Retrying the same form after a lost response must not move stock twice.
    const fingerprint = JSON.stringify(transaction);
    if (pendingTransaction.current?.fingerprint !== fingerprint) pendingTransaction.current = { fingerprint, key: `web-stock:${crypto.randomUUID()}` };
    setSaving(true); setTransactionNotice(null);
    try { await createInventoryTransaction({ idempotencyKey: pendingTransaction.current.key, warehouseId: Number(transaction.warehouseId), variantId: Number(transaction.variantId), quantity: Number(transaction.quantity), type: transaction.type }); pendingTransaction.current = null; setTransactionNotice({ ok: true, text: `Saved: ${transaction.quantity} item(s) of variant ${transaction.variantId} ${transaction.type === 'IN' ? 'added to' : 'removed from'} warehouse ${transaction.warehouseId}.` }); setTransaction({ warehouseId: '', variantId: '', quantity: '', type: 'IN' }); load(); }
    catch (e) { setTransactionNotice({ ok: false, text: `Not saved: ${errorMessage(e)}` }); } finally { setSaving(false); }
  };

  return <div className="admin-page">
    <aside className="admin-sidebar"><div className="admin-sidebar__brand"><strong>RetailCare</strong><span>Operations</span></div><nav className="admin-nav"><Link className="admin-nav__item" to="/admin">Sales administration</Link>{TABLES.map((table) => <button className={`admin-nav__item${selected === table.key ? ' is-active' : ''}`} key={table.key} onClick={() => { setSelected(table.key); setSearch(''); closeForm(); }}>{table.label}</button>)}</nav></aside>
    <main className="admin-main"><header className="admin-topbar"><div><p className="admin-eyebrow">Catalog &amp; inventory</p><h1>Operations workspace</h1></div></header><div className="admin-content">
      {error && <p className="admin-alert" role="alert">{error}</p>}
      <section className="admin-workspace"><div className="admin-workspace__header"><div><h2>{TABLES.find((table) => table.key === selected)?.label}</h2><p className="admin-muted">Create, edit, delete and search records.</p></div>{EDITABLE_TABLES.has(selected) && <button className="admin-button admin-button--primary" onClick={() => openForm()}>Add record</button>}</div><div className="admin-table-toolbar"><div className="admin-search"><input placeholder="Search records..." value={search} onChange={(e) => setSearch(e.target.value)} /></div><span>{visible.length} of {rows.length} records</span></div>{visible.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr>{columns.map((column) => <th key={column}>{column.replace(/_/g, ' ')}</th>)}{EDITABLE_TABLES.has(selected) && <th>Actions</th>}</tr></thead><tbody>{visible.map((row, index) => <tr key={String(row[primaryKey] ?? index)}>{columns.map((column) => <td key={column}>{displayValue(row[column], column)}</td>)}{EDITABLE_TABLES.has(selected) && <td className="admin-table__actions"><button className="admin-icon-button" onClick={() => openForm(row)}>Edit</button><button className="admin-icon-button admin-icon-button--danger" onClick={() => void removeRow(row)}>Delete</button></td>}</tr>)}</tbody></table></div> : <p className="admin-empty">No records available.</p>}</section>
      <section className="admin-workspace"><div className="admin-workspace__header"><div><h2>Stock transaction</h2><p className="admin-muted">Receive or issue stock from a warehouse.</p></div></div><div className="admin-form-grid inventory-transaction-form"><label className="admin-field">Warehouse ID<input type="number" min="1" value={transaction.warehouseId} onChange={(e) => setTransaction({ ...transaction, warehouseId: e.target.value })} /></label><label className="admin-field">Variant ID<input type="number" min="1" value={transaction.variantId} onChange={(e) => setTransaction({ ...transaction, variantId: e.target.value })} /></label><label className="admin-field">Quantity<input type="number" min="1" value={transaction.quantity} onChange={(e) => setTransaction({ ...transaction, quantity: e.target.value })} /></label><label className="admin-field">Type<select value={transaction.type} onChange={(e) => setTransaction({ ...transaction, type: e.target.value as 'IN' | 'OUT' })}><option value="IN">Stock in</option><option value="OUT">Stock out</option></select></label><button className="admin-button admin-button--primary" aria-busy={saving} disabled={saving || ![transaction.warehouseId, transaction.variantId, transaction.quantity].every(value => Number.isInteger(Number(value)) && Number(value) > 0 && Number(value) <= 2147483647)} onClick={() => void submitTransaction()}>Save transaction</button></div>{transactionNotice && <p className={transactionNotice.ok ? 'admin-success' : 'admin-alert'} role={transactionNotice.ok ? 'status' : 'alert'}>{transactionNotice.text}</p>}<p className="admin-form-note">Current inventory rows: {inventory.length}</p></section>
    </div></main>
    {editing !== null || Object.keys(formValues).length > 0 ? <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) closeForm(); }}><section className="admin-modal" role="dialog" aria-modal="true"><header className="admin-modal__header"><div><p className="admin-eyebrow">Catalog &amp; inventory</p><h2>{editing ? 'Edit record' : 'Add record'}</h2></div><button className="admin-icon-button" onClick={closeForm} disabled={saving}>×</button></header><form onSubmit={(event) => void saveRow(event)}><div className="admin-form-grid">{editableColumns.map((column) => <label className="admin-field" key={column}><span>{column.replace(/_/g, ' ')}</span><input type={inputType(column)} step={inputType(column) === 'number' ? 'any' : undefined} value={formValues[column] ?? ''} onChange={(e) => setFormValues((current) => ({ ...current, [column]: e.target.value }))} /></label>)}</div><p className="admin-form-note">Primary key is generated by the database and cannot be edited.</p><footer className="admin-modal__actions"><button type="button" className="admin-button" onClick={closeForm}>Cancel</button><button type="submit" className="admin-button admin-button--primary" disabled={saving || !editableColumns.length}>{saving ? 'Saving...' : 'Save record'}</button></footer></form></section></div> : null}
  </div>;
}

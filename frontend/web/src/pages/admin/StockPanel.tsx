import { useEffect, useRef, useState, type FormEvent } from 'react';
import { getProducts } from '../../api/catalog';
import { createInventoryTransaction, listInventoryRecords, listInventoryTransactions, listWarehouseOptions } from '../../api/inventory';
import { plain, ProductCell, ProductSearch, toVariants, type Variant } from './ProductPicker';
import './StockPanel.css';

type Stock = { inventory_id: number; warehouse_id: number; variant_id: number; quantity: number; updated_at: string | null };
type Movement = { transaction_id: number; warehouse_id: number; variant_id: number; quantity: number; type: string; created_by: number | null; idempotency_key: string | null; order_id: number | null };
type Warehouse = { warehouse_id: number; name: string; status: string | null };

const PAGE_SIZE = 20;
const TYPE_LABELS: Record<string, string> = { IN: 'Stock in', OUT: 'Stock out', SEED_OPENING: 'Opening stock' };

function errorMessage(error: unknown) {
  const text = error instanceof Error ? error.message : 'Unable to save transaction';
  try { return String(JSON.parse(text).message ?? text); } catch { return text; }
}

function source(row: Movement) {
  if (row.order_id !== null) return 'Customer order #' + row.order_id;
  const receipt = /^receipt:([0-9]+):/.exec(row.idempotency_key ?? '');
  return receipt ? 'Purchase order #' + receipt[1] : '—';
}

/** Stock levels or stock history, with the form that moves stock in and out. */
export default function StockPanel({ view }: { view: 'inventory' | 'inventory_transactions' }) {
  const [variants, setVariants] = useState<Variant[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [stock, setStock] = useState<Stock[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [page, setPage] = useState(0);
  const [type, setType] = useState<'IN' | 'OUT'>('IN');
  const [warehouseId, setWarehouseId] = useState('');
  const [variant, setVariant] = useState<Variant>();
  const [quantity, setQuantity] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string }>();
  const pending = useRef<{ fingerprint: string; key: string } | null>(null);

  async function load() {
    setError('');
    try {
      const [products, warehouseRows, stockRows, movementRows] = await Promise.all([getProducts(), listWarehouseOptions(), listInventoryRecords(), listInventoryTransactions()]);
      setVariants(toVariants(products)); setWarehouses(warehouseRows);
      setStock(stockRows as Stock[]); setMovements(movementRows as Movement[]);
    } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => { setSearch(''); setWarehouseFilter(''); setTypeFilter(''); setPage(0); setNotice(undefined); }, [view]);

  const variantById = new Map(variants.map((item) => [item.id, item]));
  const warehouseName = (id: number) => warehouses.find((warehouse) => warehouse.warehouse_id === id)?.name ?? 'Warehouse #' + id;
  const available = variant && warehouseId
    ? stock.filter((row) => row.variant_id === variant.id && row.warehouse_id === Number(warehouseId)).reduce((sum, row) => sum + row.quantity, 0) : undefined;

  const words = plain(search).split(' ').filter(Boolean);
  const matches = (row: { variant_id: number; warehouse_id: number }) => (!warehouseFilter || row.warehouse_id === Number(warehouseFilter))
    && words.every((word) => (variantById.get(row.variant_id)?.search ?? String(row.variant_id)).includes(word));
  const label = (row: Stock) => variantById.get(row.variant_id)?.label ?? '';
  const stockRows = view === 'inventory' ? stock.filter(matches).sort((a, b) => label(a).localeCompare(label(b)) || a.warehouse_id - b.warehouse_id) : [];
  const movementRows = view === 'inventory' ? [] : movements.filter((row) => matches(row) && (!typeFilter || row.type === typeFilter)).sort((a, b) => b.transaction_id - a.transaction_id);
  const count = view === 'inventory' ? stockRows.length : movementRows.length;
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const slice = <T,>(rows: T[]) => rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!variant) { setNotice({ ok: false, text: 'Choose a product first.' }); return; }
    // Retrying the same form after a lost response must not move stock twice.
    const fingerprint = JSON.stringify([type, warehouseId, variant.id, quantity]);
    if (pending.current?.fingerprint !== fingerprint) pending.current = { fingerprint, key: `web-stock:${crypto.randomUUID()}` };
    setSaving(true); setNotice(undefined);
    try {
      await createInventoryTransaction({ idempotencyKey: pending.current.key, warehouseId: Number(warehouseId), variantId: variant.id, quantity: Number(quantity), type });
      pending.current = null;
      setNotice({ ok: true, text: `Saved: ${quantity} × ${variant.label} ${type === 'IN' ? 'added to' : 'removed from'} ${warehouseName(Number(warehouseId))}.` });
      setVariant(undefined); setQuantity(''); setPage(0);
      await load();
    } catch (e) { setNotice({ ok: false, text: `Not saved: ${errorMessage(e)}` }); } finally { setSaving(false); }
  }

  const warehouseOptions = (rows: Warehouse[]) => rows.map((warehouse) => <option key={warehouse.warehouse_id} value={warehouse.warehouse_id}>{warehouse.name}</option>);

  return <>
    <section className="admin-workspace stock-form">
      <div className="admin-workspace__header"><div><h2>Stock transaction</h2><p className="admin-muted">Receive or issue stock from a warehouse.</p></div></div>
      <form className="admin-form-grid inventory-transaction-form" onSubmit={(event) => void submit(event)}>
        <label className="admin-field">Type<select value={type} onChange={(event) => setType(event.target.value as 'IN' | 'OUT')}><option value="IN">Stock in</option><option value="OUT">Stock out</option></select></label>
        <label className="admin-field">Warehouse<select required value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)}>
          <option value="" disabled>Choose warehouse</option>{warehouseOptions(warehouses.filter((warehouse) => warehouse.status !== 'INACTIVE'))}
        </select></label>
        <div className="admin-field--wide">{variant
          ? <div className="admin-field">Product<div className="stock-picked"><ProductCell variant={variant} id={variant.id} />
            <button type="button" className="po-remove" aria-label="Choose another product" onClick={() => setVariant(undefined)}>×</button></div></div>
          : <ProductSearch className="admin-field" label="Product" variants={variants} onPick={setVariant} />}</div>
        <label className="admin-field">Quantity<input required type="number" min="1" max="2147483647" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
          {available !== undefined && <small className="admin-muted">{available} in {warehouseName(Number(warehouseId))} now</small>}</label>
        <div className="stock-submit"><button className="admin-button admin-button--primary" aria-busy={saving} disabled={saving || !variant || !warehouseId || !quantity}>Save transaction</button></div>
      </form>
      {notice && <p className={notice.ok ? 'admin-success' : 'admin-alert'} role={notice.ok ? 'status' : 'alert'}>{notice.text}</p>}
    </section>
    {error && <p className="admin-alert" role="alert">{error}</p>}
    <section className="admin-workspace">
      <div className="admin-workspace__header"><div><h2>{view === 'inventory' ? 'Inventory' : 'Stock transactions'}</h2>
        <p className="admin-muted">{view === 'inventory' ? 'Current stock in each warehouse.' : 'Stock history, newest first.'}</p></div></div>
      <div className="admin-table-toolbar">
        <div className="stock-filters">
          <div className="admin-search"><input aria-label="Search products" placeholder="Search products..." value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} /></div>
          <select aria-label="Filter by warehouse" value={warehouseFilter} onChange={(event) => { setWarehouseFilter(event.target.value); setPage(0); }}><option value="">All warehouses</option>{warehouseOptions(warehouses)}</select>
          {view === 'inventory_transactions' && <select aria-label="Filter by type" value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); setPage(0); }}>
            <option value="">All types</option>{Object.entries(TYPE_LABELS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>}
        </div>
        <span>{count} records</span>
      </div>
      {count > 0 ? <div className="admin-table-wrap"><table className="admin-table stock-table">
        {view === 'inventory'
          ? <><thead><tr><th>Product</th><th>Warehouse</th><th className="stock-num">Quantity</th><th>Updated</th></tr></thead>
            <tbody>{slice(stockRows).map((row) => <tr key={row.inventory_id}>
              <td><ProductCell variant={variantById.get(row.variant_id)} id={row.variant_id} /></td><td>{warehouseName(row.warehouse_id)}</td>
              <td className="stock-num"><strong>{row.quantity}</strong></td><td>{row.updated_at ? new Date(row.updated_at).toLocaleString('en-US') : '—'}</td>
            </tr>)}</tbody></>
          : <><thead><tr><th>ID</th><th>Product</th><th>Warehouse</th><th>Type</th><th className="stock-num">Quantity</th><th>Source</th><th>Created by</th></tr></thead>
            <tbody>{slice(movementRows).map((row) => <tr key={row.transaction_id}>
              <td>{row.transaction_id}</td><td><ProductCell variant={variantById.get(row.variant_id)} id={row.variant_id} /></td><td>{warehouseName(row.warehouse_id)}</td>
              <td>{TYPE_LABELS[row.type] ?? row.type}</td><td className={'stock-num ' + (row.type === 'OUT' ? 'stock-out' : 'stock-in')}><strong>{row.type === 'OUT' ? '−' : '+'}{row.quantity}</strong></td>
              <td>{source(row)}</td><td>{row.created_by === null ? '—' : 'User #' + row.created_by}</td>
            </tr>)}</tbody></>}
      </table></div> : <p className="admin-empty">{loading ? 'Loading…' : 'No records match.'}</p>}
      {pages > 1 && <div className="stock-pages">
        <button type="button" className="admin-button" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button>
        <span>Page {current + 1} of {pages}</span>
        <button type="button" className="admin-button" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>Next</button>
      </div>}
    </section>
  </>;
}

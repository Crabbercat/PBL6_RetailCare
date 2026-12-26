import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { getProducts, type CatalogProduct } from '../../api/catalog';
import { listStockLevels, listWarehouseOptions } from '../../api/inventory';
import { call } from '../../api/workflows';
import './PurchaseOrders.css';

type Order = { purchase_order_id: number; supplier_id: number; created_by: number | null; status: string; total_amount: number };
type Detail = {
  order: { purchase_order_id: number; status: string; warehouse_id: number | null };
  items: { variant_id: number; ordered: number; received: number; line_total: number | null }[];
  history: { id: number; actor_id: number; action: string; variant_id: number | null; quantity: number | null; created_at: string }[];
};
type Supplier = { supplier_id: number; name: string; status: string | null };
type Warehouse = { warehouse_id: number; name: string; status: string | null };
type Variant = { id: number; label: string; search: string; image?: string; price: number | null; stock: number };
type LowStock = { variantId: number; warehouseId: number; quantity: number };
type Line = { variant: Variant; quantity: string; unitPrice: string };

const MAX_RESULTS = 8;
/** Same limit as the "Only N left" label customers see. */
const LOW_STOCK_LIMIT = 5;
const LOW_STOCK_PREVIEW = 5;
const money = (value: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value);
const isActive = (row: { status: string | null }) => row.status !== 'INACTIVE';
/** Lower case without Vietnamese accents, so "dong ho" finds "Đồng hồ". */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();

function toVariants(products: CatalogProduct[]): Variant[] {
  const rows = products.flatMap((product) => {
    if (product.variant_id === null) return [];
    const name = product.variant_name ?? '';
    const label = plain(name).startsWith(plain(product.name)) ? name : [product.name, name].filter(Boolean).join(' – ');
    return [{ product, id: product.variant_id, label }];
  });
  const uses = new Map<string, number>();
  rows.forEach(({ label }) => uses.set(label, (uses.get(label) ?? 0) + 1));
  return rows.map(({ product, id, label }) => ({
    id,
    // The SKU is shown only when two variants would otherwise look the same.
    label: uses.get(label)! > 1 ? `${label} (${product.sku ?? '#' + id})` : label,
    search: plain([label, product.brand, product.sku].filter(Boolean).join(' ')),
    image: product.image, price: product.price, stock: product.quantity,
  })).sort((a, b) => a.label.localeCompare(b.label));
}

function ProductCell({ variant, id, unitPrice, showStock }: { variant?: Variant; id: number; unitPrice?: number; showStock?: boolean }) {
  const price = variant?.price ?? null;
  return <div className="po-product">
    <span className="po-thumb">{variant?.image && <img src={variant.image} alt="" loading="lazy" />}</span>
    <div>
      <strong>{variant?.label ?? 'Variant #' + id}</strong>
      <small>Selling price: {price === null ? 'not set' : money(price)}{showStock && variant && ` · In stock: ${variant.stock}`}</small>
      {price !== null && unitPrice !== undefined && unitPrice >= price && <small className="po-warning">Unit price is not below the selling price</small>}
    </div>
  </div>;
}

function ProductSearch({ variants, onPick }: { variants: Variant[]; onPick: (variant: Variant) => void }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const words = plain(text).split(' ').filter(Boolean);
  const matches = words.length ? variants.filter((variant) => words.every((word) => variant.search.includes(word))) : [];
  const shown = matches.slice(0, MAX_RESULTS);

  function pick(variant: Variant) { onPick(variant); setText(''); setActive(0); input.current?.focus(); }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter') { event.preventDefault(); if (open && shown[active]) pick(shown[active]); }
    else if (event.key === 'Escape') setOpen(false);
    else if (event.key === 'ArrowDown' && shown.length) { event.preventDefault(); setOpen(true); setActive((active + 1) % shown.length); }
    else if (event.key === 'ArrowUp' && shown.length) { event.preventDefault(); setActive((active + shown.length - 1) % shown.length); }
  }

  return <div className="po-search">
    <label>Add products
      <input ref={input} type="search" value={text} placeholder="Type a product name, e.g. iphone 18" autoComplete="off"
        role="combobox" aria-expanded={open && words.length > 0} aria-controls="po-results" aria-activedescendant={open && shown[active] ? 'po-option-' + shown[active].id : undefined}
        onChange={(event) => { setText(event.target.value); setActive(0); setOpen(true); }}
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKeyDown} />
    </label>
    {open && words.length > 0 && <ul id="po-results" className="po-results" role="listbox" onMouseDown={(event) => event.preventDefault()}>
      {shown.map((variant, index) => <li key={variant.id} id={'po-option-' + variant.id} role="option" aria-selected={index === active}
        onMouseEnter={() => setActive(index)} onClick={() => pick(variant)}><ProductCell variant={variant} id={variant.id} showStock /></li>)}
      {!shown.length && <li className="po-hint">No product matches “{text}”.</li>}
      {matches.length > shown.length && <li className="po-hint">{matches.length - shown.length} more. Keep typing to narrow the list.</li>}
    </ul>}
  </div>;
}

/** Purchasing workflow: create an order, approve it, then receive it into the chosen warehouse. */
export default function PurchaseOrders({ canApprove }: { canApprove: boolean }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [lowStock, setLowStock] = useState<LowStock[]>([]);
  const [lowOpen, setLowOpen] = useState(false);
  const [showAllLow, setShowAllLow] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState<Detail>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string }>();

  const form = useRef<HTMLFormElement>(null);

  const loadOrders = async () => setOrders(await call<Order[]>('catalog', '/procurement/purchase-orders'));
  const loadDetail = async (id: number) => setDetail(await call<Detail>('catalog', '/admin/receiving/' + id));

  const loadStock = async () => {
    const [products, stock] = await Promise.all([getProducts(), listStockLevels()]);
    const levels = new Map<string, LowStock>();
    for (const row of stock) {
      const key = row.warehouse_id + ':' + row.variant_id;
      levels.set(key, { variantId: row.variant_id, warehouseId: row.warehouse_id, quantity: (levels.get(key)?.quantity ?? 0) + row.quantity });
    }
    setVariants(toVariants(products));
    setLowStock([...levels.values()].filter((level) => level.quantity <= LOW_STOCK_LIMIT).sort((a, b) => a.quantity - b.quantity || a.variantId - b.variantId));
  };

  async function run(task: () => Promise<string | void>) {
    setBusy(true); setNotice(undefined);
    try { const text = await task(); if (text) setNotice({ ok: true, text }); }
    catch (e) { setNotice({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    void run(async () => {
      const [supplierRows, warehouseRows] = await Promise.all([
        call<Supplier[]>('catalog', '/procurement/suppliers'), listWarehouseOptions(), loadStock(), loadOrders(),
      ]);
      setSuppliers(supplierRows); setWarehouses(warehouseRows);
    });
  }, []);

  const variantOf = (id: number) => variants.find((variant) => variant.id === id);
  const supplierName = (id: number) => suppliers.find((supplier) => supplier.supplier_id === id)?.name ?? 'Supplier #' + id;
  const warehouseName = (id: number) => warehouses.find((warehouse) => warehouse.warehouse_id === id)?.name ?? 'Warehouse #' + id;
  const setLine = (id: number, change: Partial<Line>) => setLines((current) => current.map((line) => line.variant.id === id ? { ...line, ...change } : line));
  const total = lines.reduce((sum, line) => sum + Number(line.quantity) * Number(line.unitPrice), 0);
  const warehouseOptions = warehouses.filter(isActive).map((warehouse) => <option key={warehouse.warehouse_id} value={warehouse.warehouse_id}>{warehouse.name}</option>);

  function orderMore({ variantId, warehouseId: target }: LowStock) {
    const variant = variantOf(variantId);
    if (!variant) return;
    if (creating && lines.length && warehouseId && Number(warehouseId) !== target) {
      setNotice({ ok: false, text: `The open order is for ${warehouseName(Number(warehouseId))}. Create it first, then order for ${warehouseName(target)}.` });
    } else {
      setNotice(undefined); setCreating(true); setWarehouseId(String(target));
      setLines((current) => current.some((line) => line.variant.id === variantId) ? current : [...current, { variant, quantity: '1', unitPrice: '' }]);
    }
    requestAnimationFrame(() => form.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }

  function create(event: FormEvent) {
    event.preventDefault();
    if (!lines.length) { setNotice({ ok: false, text: 'Add at least one product to the order.' }); return; }
    void run(async () => {
      const order = await call<Order>('catalog', '/procurement/purchase-orders', 'POST', {
        supplierId: Number(supplierId), warehouseId: Number(warehouseId),
        items: lines.map((line) => ({ variantId: line.variant.id, quantity: Number(line.quantity), unitPrice: Number(line.unitPrice) })),
      });
      setSupplierId(''); setWarehouseId(''); setLines([]); setCreating(false);
      await loadOrders(); await loadDetail(order.purchase_order_id);
      return `Purchase order #${order.purchase_order_id} created. It is waiting for approval.`;
    });
  }

  function decide(id: number, status: string, action: 'APPROVE' | 'REJECT') {
    void run(async () => {
      try {
        if (status === 'DRAFT') await call('catalog', '/admin/receiving/' + id, 'POST', { action: 'SUBMIT' });
        await call('catalog', '/admin/receiving/' + id, 'POST', { action });
      } finally { await loadOrders(); await loadDetail(id); }
      return `Purchase order #${id} ${action === 'APPROVE' ? 'approved' : 'rejected'}.`;
    });
  }

  function receive(event: FormEvent<HTMLFormElement>, current: Detail) {
    event.preventDefault();
    const id = current.order.purchase_order_id;
    const target = current.order.warehouse_id ?? Number(new FormData(event.currentTarget).get('warehouse'));
    void run(async () => {
      try {
        for (const item of current.items) {
          const quantity = item.ordered - item.received;
          // The key repeats when the same receipt is retried, so stock is added only once.
          if (quantity > 0) await call('catalog', '/admin/receiving/' + id, 'POST', {
            action: 'RECEIVE', variantId: item.variant_id, warehouseId: target, quantity, receiptKey: `web:${id}:${item.variant_id}:${item.received}`,
          });
        }
      } finally { await Promise.all([loadOrders(), loadDetail(id), loadStock()]); }
      return `Purchase order #${id} received. Stock was added to ${warehouseName(target)}.`;
    });
  }

  const renderDetail = (order: Order, { order: current, items, history }: Detail) => <div className="po-detail">
    <dl className="po-facts">
      <div><dt>Supplier</dt><dd>{supplierName(order.supplier_id)}</dd></div>
      <div><dt>Receiving warehouse</dt><dd>{current.warehouse_id === null ? 'Not chosen' : warehouseName(current.warehouse_id)}</dd></div>
      <div><dt>Created by</dt><dd>{order.created_by === null ? '—' : 'User #' + order.created_by}</dd></div>
    </dl>
    <div className="po-table">
      <div className="po-row po-row--view po-row--head"><span>Product</span><span className="po-num">Quantity</span><span className="po-num">Unit price</span><span className="po-num">Line total</span></div>
      {items.map((item) => {
        const unitPrice = item.line_total === null ? undefined : item.line_total / item.ordered;
        return <div key={item.variant_id} className="po-row po-row--view">
          <ProductCell variant={variantOf(item.variant_id)} id={item.variant_id} unitPrice={unitPrice} />
          <span className="po-num">{item.ordered}</span>
          <span className="po-num">{unitPrice === undefined ? '—' : money(unitPrice)}</span>
          <strong className="po-num">{item.line_total === null ? '—' : money(item.line_total)}</strong>
        </div>;
      })}
    </div>
    <div className="po-total"><span>Order total</span><strong>{money(order.total_amount)}</strong></div>
    {['DRAFT', 'SUBMITTED'].includes(current.status) && (canApprove
      ? <div className="po-actions">
        <button type="button" disabled={busy} className="btn btn--primary" onClick={() => decide(current.purchase_order_id, current.status, 'APPROVE')}>Approve</button>
        <button type="button" disabled={busy} className="btn btn--ghost" onClick={() => decide(current.purchase_order_id, current.status, 'REJECT')}>Reject</button>
      </div>
      : <p>Waiting for a manager to approve.</p>)}
    {['APPROVED', 'PARTIAL'].includes(current.status) && <form className="po-actions" onSubmit={(event) => receive(event, { order: current, items, history })}>
      {current.warehouse_id === null && <select name="warehouse" aria-label="Receiving warehouse" required defaultValue="">
        <option value="" disabled>Choose receiving warehouse</option>{warehouseOptions}
      </select>}
      <button disabled={busy} className="btn btn--primary">{current.warehouse_id === null ? 'Receive order' : 'Receive into ' + warehouseName(current.warehouse_id)}</button>
    </form>}
    {history.length > 0 && <details className="po-history"><summary>History</summary>
      {history.map((entry) => <p key={entry.id}><small>{new Date(entry.created_at).toLocaleString('en-US')} · User #{entry.actor_id} · {entry.action}{entry.variant_id && ` ${entry.quantity} × ${variantOf(entry.variant_id)?.label ?? 'Variant #' + entry.variant_id}`}</small></p>)}
    </details>}
  </div>;

  return <section className="account-section">
    <div className="po-head"><h2>Purchase orders</h2>
      <button type="button" className={'btn ' + (creating ? 'btn--ghost' : 'btn--primary')} aria-expanded={creating} onClick={() => setCreating(!creating)}>{creating ? 'Close' : 'New purchase order'}</button>
    </div>
    {creating && <form ref={form} className="po-form" onSubmit={create}>
      <div className="po-pair">
        <label>Supplier<select required value={supplierId} onChange={(event) => setSupplierId(event.target.value)}>
          <option value="" disabled>Choose supplier</option>
          {suppliers.filter(isActive).map((supplier) => <option key={supplier.supplier_id} value={supplier.supplier_id}>{supplier.name}</option>)}
        </select></label>
        <label>Receiving warehouse<select required value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)}>
          <option value="" disabled>Choose warehouse</option>{warehouseOptions}
        </select></label>
      </div>
      <ProductSearch variants={variants.filter((variant) => !lines.some((line) => line.variant.id === variant.id))}
        onPick={(variant) => setLines((current) => [...current, { variant, quantity: '1', unitPrice: '' }])} />
      <div className="po-table">
        {!lines.length && <p className="po-empty">No products yet. Search above to add one.</p>}
        {lines.length > 0 && <div className="po-row po-row--head"><span>Product</span><span className="po-num">Quantity</span><span className="po-num">Unit price (VND)</span><span className="po-num">Line total</span><span /></div>}
        {lines.map(({ variant, quantity, unitPrice }) => <div key={variant.id} className="po-row">
          <ProductCell variant={variant} id={variant.id} unitPrice={unitPrice ? Number(unitPrice) : undefined} showStock />
          <input required type="number" min="1" aria-label={'Quantity of ' + variant.label} value={quantity} onChange={(event) => setLine(variant.id, { quantity: event.target.value })} />
          <input required inputMode="numeric" placeholder="0" aria-label={'Unit price of ' + variant.label} value={unitPrice && Number(unitPrice).toLocaleString('vi-VN')}
            onChange={(event) => setLine(variant.id, { unitPrice: event.target.value.replace(/[^0-9]/g, '').replace(/^0+/, '').slice(0, 12) })} />
          <strong className="po-num">{money(Number(quantity) * Number(unitPrice))}</strong>
          <button type="button" className="po-remove" aria-label={'Remove ' + variant.label} onClick={() => setLines((current) => current.filter((line) => line.variant.id !== variant.id))}>×</button>
        </div>)}
      </div>
      <div className="po-total"><span>Order total <strong>{money(total)}</strong></span><button disabled={busy} className="btn btn--primary">Create order</button></div>
    </form>}
    {notice && <p className={notice.ok ? 'form-success' : 'form-error'} role={notice.ok ? 'status' : 'alert'}>{notice.text}</p>}
    {lowStock.length > 0 && <section className="po-low" aria-label="Low stock">
      <button type="button" className="po-low__toggle" aria-expanded={lowOpen} onClick={() => setLowOpen(!lowOpen)}>
        <strong>Low stock ({lowStock.length})</strong><small>{LOW_STOCK_LIMIT} or fewer left in a warehouse</small>
      </button>
      {lowOpen && <><div className="po-table">
        <div className="po-row po-row--low po-row--head"><span>Product</span><span>Warehouse</span><span className="po-num">Left</span><span /></div>
        {(showAllLow ? lowStock : lowStock.slice(0, LOW_STOCK_PREVIEW)).map((level) => <div key={level.warehouseId + ':' + level.variantId} className="po-row po-row--low">
          <ProductCell variant={variantOf(level.variantId)} id={level.variantId} />
          <span>{warehouseName(level.warehouseId)}</span>
          <strong className="po-num po-left">{level.quantity}</strong>
          <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => orderMore(level)}>Order more</button>
        </div>)}
      </div>
      {lowStock.length > LOW_STOCK_PREVIEW && <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowAllLow(!showAllLow)}>{showAllLow ? 'Show less' : `Show all ${lowStock.length}`}</button>}</>}
    </section>}
    <div className="data-list">{orders.map((order) => {
      const open = detail?.order.purchase_order_id === order.purchase_order_id;
      return <div key={order.purchase_order_id}>
        <button type="button" className="data-row" style={{ width: '100%' }} disabled={busy} aria-expanded={open}
          onClick={() => open ? setDetail(undefined) : void run(() => loadDetail(order.purchase_order_id))}>
          <span><strong>#{order.purchase_order_id} · {supplierName(order.supplier_id)}</strong><small>{money(order.total_amount)}</small></span>
          <span className="status-pill">{order.status}</span>
        </button>
        {open && detail && renderDetail(order, detail)}
      </div>;
    })}</div>
    {!busy && !orders.length && <p>No purchase orders yet.</p>}
  </section>;
}

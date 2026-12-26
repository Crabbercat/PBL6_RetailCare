import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { getProducts, type CatalogProduct } from '../../api/catalog';
import { createInventoryTableRow, createProductWithVariants, deleteInventoryTableRow, listInventoryTable, updateInventoryTableRow, type InventoryTable } from '../../api/inventory';
import { money, plain, ProductCell, ProductSearch, toVariants, type Variant } from './ProductPicker';
import { errorMessage } from './StockPanel';
import { TablePager, usePaging } from './TablePager';
import './StockPanel.css';

export type CatalogTable = Exclude<InventoryTable, 'inventory' | 'inventory_transactions'>;
type Row = Record<string, unknown>;
type Option = { value: string; text: string };
type Field = { column: string; label: string; kind?: 'textarea' | 'money' | 'datetime' | 'select' | 'product'; type?: string; required?: boolean; options?: Option[]; picker?: Variant[] };
type Column = { label: string; cell: (row: Row) => ReactNode; numeric?: boolean };
type Filter = { label: string; options: Option[]; value: (row: Row) => string };
type View = {
  title: string; noun: string; hint: string; id: string;
  name: (row: Row) => string; search: (row: Row) => string;
  columns: Column[]; filters: Filter[]; fields: Field[];
};
type Lookups = { products: Row[]; categories: Row[]; suppliers: Row[]; catalog: CatalogProduct[] };

const text = (value: unknown) => value === null || value === undefined || value === '' ? '—' : String(value);
const dateTime = (value: unknown) => value ? new Date(String(value)).toLocaleString('en-US') : '—';
const asOptions = (values: string[]): Option[] => values.map((value) => ({ value, text: value }));
const statusField: Field = { column: 'status', label: 'Status', kind: 'select', required: true, options: asOptions(['ACTIVE', 'INACTIVE']) };

function describe(table: CatalogTable, rows: Row[], { products, categories, suppliers, catalog }: Lookups): View {
  const variants = toVariants(catalog);
  const variantById = new Map(variants.map((variant) => [variant.id, variant]));
  const skuById = new Map(catalog.map((item) => [item.variant_id, item.sku]));
  const categoryName = new Map(categories.map((row) => [row.category_id, String(row.name)]));
  const supplierName = new Map(suppliers.map((row) => [row.supplier_id, String(row.name)]));
  const productItems = new Map(products.map((row): [unknown, Variant] => {
    const label = String(row.name);
    return [row.product_id, { id: Number(row.product_id), label, search: plain(label + ' ' + (row.brand ?? '')), price: null, stock: 0, note: String(row.brand ?? ''),
      image: catalog.find((item) => item.product_id === row.product_id && item.image)?.image }];
  }));
  const count = (list: Row[], column: string, id: unknown) => list.filter((row) => row[column] === id).length;
  const categoryOptions = categories.map((row) => ({ value: String(row.category_id), text: String(row.name) }));
  const variantLabel = (id: unknown) => variantById.get(Number(id))?.label ?? 'Variant #' + id;
  const productCell = (id: unknown, note?: string) => {
    const variant = variantById.get(Number(id));
    return <ProductCell variant={variant && note !== undefined ? { ...variant, note } : variant} id={Number(id)} />;
  };
  const statusColumn: Column = { label: 'Status', cell: (row) => text(row.status) };
  const statusFilter: Filter = { label: 'All statuses', options: asOptions([...new Set(rows.map((row) => String(row.status ?? '')).filter(Boolean))].sort()), value: (row) => String(row.status ?? '') };
  const byName = (row: Row) => String(row.name ?? '');
  const everything = (row: Row) => Object.values(row).join(' ');

  switch (table) {
    case 'products': return {
      title: 'Products', noun: 'product', hint: 'Products sold in the store.', id: 'product_id', name: byName, search: everything,
      columns: [
        { label: 'Product', cell: (row) => <ProductCell variant={productItems.get(row.product_id)} id={Number(row.product_id)} /> },
        { label: 'Category', cell: (row) => text(categoryName.get(row.category_id)) },
        { label: 'Variants', numeric: true, cell: (row) => catalog.filter((item) => item.product_id === row.product_id && item.variant_id !== null).length },
        statusColumn,
      ],
      filters: [{ label: 'All categories', options: categoryOptions, value: (row) => String(row.category_id ?? '') }, statusFilter],
      fields: [{ column: 'name', label: 'Name', required: true }, { column: 'brand', label: 'Brand' },
        { column: 'category_id', label: 'Category', kind: 'select', options: categoryOptions }, statusField, { column: 'description', label: 'Description', kind: 'textarea' }],
    };
    case 'categories': return {
      title: 'Categories', noun: 'category', hint: 'Groups used to browse products.', id: 'category_id', name: byName, search: everything,
      columns: [
        { label: 'Name', cell: (row) => <strong>{text(row.name)}</strong> }, { label: 'Description', cell: (row) => text(row.description) },
        { label: 'Parent', cell: (row) => text(categoryName.get(row.parent_id)) }, { label: 'Products', numeric: true, cell: (row) => count(products, 'category_id', row.category_id) },
      ],
      filters: [],
      fields: [{ column: 'name', label: 'Name', required: true }, { column: 'parent_id', label: 'Parent category', kind: 'select', options: categoryOptions }, { column: 'description', label: 'Description', kind: 'textarea' }],
    };
    case 'product_variants': return {
      title: 'Variants', noun: 'variant', hint: 'Versions of each product, such as colour or storage.', id: 'variant_id',
      name: (row) => variantLabel(row.variant_id), search: (row) => everything(row) + ' ' + variantLabel(row.variant_id),
      columns: [{ label: 'Variant', cell: (row) => productCell(row.variant_id) }, { label: 'SKU', cell: (row) => text(row.sku) }, statusColumn],
      filters: [{ label: 'All categories', options: categoryOptions, value: (row) => String(products.find((product) => product.product_id === row.product_id)?.category_id ?? '') }, statusFilter],
      fields: [{ column: 'product_id', label: 'Product', kind: 'product', required: true, picker: [...productItems.values()] }, { column: 'name', label: 'Variant name' }, { column: 'sku', label: 'SKU', required: true },
        { column: 'image_url', label: 'Image URL' }, statusField, { column: 'specifications', label: 'Specifications', kind: 'textarea' }],
    };
    case 'product_prices': return {
      title: 'Prices', noun: 'price', hint: 'Selling price of each variant.', id: 'price_id',
      name: (row) => 'price of ' + variantLabel(row.variant_id), search: (row) => variantLabel(row.variant_id) + ' ' + (skuById.get(Number(row.variant_id)) ?? ''),
      columns: [{ label: 'Product', cell: (row) => productCell(row.variant_id, 'SKU: ' + text(skuById.get(Number(row.variant_id)))) }, { label: 'Price', numeric: true, cell: (row) => <strong>{money(Number(row.price))}</strong> },
        { label: 'Starts', cell: (row) => dateTime(row.start_at) }, { label: 'Ends', cell: (row) => dateTime(row.end_at) }],
      filters: [],
      fields: [{ column: 'variant_id', label: 'Product', kind: 'product', required: true, picker: variants }, { column: 'price', label: 'Price (VND)', kind: 'money', required: true },
        { column: 'start_at', label: 'Starts', kind: 'datetime' }, { column: 'end_at', label: 'Ends', kind: 'datetime' }],
    };
    case 'warehouses': return {
      title: 'Warehouses', noun: 'warehouse', hint: 'Places where stock is kept.', id: 'warehouse_id', name: byName, search: everything,
      columns: [{ label: 'Name', cell: (row) => <strong>{text(row.name)}</strong> }, { label: 'Address', cell: (row) => text(row.address) }, statusColumn],
      filters: [statusFilter],
      fields: [{ column: 'name', label: 'Name', required: true }, statusField, { column: 'address', label: 'Address', kind: 'textarea' }],
    };
    case 'suppliers': return {
      title: 'Suppliers', noun: 'supplier', hint: 'Companies that purchase orders are sent to.', id: 'supplier_id', name: byName, search: everything,
      columns: [{ label: 'Name', cell: (row) => <strong>{text(row.name)}</strong> }, { label: 'Phone', cell: (row) => text(row.phone) }, { label: 'Email', cell: (row) => text(row.email) },
        { label: 'Address', cell: (row) => text(row.address) }, statusColumn],
      filters: [statusFilter],
      fields: [{ column: 'name', label: 'Name', required: true }, statusField, { column: 'phone', label: 'Phone', type: 'tel' }, { column: 'email', label: 'Email', type: 'email' }, { column: 'address', label: 'Address', kind: 'textarea' }],
    };
    // Orders are created, approved and received in the staff workspace, so the server can check every step.
    case 'purchase_orders': return {
      title: 'Purchase orders', noun: 'purchase order', hint: 'Read only. Create, approve and receive orders in Staff → Receiving.', id: 'purchase_order_id',
      name: (row) => '#' + row.purchase_order_id, search: (row) => everything(row) + ' ' + (supplierName.get(row.supplier_id) ?? ''),
      columns: [{ label: 'Supplier', cell: (row) => <strong>{text(supplierName.get(row.supplier_id))}</strong> }, { label: 'Total', numeric: true, cell: (row) => money(Number(row.total_amount)) }, statusColumn,
        { label: 'Created by', cell: (row) => row.created_by ? 'User #' + row.created_by : '—' }],
      filters: [{ label: 'All suppliers', options: suppliers.map((row) => ({ value: String(row.supplier_id), text: String(row.name) })), value: (row) => String(row.supplier_id ?? '') }, statusFilter], fields: [],
    };
    case 'purchase_order_items': return {
      title: 'Purchase order items', noun: 'item', hint: 'Read only. Products in each purchase order.', id: 'item_id',
      name: (row) => '#' + row.item_id, search: (row) => variantLabel(row.variant_id),
      columns: [{ label: 'Order', cell: (row) => 'Purchase order #' + row.purchase_order_id }, { label: 'Product', cell: (row) => productCell(row.variant_id) }, { label: 'Quantity', numeric: true, cell: (row) => text(row.quantity) },
        { label: 'Unit price', numeric: true, cell: (row) => money(Number(row.unit_price)) }, { label: 'Line total', numeric: true, cell: (row) => <strong>{money(Number(row.unit_price) * Number(row.quantity))}</strong> }],
      filters: [{ label: 'All orders', options: [...new Set(rows.map((row) => String(row.purchase_order_id)))].map((value) => ({ value, text: 'Purchase order #' + value })), value: (row) => String(row.purchase_order_id) }], fields: [],
    };
  }
}

type VariantDraft = { key: number; name: string; sku: string; price: string; image: string };
const emptyVariant = (key: number): VariantDraft => ({ key, name: '', sku: '', price: '', image: '' });
const digits = (value: string) => value.replace(/[^0-9]/g, '').slice(0, 12);
const grouped = (value: string) => value && Number(value).toLocaleString('vi-VN');

function toInput(value: unknown, field: Field) {
  if (value === null || value === undefined) return '';
  if (field.kind === 'money') return String(Math.round(Number(value)));
  if (field.kind === 'datetime') { const date = new Date(String(value)); return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }
  return String(value);
}
function toValue(value: string, field: Field) {
  if (value.trim() === '') return null;
  if (field.kind === 'money' || field.kind === 'product' || field.column.endsWith('_id')) return Number(value);
  return field.kind === 'datetime' ? new Date(value).toISOString() : value.trim();
}

/** Form and table for one catalog table. Mount it with key={table}, so no row or form value is kept from another table. */
export default function CatalogPanel({ table }: { table: CatalogTable }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [lookups, setLookups] = useState<Lookups>({ products: [], categories: [], suppliers: [], catalog: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedFilters, setSelectedFilters] = useState<string[]>([]);
  const [editing, setEditing] = useState<Row>();
  const [values, setValues] = useState<Record<string, string>>({ status: 'ACTIVE' });
  const [drafts, setDrafts] = useState<VariantDraft[]>([emptyVariant(0)]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string }>();
  const [addedId, setAddedId] = useState<unknown>();
  const formCard = useRef<HTMLElement>(null);

  async function load() {
    setError('');
    try {
      const [tableRows, products, categories, suppliers, catalog] = await Promise.all([listInventoryTable(table), listInventoryTable('products'), listInventoryTable('categories'), listInventoryTable('suppliers'), getProducts({ includeInactive: true })]);
      setRows(tableRows); setLookups({ products, categories, suppliers, catalog });
    } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  const view = describe(table, rows, lookups);
  const words = plain(search).split(' ').filter(Boolean);
  const visible = rows.filter((row) => view.filters.every((filter, index) => !selectedFilters[index] || filter.value(row) === selectedFilters[index])
    && words.every((word) => plain(view.search(row)).includes(word))).sort((a, b) => Number(b[view.id] === addedId) - Number(a[view.id] === addedId) || Number(b[view.id]) - Number(a[view.id]));
  const paging = usePaging(visible);

  // A new product is saved with its variants and prices, so it can be sold right away.
  const withVariants = table === 'products' && !editing;
  const setDraft = (key: number, change: Partial<VariantDraft>) => setDrafts((current) => current.map((draft) => draft.key === key ? { ...draft, ...change } : draft));
  const resetForm = () => { setDrafts([emptyVariant(0)]); setEditing(undefined); setValues({ status: 'ACTIVE' }); };
  const setValue = (column: string, value: string) => setValues((current) => ({ ...current, [column]: value }));

  function startEdit(row: Row) {
    setEditing(row); setNotice(undefined);
    setValues(Object.fromEntries(view.fields.map((field) => [field.column, toInput(row[field.column], field)])));
    requestAnimationFrame(() => formCard.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const missing = view.fields.find((field) => field.kind === 'product' && field.required && !values[field.column]);
    if (missing) { setNotice({ ok: false, text: `Choose a ${missing.label.toLowerCase()} first.` }); return; }
    // An edit sends only the fields that changed, so the others keep their exact stored value.
    const changed = view.fields.filter((field) => (values[field.column] ?? '') !== (editing ? toInput(editing[field.column], field) : ''));
    if (editing && !changed.length) { setNotice({ ok: false, text: 'Nothing has changed.' }); return; }
    const payload = Object.fromEntries(changed.map((field) => [field.column, toValue(values[field.column] ?? '', field)]));
    if (withVariants && drafts.some((draft) => !Number(draft.price))) { setNotice({ ok: false, text: 'Enter a price above 0 for every variant.' }); return; }
    setSaving(true); setNotice(undefined);
    try {
      if (editing) await updateInventoryTableRow(table, Number(editing[view.id]), payload); else {
        // Keep the new record on the first row even when older records have higher IDs.
        const created = withVariants
          ? await createProductWithVariants(payload, drafts.map((draft) => ({ name: draft.name.trim(), sku: draft.sku.trim(), price: Number(draft.price), image_url: draft.image.trim() || null })))
          : await createInventoryTableRow(table, payload);
        setAddedId(created[view.id]); setSearch(''); setSelectedFilters([]);
      }
      setNotice({ ok: true, text: editing ? `Saved changes to ${view.noun} #${editing[view.id]}.` : `New ${view.noun} added.` });
      if (!editing) paging.setPage(0);
      resetForm(); await load();
    } catch (e) { setNotice({ ok: false, text: 'Not saved: ' + errorMessage(e) }); } finally { setSaving(false); }
  }

  async function remove(row: Row) {
    if (!window.confirm(`Delete ${view.noun} #${row[view.id]} (${view.name(row)})?`)) return;
    setSaving(true); setNotice(undefined);
    try {
      await deleteInventoryTableRow(table, Number(row[view.id]));
      if (editing?.[view.id] === row[view.id]) resetForm();
      setNotice({ ok: true, text: `Deleted ${view.noun} #${row[view.id]}.` }); await load();
    } catch (e) { setNotice({ ok: false, text: 'Not deleted: ' + errorMessage(e) }); } finally { setSaving(false); }
    requestAnimationFrame(() => formCard.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }

  function renderField(field: Field) {
    const value = values[field.column] ?? '';
    if (field.kind === 'product') {
      const picked = field.picker?.find((item) => String(item.id) === value);
      return <div key={field.column} className="admin-field--wide">{value
        ? <div className="admin-field">{field.label}<div className="stock-picked"><ProductCell variant={picked} id={Number(value)} />
          <button type="button" className="po-remove" aria-label="Choose another product" onClick={() => setValue(field.column, '')}>×</button></div></div>
        : <ProductSearch className="admin-field" label={field.label} variants={field.picker ?? []} onPick={(item) => setValue(field.column, String(item.id))} />}</div>;
    }
    const common = { required: field.required, value, onChange: (event: { target: { value: string } }) => setValue(field.column, event.target.value) };
    return <label key={field.column} className={'admin-field' + (field.kind === 'textarea' ? ' admin-field--wide' : '')}>{field.label}
      {field.kind === 'textarea' ? <textarea rows={2} {...common} />
        : field.kind === 'select' ? <select {...common}><option value="" disabled={field.required}>{field.required ? 'Choose' : 'None'}</option>
          {value && !field.options?.some((option) => option.value === value) && <option value={value}>{value}</option>}
          {field.options?.filter((option) => !(field.column === 'parent_id' && option.value === String(editing?.category_id))).map((option) => <option key={option.value} value={option.value}>{option.text}</option>)}</select>
        : field.kind === 'money' ? <input {...common} inputMode="numeric" value={grouped(value)} onChange={(event) => setValue(field.column, digits(event.target.value))} />
        : <input {...common} type={field.kind === 'datetime' ? 'datetime-local' : field.type ?? 'text'} maxLength={field.kind ? undefined : 255} />}
    </label>;
  }

  return <>
    {view.fields.length > 0 && <section ref={formCard} className="admin-workspace stock-form">
      <div className="admin-workspace__header"><div><h2>{editing ? `Edit ${view.noun} #${editing[view.id]}` : 'Add ' + view.noun}</h2><p className="admin-muted">{editing ? view.name(editing) : 'Fill in the form to add a new record.'}</p></div></div>
      <form className="admin-form-grid inventory-transaction-form" onSubmit={(event) => void save(event)}>
        {view.fields.map(renderField)}
        {withVariants && <div className="admin-field--wide variant-drafts">
          <div><strong>Variants and prices</strong><p className="admin-muted">Add one row for each colour or size customers can buy.</p></div>
          {drafts.map((draft, index) => <div key={draft.key} className="variant-draft">
            <label className="admin-field">Variant name<input required maxLength={255} placeholder="e.g. Black 256GB" value={draft.name} onChange={(event) => setDraft(draft.key, { name: event.target.value })} /></label>
            <label className="admin-field">SKU<input required maxLength={100} value={draft.sku} onChange={(event) => setDraft(draft.key, { sku: event.target.value })} /></label>
            <label className="admin-field">Price (VND)<input required inputMode="numeric" value={grouped(draft.price)} onChange={(event) => setDraft(draft.key, { price: digits(event.target.value) })} /></label>
            <label className="admin-field">Image URL<input maxLength={500} placeholder="Optional" value={draft.image} onChange={(event) => setDraft(draft.key, { image: event.target.value })} /></label>
            <button type="button" className="po-remove" aria-label={'Remove variant ' + (index + 1)} disabled={drafts.length === 1} onClick={() => setDrafts((current) => current.filter((item) => item.key !== draft.key))}>×</button>
          </div>)}
          <button type="button" className="admin-button variant-add" onClick={() => setDrafts((current) => [...current, emptyVariant(Math.max(...current.map((item) => item.key)) + 1)])}>Add another variant</button>
        </div>}
        <div className="admin-field--wide stock-actions"><button className="admin-button admin-button--primary" aria-busy={saving} disabled={saving}>{editing ? 'Save changes' : 'Add ' + view.noun}</button>
          {editing && <button type="button" className="admin-button" onClick={() => { resetForm(); setNotice(undefined); }}>Cancel</button>}</div>
      </form>
      {notice && <p className={notice.ok ? 'admin-success' : 'admin-alert'} role={notice.ok ? 'status' : 'alert'}>{notice.text}</p>}
    </section>}
    {error && <p className="admin-alert" role="alert">{error}</p>}
    <section className="admin-workspace">
      <div className="admin-workspace__header"><div><h2>{view.title}</h2><p className="admin-muted">{view.hint}</p></div></div>
      <div className="admin-table-toolbar">
        <div className="stock-filters">
          <div className="admin-search"><input aria-label="Search" placeholder="Search..." value={search} onChange={(event) => { setSearch(event.target.value); paging.setPage(0); }} /></div>
          {view.filters.map((filter, index) => <select key={filter.label} aria-label={filter.label} value={selectedFilters[index] ?? ''}
            onChange={(event) => { const next = [...selectedFilters]; next[index] = event.target.value; setSelectedFilters(next); paging.setPage(0); }}>
            <option value="">{filter.label}</option>{filter.options.map((option) => <option key={option.value} value={option.value}>{option.text}</option>)}
          </select>)}
        </div>
        <span>{visible.length} records</span>
      </div>
      {visible.length > 0 ? <div className="admin-table-wrap"><table className="admin-table stock-table">
        <thead><tr><th>ID</th>{view.columns.map((column) => <th key={column.label} className={column.numeric ? 'stock-num' : undefined}>{column.label}</th>)}{view.fields.length > 0 && <th className="stock-num">Actions</th>}</tr></thead>
        <tbody>{paging.rows.map((row) => <tr key={String(row[view.id])}>
          <td>{String(row[view.id])}</td>{view.columns.map((column) => <td key={column.label} className={column.numeric ? 'stock-num' : undefined}>{column.cell(row)}</td>)}
          {view.fields.length > 0 && <td className="stock-num"><button type="button" className="admin-icon-button" disabled={saving} onClick={() => startEdit(row)}>Edit</button>
            <button type="button" className="admin-icon-button admin-icon-button--danger" disabled={saving} onClick={() => void remove(row)}>Delete</button></td>}
        </tr>)}</tbody>
      </table></div> : <p className="admin-empty">{loading ? 'Loading…' : 'No records match.'}</p>}
      <TablePager {...paging} />
    </section>
  </>;
}

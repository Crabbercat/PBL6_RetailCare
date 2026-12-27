import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { InventoryTable } from '../../api/inventory';
import CatalogPanel from './CatalogPanel';
import StockPanel from './StockPanel';
import './Admin.css';

const TABLES: Array<{ key: InventoryTable; label: string }> = [
  { key: 'products', label: 'Products' }, { key: 'categories', label: 'Categories' }, { key: 'product_variants', label: 'Variants' },
  { key: 'product_prices', label: 'Prices' }, { key: 'warehouses', label: 'Warehouses' }, { key: 'inventory', label: 'Inventory' },
  { key: 'inventory_transactions', label: 'Stock transactions' }, { key: 'suppliers', label: 'Suppliers' },
  { key: 'purchase_orders', label: 'Purchase orders' }, { key: 'purchase_order_items', label: 'Purchase order items' },
];

export default function Inventory() {
  const [selected, setSelected] = useState<InventoryTable>('products');

  return <div className="admin-page">
    <aside className="admin-sidebar"><div className="admin-sidebar__brand"><strong>RetailCare</strong><span>Operations</span></div><nav className="admin-nav"><Link className="admin-nav__item" to="/admin">Sales administration</Link>{TABLES.map((table) => <button className={`admin-nav__item${selected === table.key ? ' is-active' : ''}`} key={table.key} onClick={() => setSelected(table.key)}>{table.label}</button>)}</nav></aside>
    <main className="admin-main"><header className="admin-topbar"><div><p className="admin-eyebrow">Catalog &amp; inventory</p><h1>Operations workspace</h1></div></header><div className="admin-content">
      {selected === 'inventory' || selected === 'inventory_transactions' ? <StockPanel key={selected} view={selected} /> : <CatalogPanel key={selected} table={selected} />}
    </div></main>
  </div>;
}

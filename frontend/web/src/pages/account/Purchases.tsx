import { StaffTable as AccountTable, StatusBadge } from '../admin/StaffTable';
import { Package } from 'lucide-react';
﻿import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getProducts, type CatalogProduct } from '../../api/catalog';
import { getOrderItems, type Order, type OrderItem } from '../../api/sales';
import { accountTime } from './accountTime';
import Directory from '../catalog/Directory';

const money = (amount: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);

export function useCatalogIndex() {
  const [index, setIndex] = useState(new Map<number, CatalogProduct>());
  useEffect(() => {
    const controller = new AbortController();
    getProducts({}, controller.signal).then(items => {
      const next = new Map<number, CatalogProduct>();
      for (const item of items) if (item.variant_id != null) next.set(item.variant_id, item);
      if (!controller.signal.aborted) setIndex(next);
    }).catch(() => { /* Order history remains available without the catalog. */ });
    return () => controller.abort();
  }, []);
  return index;
}

type Index = ReturnType<typeof useCatalogIndex>;
export function savings(order: Order, lines: OrderItem[]) {
  const subtotal = lines.reduce((sum, line) => sum + Number(line.subtotal), 0);
  return { subtotal, discount: Math.max(0, subtotal - Number(order.totalAmount)) };
}

export function AccountProduct({product, fallback}: {product?:CatalogProduct; fallback:string}) {
  const [failed,setFailed]=useState('');
  const name=product?.variant_name || product?.name || fallback;
  return <div className="account-product">
    {product?.image && failed!==product.image
      ? <img src={product.image} alt="" loading="lazy" onError={()=>setFailed(product.image!)} />
      : <span aria-label="Image unavailable"><Package size={24}/></span>}
    {product ? <Link to={'/products/p-'+product.product_id}>{name}</Link> : name}
  </div>;
}

export function OrderLines({ order, lines, catalog }: { order: Order; lines: OrderItem[]; catalog: Index }) {
  const { subtotal, discount } = savings(order, lines);
  return <>
    <AccountTable columns={['Product','Quantity','Unit price','Subtotal']}>
      {lines.map(line=><tr key={line.orderItemId}>
        <td><AccountProduct product={catalog.get(line.variantId)} fallback={'Item #'+line.variantId}/></td>
        <td>{line.quantity}</td><td>{money(line.unitPrice)}</td><td>{money(line.subtotal)}</td>
      </tr>)}
    </AccountTable>
    {discount > 0 && <div className="purchase-summary"><span>Subtotal: {money(subtotal)}</span><strong>Discount: −{money(discount)}</strong></div>}
  </>;
}

export default function Purchases({ orders, discounts, history=false }: { orders: Order[]; discounts: boolean; history?:boolean }) {
  const catalog = useCatalogIndex();
  const [items, setItems] = useState<Record<number, OrderItem[] | null>>({});
  useEffect(() => {
    let active = true;
    const queue = history ? [...orders] : orders.filter(order => order.status === 'COMPLETED');
    async function load() {
      while (active && queue.length) {
        const order = queue.shift()!;
        const lines = await getOrderItems(order.orderId).catch(() => null);
        if (active) setItems(prev => ({ ...prev, [order.orderId]: lines }));
      }
    }
    for (let i = 0; i < 4; i++) void load();
    return () => { active = false; };
  }, [orders,history]);
  const completed = history ? orders : orders.filter(order => order.status === 'COMPLETED');
  const shown = completed.filter(order => !discounts || !items[order.orderId] || savings(order, items[order.orderId]!).discount > 0);
  return <>
    <section className="account-section">
      <h2>{history ? 'Order history ('+orders.length+')' : discounts ? 'Savings on completed orders' : 'Purchased products'}</h2>
      {!shown.length && <p>{history ? 'No orders yet.' : discounts ? 'No discounts used yet.' : 'No completed purchases yet.'} <Link to="/shop">Browse products</Link></p>}
      {!!shown.length && <AccountTable columns={['Order','Products',discounts?'Discount':'Status','Total','Actions']}>
        {shown.map(order=>{
          const lines=items[order.orderId];
          return <tr key={order.orderId}>
            <td><strong>#{order.orderId}</strong><small>{accountTime(order.createdAt)}</small></td>
            <td>{lines===undefined?'Loading…':lines===null?'Unable to load items.':lines.map(line=>
              <div key={line.orderItemId} className="account-line">
                <AccountProduct product={catalog.get(line.variantId)} fallback={'Item #'+line.variantId}/>
                <small>{line.quantity} × {money(line.unitPrice)} · {money(line.subtotal)}</small>
              </div>)}</td>
            <td>{discounts ? lines ? money(savings(order,lines).discount) : '—' : <StatusBadge value={order.status}/>}</td>
            <td><strong>{money(order.totalAmount)}</strong>
              {!discounts && lines && savings(order,lines).discount>0 && <small>Saved {money(savings(order,lines).discount)}</small>}
            </td>
            <td><Link className="btn btn--ghost" to={'/orders/'+order.orderId}>View order</Link></td>
          </tr>;
        })}
      </AccountTable>}
    </section>
    {history ? null : discounts ? <Directory kind="offers" account /> : <Link className="text-link" to="/assets">View devices and warranties →</Link>}
  </>;
}

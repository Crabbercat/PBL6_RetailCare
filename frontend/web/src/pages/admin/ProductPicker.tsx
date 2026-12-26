import { useRef, useState, type KeyboardEvent } from 'react';
import type { CatalogProduct } from '../../api/catalog';
import './ProductPicker.css';

export type Variant = { id: number; label: string; search: string; image?: string; price: number | null; stock: number; note?: string; inactive?: boolean };

const MAX_RESULTS = 8;
export const money = (value: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value);
/** Lower case without Vietnamese accents, so "dong ho" finds "Đồng hồ". */
export const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();

/** Ignores punctuation, so "5G Size M L" and "(5G) Size M/L" count as the same name. */
const nameKey = (text: string) => plain(text).replace(/[^a-z0-9]+/g, ' ').trim();

export function toVariants(products: CatalogProduct[]): Variant[] {
  const rows = products.flatMap((product) => {
    if (product.variant_id === null) return [];
    const name = product.variant_name ?? '';
    const label = nameKey(name).startsWith(nameKey(product.name)) ? name : [product.name, name].filter(Boolean).join(' – ');
    return [{ product, id: product.variant_id, label }];
  });
  const uses = new Map<string, number>();
  rows.forEach(({ label }) => uses.set(label, (uses.get(label) ?? 0) + 1));
  return rows.map(({ product, id, label }) => ({
    id,
    // The SKU is shown only when two variants would otherwise look the same.
    label: uses.get(label)! > 1 ? `${label} (${product.sku ?? '#' + id})` : label,
    search: plain([label, product.brand, product.sku].filter(Boolean).join(' ')),
    image: product.image, price: product.price, stock: product.quantity, inactive: product.status === 'INACTIVE',
  })).sort((a, b) => a.label.localeCompare(b.label));
}

export function ProductCell({ variant, id, unitPrice, showStock }: { variant?: Variant; id: number; unitPrice?: number; showStock?: boolean }) {
  const price = variant?.price ?? null;
  return <div className="po-product">
    <span className="po-thumb">{variant?.image && <img src={variant.image} alt="" loading="lazy" />}</span>
    <div>
      <strong>{variant?.label ?? 'Variant #' + id}</strong>
      <small>{variant?.note ?? <>Selling price: {price === null ? 'not set' : money(price)}{showStock && variant && ` · In stock: ${variant.stock}`}</>}</small>
      {price !== null && unitPrice !== undefined && unitPrice >= price && <small className="po-warning">Unit price is not below the selling price</small>}
    </div>
  </div>;
}

export function ProductSearch({ variants, onPick, label = 'Add products', className }: { variants: Variant[]; onPick: (variant: Variant) => void; label?: string; className?: string }) {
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
    <label className={className}>{label}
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

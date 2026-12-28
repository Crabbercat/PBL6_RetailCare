import type { CatalogProduct } from '../../api/catalog';
import { canAddProduct } from '../../components/storefrontRules';

export function preview(items: CatalogProduct[]) {
  return items.reduce((best, item) => {
    if (canAddProduct(item) !== canAddProduct(best)) return canAddProduct(item) ? item : best;
    return (item.price ?? Infinity) < (best.price ?? Infinity) ? item : best;
  });
}

export function groupProducts(items: CatalogProduct[]) {
  const groups = new Map<number, CatalogProduct[]>();
  for (const item of items) {
    const group = groups.get(item.product_id);
    if (group) group.push(item);
    else groups.set(item.product_id, [item]);
  }
  return Array.from(groups.values(), variants => ({ ...preview(variants), variants }));
}

export function variantOptions(items: CatalogProduct[], choices: string[]) {
  const rows = items.map(item => {
    const [config, color = ''] = (item.specifications ?? '').split(/;\s*(?:Màu sắc|Màu|Color):\s*/i);
    return { item, config: config.trim(), color: color.trim() };
  });
  const storage = rows.every(row => /^\d+\s*[GT]B$/i.test(row.config));
  const memory = rows.every(row => /^\d+\s*GB\s*\/\s*\d+\s*[GT]B$/i.test(row.config));
  const fields = [];
  let remaining = rows;
  for (const key of ['config', 'color'] as const) {
    if (new Set(rows.map(row => row[key])).size < 2 || rows.some(row => !row[key] || row[key].length > 100)) continue;
    const label = key === 'color' ? 'Color' : storage ? 'Storage' : memory ? 'RAM / Storage' : 'Configuration';
    const values = [...new Set(remaining.map(row => row[key]))];
    if (storage) values.sort((a,b) => capacity(a) - capacity(b));
    const choice = choices[fields.length];
    fields.push({ label, values });
    if (choice) remaining = remaining.filter(row => row[key] === choice);
  }
  // Resolve ambiguous or unstructured specifications without guessing a SKU.
  if (choices.length >= fields.length && remaining.length > 1) {
    const choice = choices[fields.length];
    const name = (row: typeof rows[number]) => (row.item.variant_name || row.item.name) + ' · ' + (row.item.sku || row.item.id);
    fields.push({ label: 'Version', values: remaining.map(name) });
    if (choice) remaining = remaining.filter(row => name(row) === choice);
  }
  return { fields, product: preview(remaining.map(row => row.item)), complete: choices.length === fields.length };
}

function capacity(value: string) {
  return parseInt(value) * (/TB$/i.test(value) ? 1024 : 1);
}

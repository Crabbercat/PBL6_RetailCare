import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getProducts, type CatalogProduct } from '../../api/catalog';

const money = (value: number) => new Intl.NumberFormat('vi-VN', {
  style: 'currency', currency: 'VND', maximumFractionDigits: 0,
}).format(value);

export default function Shop() {
  const [searchParams] = useSearchParams();
  const categoryId = searchParams.get('category_id') ?? undefined;
  const brand = searchParams.get('brand') ?? undefined;
  const query = searchParams.get('q')?.trim().toLocaleLowerCase() ?? '';
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    setLoading(true);
    getProducts({ categoryId, brand }, controller.signal)
      .then(setProducts)
      .catch((loadError: unknown) => {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : 'Unable to load products');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [categoryId, brand]);

  const visibleProducts = products.filter((product) => !query || `${product.name} ${product.brand ?? ''} ${product.sku ?? ''}`.toLocaleLowerCase().includes(query));

  return (
    <div className="container page">
      <h1 className="page__title">Shop{brand ? ` · ${brand}` : ''}</h1>
      <form className="shop-search" onSubmit={(event) => { event.preventDefault(); const value = String(new FormData(event.currentTarget).get('q') ?? '').trim(); const next = new URLSearchParams(searchParams); value ? next.set('q', value) : next.delete('q'); window.location.href = `/shop?${next.toString()}`; }}><input name="q" defaultValue={searchParams.get('q') ?? ''} placeholder="Search products, brands or SKU" aria-label="Search products" /><button className="btn btn--primary">Search</button></form>
      {error ? (
        <p role="alert">Unable to load products: {error}</p>
      ) : loading ? (
        <p role="status">Loading products...</p>
      ) : visibleProducts.length === 0 ? (
        <p role="status">{categoryId ? 'No products in this category.' : 'No products available.'}</p>
      ) : (
        <div className="product-grid">
          {visibleProducts.map((product) => (
            <article key={product.id} className="product-card">
              <div className="product-card__media">
                {product.image ? <img src={product.image} alt={product.name} loading="lazy" /> : <span className="product-card__placeholder" aria-hidden="true">{product.name.slice(0, 2).toUpperCase()}</span>}
              </div>
              <div className="product-card__body">
                <Link to={`/products/${product.id}`} className="product-card__name">{product.name}</Link>
                <div className="product-card__tags" aria-label="Product labels">
                  {product.status && <span className="product-card__tag product-card__tag--status">{product.status.toLowerCase()}</span>}
                  <span className={`product-card__tag${product.quantity > 0 ? ' product-card__tag--stock' : ' product-card__tag--empty'}`}>
                    {product.quantity > 0 ? 'In stock' : 'Out of stock'}
                  </span>
                </div>
                <dl className="product-card__details">
                  <div><dt>Category</dt><dd>{product.category_name || 'Uncategorized'}</dd></div>
                  <div><dt>Brand</dt><dd>{product.brand || 'Unbranded'}</dd></div>
                  <div><dt>Quantity</dt><dd>{product.quantity}</dd></div>
                </dl>
                <p className="product-card__prices">
                  <span className="product-card__price">
                    {product.price === null ? 'Price not set' : money(product.price)}
                  </span>
                </p>
                <Link className="btn btn--ghost btn--sm" to={`/products/${product.id}`}>View details</Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

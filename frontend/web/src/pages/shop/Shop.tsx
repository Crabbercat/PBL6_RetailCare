import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getProducts, type CatalogProduct } from '../../api/catalog';

export default function Shop() {
  const [searchParams] = useSearchParams();
  const categoryId = searchParams.get('category_id') ?? undefined;
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    setLoading(true);
    getProducts({ categoryId }, controller.signal)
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
  }, [categoryId]);

  return (
    <div className="container page">
      <h1 className="page__title">Shop</h1>
      {error ? (
        <p role="alert">Unable to load products: {error}</p>
      ) : loading ? (
        <p role="status">Loading products...</p>
      ) : products.length === 0 ? (
        <p role="status">{categoryId ? 'No products in this category.' : 'No products available.'}</p>
      ) : (
        <div className="product-grid">
          {products.map((product) => (
            <article key={product.id} className="product-card">
              <div className="product-card__media">
                {product.image && <img src={product.image} alt="" loading="lazy" />}
              </div>
              <div className="product-card__body">
                <p className="admin-eyebrow">
                  {product.brand || 'Unbranded'}{product.variant_name ? ` · ${product.variant_name}` : ''}
                </p>
                <h2 className="product-card__name">{product.name}</h2>
                {product.sku && <p className="product__meta">SKU: {product.sku}</p>}
                {product.specifications && <p className="product__meta">{product.specifications}</p>}
                {product.description && <p className="product__meta">{product.description}</p>}
                <p className="product-card__prices">
                  <span className="product-card__price">
                    {product.price === null ? 'Price not set' : `$${product.price.toFixed(2)}`}
                  </span>
                </p>
                <p className="product__meta">Available quantity: {product.quantity}</p>
                {product.status && <p className="product__meta">Status: {product.status}</p>}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

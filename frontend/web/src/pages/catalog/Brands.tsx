import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getProducts, type CatalogProduct } from '../../api/catalog';

export default function Brands() {
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    getProducts({}, controller.signal).then(setProducts).catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Unable to load brands');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  const brands = useMemo(() => Array.from(new Set(products.map((product) => product.brand).filter(Boolean))), [products]);
  return (
    <div className="container page">
      <h1 className="page__title">Brands</h1>
      <p className="page__lead">Explore the brands currently available in the RetailCare catalog.</p>
      {error && <p role="alert">Unable to load brands: {error}</p>}
      {loading ? <p role="status">Loading brands...</p> : !error && brands.length === 0 ? <p role="status">No brands available.</p> : (
        <div className="category-list" aria-label="Brands">
          {brands.map((brand) => <Link className="category" key={brand} to={`/shop?brand=${encodeURIComponent(brand!)}`}><strong>{brand}</strong><span className="category__description">View products</span></Link>)}
        </div>
      )}
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import ProductCard from '../../components/ProductCard';
import { getProducts, type CatalogProduct } from '../../api/catalog';

export default function Deals() {
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    getProducts({}, controller.signal).then(setProducts).catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Unable to load deals');
    });
    return () => controller.abort();
  }, []);
  const deals = useMemo(() => products.filter((product): product is CatalogProduct & { price: number } => product.price !== null && product.status?.toUpperCase() === 'ACTIVE'), [products]);
  return (
    <div className="container page">
      <h1 className="page__title">Deals</h1>
      <p className="page__lead">Products with an active price and stock are shown here.</p>
      {error && <p role="alert">Unable to load deals: {error}</p>}
      {!error && deals.length === 0 ? <p role="status">No active deals are available.</p> : <div className="product-grid">{deals.map((product) => <ProductCard key={product.id} product={product} />)}</div>}
    </div>
  );
}

import Directory from './Directory';
import { useEffect, useState } from 'react';
import { getProducts } from '../../api/catalog';
import ProductCard from '../../components/ProductCard';
import { groupProducts } from './options';

export default function Deals() {
  const [products,setProducts] = useState<ReturnType<typeof groupProducts>>();
  const [error,setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    getProducts({}, controller.signal)
      .then(items => setProducts(groupProducts(items.filter(item => item.oldPrice && item.quantity > 0))))
      .catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, []);
  return <Directory kind="offers">
    {error ? <p role="alert">{error}</p> : !products ? <p role="status">Loading deals…</p> :
      products.length ? <>
        <p>Limited-time prices · No coupon needed</p>
        <div className="product-grid" style={{marginBlock:24}}>
          {products.map(product => <ProductCard key={product.product_id} product={product}/>)}
        </div>
      </> : <p>No product discounts available right now.</p>}
  </Directory>;
}

import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getProducts, type CatalogProduct } from '../../api/catalog';
import { useCart } from '../../cart/CartContext';

const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value);

export default function ProductDetail() {
  const { id } = useParams(); const navigate = useNavigate(); const { add } = useCart();
  const [product, setProduct] = useState<CatalogProduct | null>(null); const [error, setError] = useState<string | null>(null);
  useEffect(() => { const controller = new AbortController(); getProducts({}, controller.signal).then((products) => { const found = products.find((item) => String(item.id) === id); if (!found) throw new Error('Product not found'); setProduct(found); }).catch((e) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Unable to load product'); }); return () => controller.abort(); }, [id]);
  if (error) return <div className="container page"><p role="alert">{error}</p><Link to="/shop" className="btn btn--ghost">Back to shop</Link></div>;
  if (!product) return <div className="container page"><p role="status">Loading product...</p></div>;
  const canBuy = product.variant_id !== null && product.price !== null && product.quantity > 0;
  return <div className="container page product-detail">
    <Link to="/shop" className="text-link">← Back to shop</Link>
    <div className="product-detail__grid">
      <div className="product-detail__image">{product.image ? <img src={product.image} alt={product.name} /> : <span>{product.name.slice(0, 2).toUpperCase()}</span>}</div>
      <div><p className="eyebrow">{product.brand || 'Unbranded'}{product.variant_name ? ` · ${product.variant_name}` : ''}</p><h1 className="page__title">{product.name}</h1>
        {product.description && <p className="page__lead">{product.description}</p>}
        {product.specifications && <p className="product__meta">Specifications: {product.specifications}</p>}
        <p className="product-detail__price">{product.price === null ? 'Price not set' : money(product.price)}</p><p className="product__meta">In stock: {product.quantity}</p>
        <button className="btn btn--primary" disabled={!canBuy} onClick={() => { add(product); navigate('/cart'); }}>{canBuy ? 'Add to cart' : 'Unavailable'}</button>
      </div>
    </div>
  </div>;
}

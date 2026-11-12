import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getProducts, type CatalogProduct } from '../../api/catalog';
import { useCart } from '../../cart/CartContext';

const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value);

export default function ProductDetail() {
  const { id } = useParams(); const navigate = useNavigate(); const { add } = useCart();
  const [product, setProduct] = useState<CatalogProduct | null>(null);
  const [variants, setVariants] = useState<CatalogProduct[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getProducts({}, controller.signal).then((products) => {
      const found = products.find((item) => String(item.id) === id);
      if (!found) throw new Error('Product not found');
      setProduct(found); setImageFailed(false);
      setVariants(products.filter((item) => item.product_id === found.product_id));
    }).catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Unable to load product'); });
    return () => controller.abort();
  }, [id]);

  const image = useMemo(() => product?.image, [product]);
  const canBuy = product?.variant_id !== null && product?.variant_id !== undefined && product?.price !== null && product.quantity > 0;
  if (error) return <div className="container page"><p role="alert">{error}</p><Link to="/shop" className="btn btn--ghost">Back to shop</Link></div>;
  if (!product) return <div className="container page"><p role="status">Loading product...</p></div>;
  return <div className="container page product-detail">
    <Link to="/shop" className="text-link">← Back to shop</Link>
    <div className="product-detail__grid">
      <div className="product-detail__image">{image && !imageFailed ? <img src={image} alt={product.name} onError={() => setImageFailed(true)} /> : <span aria-hidden="true">{product.name.slice(0, 2).toUpperCase()}</span>}</div>
      <div>
        <p className="eyebrow">{product.brand || 'Unbranded'}{product.variant_name ? ` · ${product.variant_name}` : ''}</p>
        <h1 className="page__title">{product.name}</h1>
        {product.description && <p className="page__lead">{product.description}</p>}
        {variants.length > 1 && <label className="product__variant-picker">Variant<select value={String(product.variant_id ?? '')} onChange={(event) => { const selected = variants.find((item) => String(item.variant_id) === event.target.value); if (selected) { setProduct(selected); navigate(`/products/${selected.id}`, { replace: true }); } }}><option value="" disabled>Select a variant</option>{variants.map((variant) => <option key={variant.variant_id} value={String(variant.variant_id ?? '')}>{variant.variant_name || variant.sku || `Variant ${variant.variant_id}`}</option>)}</select></label>}
        {product.specifications && <p className="product__meta">Specifications: {product.specifications}</p>}
        {product.sku && <p className="product__meta">SKU: {product.sku}</p>}
        <p className="product-detail__price">{product.price === null ? 'Price not set' : money(product.price)}</p>
        <p className="product__meta">{product.quantity > 0 ? `In stock: ${product.quantity}` : 'Out of stock'}</p>
        <button className="btn btn--primary" disabled={!canBuy} onClick={() => { add(product); navigate('/cart'); }}>{product.variant_id === null ? 'Variant unavailable' : product.quantity <= 0 ? 'Out of stock' : product.price === null ? 'Price unavailable' : 'Add to cart'}</button>
      </div>
    </div>
  </div>;
}

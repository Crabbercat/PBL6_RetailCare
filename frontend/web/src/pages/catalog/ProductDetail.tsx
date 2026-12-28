import { variantOptions } from './options';
import { canAddProduct } from '../../components/storefrontRules';
import './options.css';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getProducts, type CatalogProduct } from '../../api/catalog';
import { useCart } from '../../cart/CartContext';

const money = (value: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value);

export default function ProductDetail() {
  const { id } = useParams();
  return <Details key={id} id={id} />;
}

function Details({ id }: { id?: string }) {
  const navigate = useNavigate(); const { add } = useCart();
  const [choices, setChoices] = useState<string[]>([]);
  const [variants, setVariants] = useState<CatalogProduct[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getProducts({}, controller.signal).then((products) => {
      const found = products.find((item) => id === 'p-' + item.product_id || String(item.id) === id);
      if (!found) throw new Error('We could not find this product. Please choose another item from the shop.');

      setVariants(products.filter((item) => item.product_id === found.product_id));
    }).catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Unable to load product'); });
    return () => controller.abort();
  }, [id]);

  if (error) return <div className="container page"><p role="alert">{error}</p><Link to="/shop" className="btn btn--ghost">Back to shop</Link></div>;
  if (!variants.length) return <div className="container page"><p role="status">Loading product...</p></div>;
  const { fields, product, complete } = variantOptions(variants, choices);
  const image = product.image;
  const canBuy = complete && canAddProduct(product);
  const descriptions = product.description?.split('\n') ?? [];
  const description = descriptions.length === 1 ? descriptions[0] : complete
    ? descriptions.find(line => fields.every(({values}, i) => values.length === 1 || line.includes(choices[i]))) : null;
  return <div className="container page product-detail">
    <Link to="/shop" className="text-link">← Back to shop</Link>
    <div className="product-detail__grid">
      <div className="product-detail__image">{image && !imageFailed ? <img src={image} alt={product.name} onError={() => setImageFailed(true)} /> : <span aria-hidden="true">{product.name.slice(0, 2).toUpperCase()}</span>}</div>
      <div>
        <p className="eyebrow">{product.brand || 'Unbranded'}{complete && product.variant_name ? ` · ${product.variant_name}` : ''}</p>
        <h1 className="page__title">{product.name}</h1>
        {fields.map(({ label, values }, index) => (
          <label className="option-field" key={label}>{label}
            <select disabled={index > choices.length} value={choices[index] ?? ''} onChange={event => {
              setChoices([...choices.slice(0, index), event.target.value]);
              setImageFailed(false);
            }}>
              <option value="" disabled>Choose {label.toLowerCase()}</option>
              {values.map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
        ))}
        {description && <p className="page__lead">{description}</p>}
        {complete && product.specifications && <p className="product__meta">Specifications: {product.specifications}</p>}
        {complete && product.sku && <p className="product__meta">SKU: {product.sku}</p>}
        <p className="product-detail__price" style={product.oldPrice ? {whiteSpace:'nowrap',fontSize:'min(1.5rem, 4.5vw)'} : undefined}>
          {product.oldPrice && <del style={{fontSize:'.75em',color:'var(--muted)',fontWeight:400,marginRight:10}}>{money(product.oldPrice)}</del>}
          {product.price === null ? 'Price not set' : (complete ? '' : 'From ') + money(product.price)}
        </p>
        {product.oldPrice && product.price !== null && <p>Save {money(product.oldPrice-product.price)}</p>}
        <p className="product__meta">{!complete ? 'Select options to check availability' : product.quantity > 0 ? `In stock: ${product.quantity}` : 'Out of stock'}</p>
        <button className="btn btn--primary" disabled={!canBuy} onClick={() => { add(product); navigate('/cart'); }}>{!complete ? 'Select options' : product.variant_id === null ? 'Variant unavailable' : product.quantity <= 0 ? 'Out of stock' : product.price === null ? 'Price unavailable' : 'Add to cart'}</button>
      </div>
    </div>
  </div>;
}

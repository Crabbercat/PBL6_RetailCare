import { useState } from 'react';
import { Link } from 'react-router-dom';
import { swatches } from './swatches';
import type { CatalogProduct } from '../api/catalog';
import './ProductCard.css';

export type Product = {
  id: number;
  name: string;
  price: number | null;
  oldPrice?: number;
  rating?: number;
  reviews?: number;
  image?: string; // URL ảnh; để trống sẽ hiện khung màu
  badge?: string; // ví dụ "New", "Best seller"
};

type ProductCardProps = {
  product: CatalogProduct & { variants: CatalogProduct[] };
};

const money = (n: number) => new Intl.NumberFormat('vi-VN', {
  style: 'currency', currency: 'VND', maximumFractionDigits: 0,
}).format(n);

export default function ProductCard({ product }: ProductCardProps) {
  const [failed, setFailed] = useState(false);
  const colors = swatches(product.variants);
  return (
    <article className="product-card">
      <Link className="product-card__link" to={`/products/p-${product.product_id}`}>
        <div className="product-card__media">
          {product.image && !failed
            ? <img src={product.image} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
            : <span className="product-card__placeholder">{product.name.slice(0, 2)}</span>}
          {product.quantity <= 0 && <span className="product-card__badge">Out of stock</span>}
          {product.quantity > 0 && product.oldPrice && product.price !== null &&
            <span className="product-card__badge product-card__badge--sale">−{Math.round(100 * (1 - product.price / product.oldPrice))}%</span>}
        </div>
        <div className="product-card__body">
          <span className="product-card__brand">{product.brand}</span>
          <h3 className="product-card__name">{product.name}</h3>
          <div className="product-card__colors">
            {colors.map(([name, background]) => <span key={name} role="img" aria-label={name} title={name} style={{ background }} />)}
          </div>
          <p className="product-card__price">
            {product.oldPrice && <del>{money(product.oldPrice)}</del>}
            <span>{product.price === null ? 'Price not set' : money(product.price)}</span>
          </p>
        </div>
      </Link>
    </article>
  );
}

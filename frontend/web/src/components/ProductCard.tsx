import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Star } from 'lucide-react';
import { useCart } from '../cart/CartContext';
import type { CatalogProduct } from '../api/catalog';
import { canAddProduct } from './storefrontRules';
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
  product: CatalogProduct;
  onAddToCart?: (product: CatalogProduct) => void;
};

const money = (n: number) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'VND', maximumFractionDigits: 0,
}).format(n);

export default function ProductCard({ product, onAddToCart }: ProductCardProps) {
  const { add } = useCart();
  const navigate = useNavigate();
  const { name, price, oldPrice, rating, reviews, image, badge } = product;
  const [imageFailed, setImageFailed] = useState(false);
  const discount = oldPrice && price !== null ? Math.round((1 - price / oldPrice) * 100) : 0;
  const label = discount > 0 ? `-${discount}%` : badge;

  return (
    <article
      className="product-card"
      role="link"
      tabIndex={0}
      onClick={() => navigate(`/products/${product.id}`)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          navigate(`/products/${product.id}`);
        }
      }}
    >
      <Link to={`/products/${product.id}`} className="product-card__media" aria-label={name}>
        {image && !imageFailed ? <img src={image} alt={name} loading="lazy" decoding="async" onError={() => setImageFailed(true)} /> : <span className="product-card__placeholder" aria-hidden="true">{name.slice(0, 2).toUpperCase()}</span>}
        {label && (
          <span className={`product-card__badge${discount > 0 ? ' product-card__badge--sale' : ''}`}>
            {label}
          </span>
        )}
      </Link>

      <div className="product-card__body">
        <h3 className="product-card__name">{name}</h3>
        {rating !== undefined && reviews !== undefined && (
          <p className="product-card__rating" aria-label={`Rated ${rating} out of 5, ${reviews} reviews`}>
            <Star size={14} fill="currentColor" aria-hidden="true" />
            <span>{rating.toFixed(1)}</span>
            <span className="product-card__reviews">({reviews})</span>
          </p>
        )}
        <p className="product-card__prices">
          <span className="product-card__price">{price === null ? 'Price not set' : money(price)}</span>
          {oldPrice && <s className="product-card__old">{money(oldPrice)}</s>}
        </p>
        <button
          type="button"
          className="btn btn--primary btn--sm btn--block"
          disabled={!canAddProduct(product)}
          onClick={(event) => {
            event.stopPropagation();
            if (onAddToCart) onAddToCart(product); else add(product);
          }}
        >
          {product.variant_id === null ? 'Variant unavailable' : product.quantity <= 0 ? 'Out of stock' : product.price === null ? 'Price unavailable' : 'Add to cart'}
        </button>
      </div>
    </article>
  );
}

import { Link, useNavigate } from 'react-router-dom';
import { Star } from 'lucide-react';
import { useCart } from '../cart/CartContext';
import type { CatalogProduct } from '../api/catalog';
import './ProductCard.css';

export type Product = {
  id: number;
  name: string;
  price: number;
  oldPrice?: number;
  rating?: number;
  reviews?: number;
  image?: string; // URL ảnh; để trống sẽ hiện khung màu
  badge?: string; // ví dụ "New", "Best seller"
};

type ProductCardProps = {
  product: CatalogProduct & { price: number };
  onAddToCart?: (product: CatalogProduct & { price: number }) => void;
};

const money = (n: number) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'VND', maximumFractionDigits: 0,
}).format(n);

export default function ProductCard({ product, onAddToCart }: ProductCardProps) {
  const { add } = useCart();
  const navigate = useNavigate();
  const { name, price, oldPrice, rating, reviews, image, badge } = product;
  const discount = oldPrice ? Math.round((1 - price / oldPrice) * 100) : 0;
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
        {image ? <img src={image} alt="" loading="lazy" decoding="async" /> : <span className="product-card__placeholder" aria-hidden="true">{name.slice(0, 2).toUpperCase()}</span>}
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
          <span className="product-card__price">{money(price)}</span>
          {oldPrice && <s className="product-card__old">{money(oldPrice)}</s>}
        </p>
        <button
          type="button"
          className="btn btn--primary btn--sm btn--block"
          disabled={product.price === null || product.quantity <= 0}
          onClick={(event) => {
            event.stopPropagation();
            if (onAddToCart) onAddToCart(product); else add(product);
          }}
        >
          Add to cart
        </button>
      </div>
    </article>
  );
}

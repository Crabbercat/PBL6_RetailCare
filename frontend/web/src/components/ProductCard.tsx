import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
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
  product: Product;
  onAddToCart?: (product: Product) => void;
};

const money = (n: number) => `$${n.toFixed(2)}`;

export default function ProductCard({ product, onAddToCart }: ProductCardProps) {
  const { name, price, oldPrice, rating, reviews, image, badge } = product;
  const discount = oldPrice ? Math.round((1 - price / oldPrice) * 100) : 0;
  const label = discount > 0 ? `-${discount}%` : badge;

  return (
    <article className="product-card">
      <Link to="/shop" className="product-card__media" aria-label={name}>
        {image && <img src={image} alt="" loading="lazy" decoding="async" />}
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
          onClick={() => onAddToCart?.(product)}
        >
          Add to cart
        </button>
      </div>
    </article>
  );
}

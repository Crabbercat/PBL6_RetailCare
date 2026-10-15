import { Link } from 'react-router-dom';

const CATEGORIES = ['Electronics', 'Home & Kitchen', 'Fashion', 'Beauty', 'Sports', 'Toys', 'Books', 'Photography'];

export default function Categories() {
  return (
    <div className="container page">
      <h1 className="page__title">Categories</h1>
      <ul className="category-list">
        {CATEGORIES.map((name) => (
          <li key={name}>
            <Link to="/shop" className="category">{name}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

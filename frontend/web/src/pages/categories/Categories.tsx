import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { getCategories, type Category } from '../../api/catalog';

export default function Categories() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    getCategories(controller.signal)
      .then(setCategories)
      .catch((loadError: unknown) => {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : 'Unable to load categories');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  return (
    <div className="container page">
      <h1 className="page__title">Categories</h1>
      {error ? (
        <p role="alert">Unable to load categories: {error}</p>
      ) : loading ? (
        <p role="status">Loading categories...</p>
      ) : categories.length === 0 ? (
        <p role="status">No categories available.</p>
      ) : (
        <ul className="category-list">
          {categories.map(({ category_id, parent_id, name, description }) => (
            <li key={category_id}>
              <Link to={`/shop?category_id=${category_id}`} className="category">
                <strong>{name}</strong>
                {description && <span className="category__description">{description}</span>}
                <span className="category__id">Category #{category_id}{parent_id ? ` · Parent #${parent_id}` : ''}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

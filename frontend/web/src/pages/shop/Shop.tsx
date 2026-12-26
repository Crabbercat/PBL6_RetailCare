import { useEffect, useRef, useState } from 'react';
import { Cable, Camera, Headphones, Laptop, Network, Package, Smartphone, Tablet, type LucideIcon } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { getCategories, getProducts, type Category, type CatalogProduct } from '../../api/catalog';
import ProductCard from '../../components/ProductCard';
import { matchesCatalogSearch } from '../../components/storefrontRules';
import './Shop.css';

const categoryIcons: Record<string, LucideIcon> = {
  phones: Smartphone,
  phone: Smartphone,
  laptop: Laptop,
  laptops: Laptop,
  tablets: Tablet,
  tablet: Tablet,
  accessories: Cable,
  accessory: Cable,
  networking: Network,
  audio: Headphones,
  cameras: Camera,
  camera: Camera,
};

function getCategoryIcon(name: string) {
  return categoryIcons[name.trim().toLocaleLowerCase()] ?? Package;
}

export default function Shop() {
  const [searchParams, setSearchParams] = useSearchParams();
  const categoryId = searchParams.get('category_id') ?? undefined;
  const brand = searchParams.get('brand') ?? undefined;
  const query = searchParams.get('q')?.trim().toLocaleLowerCase() ?? '';
  const focusSearch = searchParams.get('focus') === 'search';
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    setLoading(true);
    Promise.all([
      getProducts({ categoryId, brand }, controller.signal),
      getCategories(controller.signal),
    ])
      .then(([nextProducts, nextCategories]) => {
        setProducts(nextProducts);
        setCategories(nextCategories);
      })
      .catch((loadError: unknown) => {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : 'Unable to load products');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [categoryId, brand, reloadKey]);

  useEffect(() => {
    if (focusSearch) searchInputRef.current?.focus();
  }, [focusSearch]);

  const visibleProducts = products.filter((product) => matchesCatalogSearch(product, query));
  const selectedCategory = categoryId ? categories.find((category) => String(category.category_id) === categoryId) : undefined;
  const categoryTitle = selectedCategory?.name ?? 'All products';
  const categoryDescription = selectedCategory?.description ?? 'Browse our complete collection of products.';

  return (
    <div className="container page">
      <h1 className="page__title">Shop{brand ? ` · ${brand}` : ''}</h1>
      <nav className="shop-categories" aria-label="Product categories">
        <Link className={`shop-category${!categoryId ? ' is-selected' : ''}`} to="/shop" aria-current={!categoryId ? 'page' : undefined}>
          <span className="shop-category__icon"><Package size={25} strokeWidth={1.8} /></span>
          <span className="shop-category__name">All</span>
        </Link>
        {categories.map((category) => {
          const Icon = getCategoryIcon(category.name);
          const isSelected = String(category.category_id) === categoryId;
          return <Link className={`shop-category${isSelected ? ' is-selected' : ''}`} key={category.category_id} to={`/shop?category_id=${category.category_id}`} aria-current={isSelected ? 'page' : undefined}>
            <span className="shop-category__icon"><Icon size={25} strokeWidth={1.8} /></span>
            <span className="shop-category__name">{category.name}</span>
          </Link>;
        })}
      </nav>
      <section className="shop-category-intro" aria-live="polite">
        <h1>{categoryTitle}{brand ? ` · ${brand}` : ''}</h1>
        <p>{categoryDescription}</p>
      </section>
      <form className="shop-search" onSubmit={(event) => { event.preventDefault(); const value = String(new FormData(event.currentTarget).get('q') ?? '').trim(); const next = new URLSearchParams(searchParams); value ? next.set('q', value) : next.delete('q'); next.delete('focus'); setSearchParams(next); }}><input ref={searchInputRef} name="q" defaultValue={searchParams.get('q') ?? ''} placeholder="Search products, brands or SKU" aria-label="Search products" /><button className="btn btn--primary">Search</button></form>
      {error ? (
        <div className="state-message state-message--error" role="alert"><strong>We couldn't load the catalog.</strong><span>Check that the catalog service is running, then try again.</span><div className="state-message__actions"><button className="btn btn--primary btn--sm" type="button" onClick={() => setReloadKey((value) => value + 1)}>Try again</button></div></div>
      ) : loading ? (
        <p role="status">Loading products...</p>
      ) : visibleProducts.length === 0 ? (
        <p role="status">{query ? `No products match “${query}”.` : categoryId ? 'No products in this category.' : 'No products available.'}</p>
      ) : (
        <div className="product-grid">
          {visibleProducts.map((product) => <ProductCard key={product.id} product={product} />)}
        </div>
      )}
    </div>
  );
}

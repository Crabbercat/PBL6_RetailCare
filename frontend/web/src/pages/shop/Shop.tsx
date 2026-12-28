import { brandLines } from '../catalog/brandLines';
import { groupProducts } from '../catalog/options';
import { useEffect, useRef, useState } from 'react';
import {
  Aperture, BatteryCharging, Cable, Camera, Cctv, Cpu, Disc3, Drone, Gamepad2,
  Headphones, Joystick, Laptop, LayoutGrid, Mic, Monitor, MonitorUp, Mouse,
  Network, Package, PcCase, Printer, PrinterCheck, Smartphone, Speaker, Tablet,
  Tv, Video, Watch, type LucideIcon,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { getCategories, getProducts, type Category, type CatalogProduct } from '../../api/catalog';
import ProductCard from '../../components/ProductCard';
import { matchesCatalogSearch } from '../../components/storefrontRules';
import './Shop.css';

const PAGE_SIZE = 20;

function ProductPage({ products }: { products: ReturnType<typeof groupProducts> }) {
  const [count, setCount] = useState(4);
  useEffect(() => {
    if (count >= products.length) return;
    const timer = window.setTimeout(() => setCount(value => value + 4), 100);
    return () => window.clearTimeout(timer);
  }, [count, products.length]);

  return <div className="product-grid" aria-busy={count < products.length}>
    {products.slice(0, count).map(product => <ProductCard key={product.product_id} product={product} />)}
  </div>;
}

const categoryIcons: Record<string, LucideIcon> = {
  'action cameras': Video,
  'camera lenses': Aperture,
  'desktop pcs': PcCase,
  drones: Drone,
  'game consoles': Joystick,
  'game controllers': Gamepad2,
  headphones: Headphones,
  mice: Mouse,
  microphones: Mic,
  'monitor mounts': MonitorUp,
  monitors: Monitor,
  'pc components': Cpu,
  'photo printers': PrinterCheck,
  'power banks': BatteryCharging,
  printers: Printer,
  'robot vacuums': Disc3,
  'security cameras': Cctv,
  smartwatches: Watch,
  speakers: Speaker,
  tvs: Tv,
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

  const visibleProducts = groupProducts(products.filter((product) => matchesCatalogSearch(product, query)));
  const pages = Math.ceil(visibleProducts.length / PAGE_SIZE);
  const requested = Number(searchParams.get('page'));
  const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, pages || 1) : 1;
  const start = (page - 1) * PAGE_SIZE;
  const first = Math.max(1, Math.min(page - 2, pages - 4));
  function pageLink(number: number) {
    const params = new URLSearchParams(searchParams);
    params.delete('focus');
    params.set('page', String(number));
    return { search: params.toString() };
  }

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page, query, categoryId, brand]);

  const selectedCategory = categoryId ? categories.find((category) => String(category.category_id) === categoryId) : undefined;
  const categoryTitle = selectedCategory?.name ?? 'All products';
  const categoryDescription = (brand && brandLines[brand.toLowerCase()]) || selectedCategory?.description || 'Browse our complete collection of products.';

  return (
    <div className="container page">
      <h1 className="page__title">Shop{brand ? ` · ${brand}` : ''}</h1>
      <nav className="shop-categories" aria-label="Product categories">
        <Link className={`shop-category${!categoryId ? ' is-selected' : ''}`} to="/shop" aria-current={!categoryId ? 'page' : undefined}>
          <span className="shop-category__icon"><LayoutGrid size={25} strokeWidth={1.8} /></span>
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
      <form className="shop-search" onSubmit={(event) => { event.preventDefault(); const value = String(new FormData(event.currentTarget).get('q') ?? '').trim(); const next = new URLSearchParams(searchParams); value ? next.set('q', value) : next.delete('q'); next.delete('focus'); next.delete('page'); setSearchParams(next); }}><input key={query} ref={searchInputRef} name="q" defaultValue={searchParams.get('q') ?? ''} placeholder="Search products, brands or SKU" aria-label="Search products" /><button className="btn btn--primary">Search</button></form>
      {error ? (
        <div className="state-message state-message--error" role="alert"><strong>We couldn't load the catalog.</strong><span>Check that the catalog service is running, then try again.</span><div className="state-message__actions"><button className="btn btn--primary btn--sm" type="button" onClick={() => setReloadKey((value) => value + 1)}>Try again</button></div></div>
      ) : loading ? (
        <p role="status">Loading products...</p>
      ) : visibleProducts.length === 0 ? (
        <p role="status">{query ? `No products match “${query}”.` : categoryId ? 'No products in this category.' : 'No products available.'}</p>
      ) : (
        <>
          <p className="shop-range" role="status">{start + 1}&ndash;{Math.min(start + PAGE_SIZE, visibleProducts.length)} of {visibleProducts.length} products</p>
          <ProductPage key={searchParams.toString()} products={visibleProducts.slice(start, start + PAGE_SIZE)} />
          {pages > 1 && (
            <nav className="shop-pagination" aria-label="Product pages">
              {page > 1 && <Link to={pageLink(page - 1)} aria-label="Previous page">&larr;</Link>}
              {Array.from({ length: Math.min(5, pages) }, (_, i) => first + i).map(number => (
                <Link key={number} to={pageLink(number)} aria-label={'Page ' + number}
                  aria-current={page === number ? 'page' : undefined}>{number}</Link>
              ))}
              {page < pages && <Link to={pageLink(page + 1)} aria-label="Next page">&rarr;</Link>}
            </nav>
          )}
        </>
      )}
    </div>
  );
}

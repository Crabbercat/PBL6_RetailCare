import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BadgeCheck, Headphones, LockKeyhole, Search, ShieldCheck, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { groupProducts } from '../catalog/options';
import { getCategories, getProducts, type Category, type CatalogProduct } from '../../api/catalog';
import './Home.css';


const services: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: BadgeCheck, title: 'Genuine products', text: 'Clear product information and trusted choices.' },
  { icon: ShieldCheck, title: 'Transparent warranty', text: 'Track devices and coverage from your account.' },
  { icon: LockKeyhole, title: 'Easy checkout', text: 'A streamlined, secure and clear buying journey.' },
  { icon: Headphones, title: 'Thoughtful support', text: 'Help is always available after your purchase.' },
];

export default function Home() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([getCategories(controller.signal), getProducts({}, controller.signal)])
      .then(([nextCategories, nextProducts]) => { setCategories(nextCategories); setProducts(nextProducts); })
      .catch((loadError: unknown) => { if (!controller.signal.aborted) setError(loadError instanceof Error ? loadError.message : 'Unable to load data.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reloadKey]);
  const available = useMemo(() => groupProducts(products.filter(p => p.price !== null && p.quantity > 0)), [products]);
  const featured = available.filter(p => new Set(p.variants.map(v => v.image).filter(Boolean)).size > 1);
  const picks = [...new Set([...featured, ...available])].slice(0, 4);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (!featured.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => setFrame(value => value + 1), 4000);
    return () => window.clearInterval(timer);
  }, [featured.length]);
  return <div className="home">
    <section className="hero container"><div className="hero__copy"><p className="eyebrow">Discover RetailCare</p><h1>Technology at its best<br /><em>Experience the difference</em></h1><p className="hero__lead">Discover modern devices with dependable care and warranty services for every purchase.</p><div className="hero__actions"><Link className="btn btn--primary" to="/shop">Explore products <ArrowRight size={17} /></Link><Link className="btn btn--ghost" to="/support">Explore services</Link></div></div></section>
    <section className="trust-strip container" aria-label="RetailCare commitments">{services.map(({ icon: Icon, title, text }) => <div className="trust-strip__item" key={title}><Icon size={22} /><div><strong>{title}</strong><span>{text}</span></div></div>)}</section>
    <section className="home-section container" aria-labelledby="featured-title"><div className="section-heading"><div><p className="eyebrow">Selected for you</p><h2 id="featured-title">Featured products.</h2><p>Devices designed for modern life.</p></div><Link className="text-link" to="/shop">View all <ArrowRight size={16} /></Link></div>{error ? <div className="state-message state-message--error" role="alert"><strong>We couldn't load the featured products.</strong><span>Check that the catalog service is running, then try again.</span><div className="state-message__actions"><button className="btn btn--primary btn--sm" type="button" onClick={() => setReloadKey((value) => value + 1)}>Try again</button><Link className="btn btn--ghost btn--sm" to="/shop">Browse shop</Link></div></div> : loading ? <p className="state-message" role="status">Loading featured products...</p> : available.length ? <div className="featured-grid">{picks.map(product => {
      const images = [...new Set(product.variants.map(v => v.image).filter(Boolean))];
      return <Link className="featured-card" key={product.product_id} to={'/products/p-' + product.product_id}>
        <div className="featured-card__meta"><span>{product.brand}</span><strong>{product.name}</strong></div>
        {images.length > 0 && <img className="featured-card__product" src={images[frame % images.length]} alt="" />}
      </Link>;
    })}</div> : <div className="state-message"><strong>No featured products are available right now.</strong><span>Browse the full catalog to see all available products.</span><Link className="btn btn--ghost btn--sm" to="/shop">Browse shop</Link></div>}</section>
    <section className="category-section" aria-labelledby="category-title"><div className="container"><div className="section-heading"><div><p className="eyebrow">Product categories</p><h2 id="category-title">Explore your way.</h2></div><Link className="text-link" to="/categories">All categories <ArrowRight size={16} /></Link></div><div className="category-grid">{categories.slice(0, 6).map((category) => <Link className="category-card" key={category.category_id} to={`/shop?category_id=${category.category_id}`}><img alt="" loading="lazy" src={products.find(p => p.category_id === category.category_id && p.image)?.image ?? "/care-device.jpg"} /><strong>{category.name}</strong><span>{category.description ?? 'Explore the collection'}</span><ArrowRight size={18} /></Link>)}</div></div></section>
    <section className="care-section container"><div className="care-section__visual"><div className="care-dashboard"><div className="care-dashboard__top"><span>My devices</span><span className="care-dot" /></div><strong>RetailCare device</strong><small>Serial •••• 4K9P</small><div className="care-progress"><span /></div><div className="care-dashboard__row"><span>Warranty status</span><b>Checking</b></div></div></div><div className="care-section__copy"><p className="eyebrow">RetailCare services</p><h2>Warranty made simple.<br /><em>Peace of mind, longer.</em></h2><p>Manage devices, track coverage and request support from your account.</p><ul><li>Look up devices by serial number</li><li>Track order and repair history</li><li>Receive timely support updates</li></ul><Link className="btn btn--primary" to="/assets">Manage devices <ArrowRight size={17} /></Link></div></section>
    <section className="account-cta container"><div><p className="eyebrow">One account, every experience</p><h2>Technology feels better<br />when it is cared for.</h2></div><div className="account-cta__links"><Link to="/profile">View account <ArrowRight size={16} /></Link><Link to="/support">Get support <ArrowRight size={16} /></Link></div></section>
    <section className="lookup container"><div><Search size={24} /><div><p className="eyebrow">Already own a device?</p><h2>Manage your warranty</h2><p>Sign in to view devices, orders and support history.</p></div></div><Link className="btn btn--ghost" to="/assets">Open warranty center</Link></section>
  </div>;
}

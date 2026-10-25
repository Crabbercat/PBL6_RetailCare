import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
	ArrowRight,
	BadgeCheck,
	Lock,
	RotateCcw,
	ShieldCheck,
	Truck,
	type LucideIcon,
} from 'lucide-react';
import AutoSlider from '../../components/AutoSlider';
import ProductCard from '../../components/ProductCard';
import {
	getCategories,
	getProducts,
	type Category,
	type CatalogProduct,
} from '../../api/catalog';
import './Home.css';

const HOME_CONTENT = {
	hero: {
		title: 'Discover your next favorite device',
		subtitle: 'Explore products from our catalog.',
	},
	trust: [
		{ icon: 'badge-check', title: 'Genuine Products', text: 'Browse products from our catalog.' },
		{ icon: 'shield-check', title: 'Warranty Support', text: 'Warranty details are available for registered devices.' },
		{ icon: 'rotate', title: 'Helpful Support', text: 'Our team is here to help with your purchase.' },
		{ icon: 'lock', title: 'Secure Shopping', text: 'Contact us for assistance with your order.' },
	],
	banners: [
		{ icon: 'truck', title: 'Explore the catalog', text: 'See the products currently available.', cta: 'Shop now', to: '/shop', variant: 'primary' as const },
		{ icon: 'badge-check', title: 'Browse categories', text: 'Find products by category.', cta: 'View categories', to: '/categories', variant: 'soft' as const },
	],
	newsletter: {
		title: 'Stay in the loop',
		text: 'Newsletter subscriptions are not available yet.',
	},
};

const CONTENT_ICONS: Record<string, LucideIcon> = {
	'badge-check': BadgeCheck,
	'shield-check': ShieldCheck,
	rotate: RotateCcw,
	lock: Lock,
	truck: Truck,
};

/* ------------------------------ Thành phần nhỏ ---------------------------- */

function SectionHead({ id, title, to }: { id: string; title: string; to?: string }) {
	return (
		<div className="home-section__head">
		<h2 id={id} className="home-section__title">{title}</h2>
		{to && (
			<Link to={to} className="home-section__link">
			View all <ArrowRight size={16} aria-hidden="true" />
			</Link>
		)}
		</div>
	);
}

function Newsletter({ content }: { content: typeof HOME_CONTENT.newsletter }) {
	return (
		<div className="newsletter">
		<div>
			<h2 className="newsletter__title">{content.title}</h2>
			<p className="newsletter__text">{content.text}</p>
		</div>
		</div>
	);
}

/* ---------------------------------- Trang --------------------------------- */

export default function Home() {
	const [data, setData] = useState<{
	categories: Category[];
	products: CatalogProduct[];
	} | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		const controller = new AbortController();
		Promise.all([
			getCategories(controller.signal),
			getProducts({}, controller.signal),
		])
			.then(([categories, products]) => {
				setData({ categories, products });
			})
			.catch((loadError: unknown) => {
				if (!controller.signal.aborted) {
					setError(loadError instanceof Error ? loadError.message : 'Unable to load home page data');
				}
			});

		return () => controller.abort();
	}, []);

	if (error) {
		return <p className="container" role="alert">Unable to load home page data: {error}</p>;
	}
	if (!data) {
		return <p className="container" role="status">Loading home page...</p>;
	}
	const pricedProducts = data.products.filter(
		(product): product is CatalogProduct & { price: number } => product.price !== null,
	);

	return (
		<div className="home">
		{/* 1. Panel trống: banner giới thiệu sản phẩm / quảng cáo */}
		<div className="container">
			<section className="promo-panel" aria-label="Catalog introduction">
			<p className="promo-panel__title">{HOME_CONTENT.hero.title}</p>
			<p className="promo-panel__hint">{HOME_CONTENT.hero.subtitle}</p>
			</section>

			{/* 2. Bốn cam kết */}
			<ul className="trust" aria-label="Our promises">
			{HOME_CONTENT.trust.map(({ icon, title, text }) => {
				const Icon = CONTENT_ICONS[icon] ?? BadgeCheck;
				return (
				<li key={title} className="trust__item">
				<span className="trust__icon"><Icon size={22} aria-hidden="true" /></span>
				<div>
					<p className="trust__title">{title}</p>
					<p className="trust__text">{text}</p>
				</div>
				</li>
				);
			})}
			</ul>
		</div>

		{/* 3. Categories from PostgreSQL */}
		<section className="home-section" aria-labelledby="popular-categories">
			<div className="container">
			<SectionHead id="popular-categories" title="Popular Categories" to="/categories" />
			<AutoSlider label="Popular categories" itemWidth="min(180px, 44vw)" interval={2500}>
				{data.categories.map(({ category_id, name, description }) => (
				<Link key={category_id} to={`/shop?category_id=${category_id}`} className="cat-tile">
					<span className="cat-tile__icon" aria-hidden="true">#{category_id}</span>
					<strong>{name}</strong>
					{description && <span>{description}</span>}
				</Link>
				))}
			</AutoSlider>
			</div>
		</section>

		{/* Products and prices come from PostgreSQL; the database has no promotion/rating tables. */}
		<section className="home-section" aria-labelledby="catalog-products">
			<div className="container">
			<SectionHead id="catalog-products" title="Products" to="/shop" />
			{pricedProducts.length ? (
				<AutoSlider label="Products" itemWidth="min(250px, 72vw)" interval={3500}>
					{pricedProducts.map((product) => <ProductCard key={product.id} product={product} />)}
				</AutoSlider>
			) : <p role="status">No products with a current price are available yet.</p>}
			</div>
		</section>

		{/* 6. Hai banner khuyến mãi */}
		<section className="home-section" aria-label="Offers">
			<div className="container banners">
			{HOME_CONTENT.banners.map((banner) => {
				const Icon = CONTENT_ICONS[banner.icon] ?? BadgeCheck;
				return (
				<Link key={banner.title} to={banner.to} className={`banner banner--${banner.variant}`}>
					<Icon size={28} aria-hidden="true" />
					<h2 className="banner__title">{banner.title}</h2>
					<p className="banner__text">{banner.text}</p>
					<span className="banner__cta">{banner.cta} <ArrowRight size={16} aria-hidden="true" /></span>
				</Link>
				);
			})}
			</div>
		</section>

		<section className="home-section" aria-label="Newsletter">
			<div className="container">
			<Newsletter content={HOME_CONTENT.newsletter} />
			</div>
		</section>
		</div>
	);
}

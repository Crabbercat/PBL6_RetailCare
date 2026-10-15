import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
	ArrowRight,
	BadgeCheck,
	BookOpen,
	Camera,
	Dumbbell,
	Gamepad2,
	Lock,
	RotateCcw,
	ShieldCheck,
	Shirt,
	Smartphone,
	Sparkles,
	Star,
	Truck,
	Utensils,
	type LucideIcon,
} from 'lucide-react';
import AutoSlider from '../../components/AutoSlider';
import ProductCard, { type Product } from '../../components/ProductCard';
import './Home.css';

/* ------------------------------ Dữ liệu mẫu ------------------------------ */
// Thay bằng dữ liệu từ API. Với ảnh sản phẩm, điền thêm field `image`.

const TRUST: { icon: LucideIcon; title: string; text: string }[] = [
	{ icon: BadgeCheck, title: '100% Genuine Products', text: 'From authorized distributors' },
	{ icon: ShieldCheck, title: 'Official Warranty', text: 'Backed by the manufacturer' },
	{ icon: RotateCcw, title: 'Easy Returns', text: 'Simple return process' },
	{ icon: Lock, title: 'Secure Checkout', text: 'Encrypted payments' },
];

const CATEGORIES: { icon: LucideIcon; name: string; slug: string }[] = [
	{ icon: Smartphone, name: 'Electronics', slug: 'electronics' },
	{ icon: Utensils, name: 'Home & Kitchen', slug: 'home-kitchen' },
	{ icon: Shirt, name: 'Fashion', slug: 'fashion' },
	{ icon: Sparkles, name: 'Beauty', slug: 'beauty' },
	{ icon: Dumbbell, name: 'Sports', slug: 'sports' },
	{ icon: Gamepad2, name: 'Toys', slug: 'toys' },
	{ icon: BookOpen, name: 'Books', slug: 'books' },
	{ icon: Camera, name: 'Photography', slug: 'photography' },
];

const FLASH_DEALS: Product[] = [
	{ id: 1, name: 'Wireless Noise-Cancelling Headphones', price: 89, oldPrice: 149, rating: 4.7, reviews: 312 },
	{ id: 2, name: 'Smart Watch with Heart-Rate Monitor', price: 59, oldPrice: 99, rating: 4.5, reviews: 187 },
	{ id: 3, name: 'Portable Bluetooth Speaker', price: 39, oldPrice: 65, rating: 4.6, reviews: 254 },
	{ id: 4, name: '10,000 mAh Fast-Charge Power Bank', price: 24, oldPrice: 40, rating: 4.8, reviews: 540 },
	{ id: 5, name: 'Wireless Earbuds, Charging Case', price: 45, oldPrice: 79, rating: 4.4, reviews: 623 },
	{ id: 6, name: 'LED Desk Lamp, Dimmable', price: 21, oldPrice: 35, rating: 4.6, reviews: 298 },
	{ id: 7, name: 'USB-C Hub, 7-in-1', price: 29, oldPrice: 49, rating: 4.5, reviews: 412 },
	{ id: 8, name: 'Smart Plug, 4 Pack', price: 19, oldPrice: 32, rating: 4.3, reviews: 356 },
];

const BEST_SELLERS: Product[] = [
	{ id: 11, name: 'Non-Stick Cookware Set, 8 Pieces', price: 79, rating: 4.8, reviews: 921, badge: 'Best seller' },
	{ id: 12, name: 'Ergonomic Office Chair', price: 189, rating: 4.6, reviews: 438 },
	{ id: 13, name: 'Running Shoes, Lightweight', price: 64, rating: 4.7, reviews: 1204, badge: 'Best seller' },
	{ id: 14, name: 'Vitamin C Brightening Serum', price: 18, rating: 4.9, reviews: 2310 },
	{ id: 15, name: 'Mechanical Keyboard, Hot-Swappable', price: 72, rating: 4.7, reviews: 665 },
	{ id: 16, name: 'Yoga Mat, 6 mm Non-Slip', price: 22, rating: 4.5, reviews: 802 },
	{ id: 17, name: 'Building Blocks Set, 500 Pieces', price: 34, rating: 4.8, reviews: 377 },
	{ id: 18, name: 'Stainless Steel Water Bottle', price: 16, rating: 4.6, reviews: 1490 },
];

const NEW_ARRIVALS: Product[] = [
	{ id: 21, name: '4K Action Camera, Waterproof', price: 129, rating: 4.4, reviews: 58, badge: 'New' },
	{ id: 22, name: 'Cotton Overshirt, Relaxed Fit', price: 48, rating: 4.5, reviews: 41, badge: 'New' },
	{ id: 23, name: 'Air Fryer, 5 L Digital', price: 99, rating: 4.7, reviews: 76, badge: 'New' },
	{ id: 24, name: 'Resistance Bands, Set of 5', price: 19, rating: 4.6, reviews: 93, badge: 'New' },
	{ id: 25, name: 'Ceramic Pour-Over Coffee Set', price: 42, rating: 4.7, reviews: 29, badge: 'New' },
	{ id: 26, name: 'Hydrating Face Moisturizer', price: 26, rating: 4.8, reviews: 64, badge: 'New' },
	{ id: 27, name: 'Wooden Puzzle, 1000 Pieces', price: 31, rating: 4.6, reviews: 37, badge: 'New' },
	{ id: 28, name: 'Compact Tripod, Aluminium', price: 37, rating: 4.5, reviews: 52, badge: 'New' },
];

const REVIEWS = [
	{ name: 'Linh N.', text: 'The product matched the description and arrived well packed. The warranty card was inside.' },
	{ name: 'Minh T.', text: 'I returned the wrong size without any hassle, and the refund came through quickly.' },
	{ name: 'Hà P.', text: 'Clear prices, no surprises at checkout. I have ordered three times now.' },
];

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

const pad = (n: number) => String(n).padStart(2, '0');

function msUntilMidnight() {
	const now = new Date();
	const end = new Date(now);
	end.setHours(24, 0, 0, 0);
	return end.getTime() - now.getTime();
}

// Đồng hồ tự cập nhật mỗi giây; tách riêng để chỉ nó render lại, không kéo cả trang
function Countdown() {
	const [left, setLeft] = useState(msUntilMidnight);

	useEffect(() => {
		const timer = setInterval(() => setLeft(msUntilMidnight()), 1000);
		return () => clearInterval(timer);
	}, []);

	const total = Math.floor(left / 1000);
	const parts = [
		{ label: 'hours', value: pad(Math.floor(total / 3600)) },
		{ label: 'minutes', value: pad(Math.floor((total % 3600) / 60)) },
		{ label: 'seconds', value: pad(total % 60) },
	];

	return (
		<div className="countdown" role="timer" aria-label="Time left for today's deals">
		<span className="countdown__text">Ends in</span>
		{parts.map((p) => (
			<span key={p.label} className="countdown__box" aria-label={`${p.value} ${p.label}`}>
			{p.value}
			</span>
		))}
		</div>
	);
}

function Newsletter() {
	const [email, setEmail] = useState('');
	const [done, setDone] = useState(false);

	const handleSubmit = (e: FormEvent) => {
		e.preventDefault();
		if (!email.trim()) return;
		// TODO: gọi API đăng ký nhận tin
		setDone(true);
	};

	return (
		<div className="newsletter">
		<div>
			<h2 className="newsletter__title">Get deals in your inbox</h2>
			<p className="newsletter__text">One email a week with new arrivals and discounts.</p>
		</div>
		{done ? (
			<p className="newsletter__done" role="status">Thanks, you are subscribed.</p>
		) : (
			<form className="newsletter__form" onSubmit={handleSubmit}>
			<input
				type="email"
				className="newsletter__input"
				placeholder="Email address"
				aria-label="Email address"
				value={email}
				onChange={(e) => setEmail(e.target.value)}
				required
			/>
			<button type="submit" className="btn btn--primary">Subscribe</button>
			</form>
		)}
		</div>
	);
}

/* ---------------------------------- Trang --------------------------------- */

export default function Home() {
	return (
		<div className="home">
		{/* 1. Panel trống: banner giới thiệu sản phẩm / quảng cáo */}
		<div className="container">
			<section className="promo-panel" aria-label="Promotions">
			{/* TODO: thay bằng ảnh banner hoặc carousel */}
			<p className="promo-panel__title">Promotion banner</p>
			<p className="promo-panel__hint">Recommended size: 1200 × 400</p>
			</section>

			{/* 2. Bốn cam kết */}
			<ul className="trust" aria-label="Our promises">
			{TRUST.map(({ icon: Icon, title, text }) => (
				<li key={title} className="trust__item">
				<span className="trust__icon"><Icon size={22} aria-hidden="true" /></span>
				<div>
					<p className="trust__title">{title}</p>
					<p className="trust__text">{text}</p>
				</div>
				</li>
			))}
			</ul>
		</div>

		{/* 3. Popular Categories */}
		<section className="home-section" aria-labelledby="popular-categories">
			<div className="container">
			<SectionHead id="popular-categories" title="Popular Categories" to="/categories" />
			<AutoSlider label="Popular categories" itemWidth="min(180px, 44vw)" interval={2500}>
				{CATEGORIES.map(({ icon: Icon, name, slug }) => (
				<Link key={slug} to={`/shop?category=${slug}`} className="cat-tile">
					<span className="cat-tile__icon"><Icon size={24} aria-hidden="true" /></span>
					{name}
				</Link>
				))}
			</AutoSlider>
			</div>
		</section>

		{/* 4. Flash Deals có đồng hồ đếm ngược */}
		<section className="flash" aria-labelledby="flash-deals">
			<div className="container">
			<div className="home-section__head home-section__head--wrap">
				<h2 id="flash-deals" className="home-section__title">Flash Deals</h2>
				<Countdown />
				<Link to="/deals" className="home-section__link">
				View all <ArrowRight size={16} aria-hidden="true" />
				</Link>
			</div>
			<AutoSlider label="Flash deals" itemWidth="min(250px, 72vw)" interval={3000}>
				{FLASH_DEALS.map((p) => <ProductCard key={p.id} product={p} />)}
			</AutoSlider>
			</div>
		</section>

		{/* 5. Best Sellers */}
		<section className="home-section" aria-labelledby="best-sellers">
			<div className="container">
			<SectionHead id="best-sellers" title="Best Sellers" to="/shop" />
			<AutoSlider label="Best sellers" itemWidth="min(250px, 72vw)" interval={3500}>
				{BEST_SELLERS.map((p) => <ProductCard key={p.id} product={p} />)}
			</AutoSlider>
			</div>
		</section>

		{/* 6. Hai banner khuyến mãi */}
		<section className="home-section" aria-label="Offers">
			<div className="container banners">
			<Link to="/deals" className="banner banner--primary">
				<Truck size={28} aria-hidden="true" />
				<h2 className="banner__title">Free shipping on orders over $50</h2>
				<p className="banner__text">Applied automatically at checkout.</p>
				<span className="banner__cta">See deals <ArrowRight size={16} aria-hidden="true" /></span>
			</Link>
			<Link to="/retail" className="banner banner--soft">
				<BadgeCheck size={28} aria-hidden="true" />
				<h2 className="banner__title">Try it in a store first</h2>
				<p className="banner__text">Visit one of our retail locations and see products in person.</p>
				<span className="banner__cta">Find a store <ArrowRight size={16} aria-hidden="true" /></span>
			</Link>
			</div>
		</section>

		{/* 7. New Arrivals */}
		<section className="home-section" aria-labelledby="new-arrivals">
			<div className="container">
			<SectionHead id="new-arrivals" title="New Arrivals" to="/shop" />
			<AutoSlider label="New arrivals" itemWidth="min(250px, 72vw)" interval={4000}>
				{NEW_ARRIVALS.map((p) => <ProductCard key={p.id} product={p} />)}
			</AutoSlider>
			</div>
		</section>

		{/* 8. Đánh giá khách hàng */}
		<section className="home-section" aria-labelledby="customer-reviews">
			<div className="container">
			<SectionHead id="customer-reviews" title="What Customers Say" />
			<ul className="reviews">
				{REVIEWS.map((r) => (
				<li key={r.name} className="review">
					<div className="review__stars" aria-label="Rated 5 out of 5">
					{Array.from({ length: 5 }, (_, i) => (
						<Star key={i} size={16} fill="currentColor" aria-hidden="true" />
					))}
					</div>
					<p className="review__text">{r.text}</p>
					<p className="review__author">
					{r.name} <span className="review__role">Verified buyer</span>
					</p>
				</li>
				))}
			</ul>
			</div>
		</section>

		{/* 9. Đăng ký nhận tin */}
		<section className="home-section" aria-label="Newsletter">
			<div className="container">
			<Newsletter />
			</div>
		</section>
		</div>
	);
}

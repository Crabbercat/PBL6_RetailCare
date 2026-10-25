import { lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import MainLayout from './layouts/MainLayout';

// Mỗi trang là một chunk riêng, chỉ tải khi người dùng vào trang đó
const Home = lazy(() => import('./pages/home/Home'));
const Shop = lazy(() => import('./pages/shop/Shop'));
const Categories = lazy(() => import('./pages/categories/Categories'));
const About = lazy(() => import('./pages/about/About'));
const Placeholder = lazy(() => import('./pages/Placeholder'));
const Admin = lazy(() => import('./pages/admin/Admin'));

export default function App() {
	return (
		<Routes>
			<Route element={<MainLayout />}>
				<Route index element={<Home />} />
				<Route path="shop" element={<Shop />} />
				<Route path="categories" element={<Categories />} />
				<Route path="brands" element={<Placeholder title="Brands" />} />
				<Route path="deals" element={<Placeholder title="Deals" />} />
				<Route path="support" element={<About />} />
				<Route path="retail" element={<Placeholder title="Retail" />} />
				<Route path="admin" element={<Admin />} />
				<Route path="*" element={<Placeholder title="Page not found" />} />
			</Route>
		</Routes>
	);
}

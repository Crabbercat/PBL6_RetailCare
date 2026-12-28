import Operations from './pages/admin/Operations';
import { useAuth } from './auth/AuthContext';
import AccountLayout from './pages/account/AccountLayout';
import Verification from './pages/auth/Verification';
import { lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import MainLayout from './layouts/MainLayout';
import AuthLayout from './layouts/AuthLayout';
import ProtectedRoute, { AdminRoute } from './auth/ProtectedRoute';
import Login from './pages/auth/Login';
import Register from './pages/auth/Register';

// Mỗi trang là một chunk riêng, chỉ tải khi người dùng vào trang đó
const Home = lazy(() => import('./pages/home/Home'));
const Shop = lazy(() => import('./pages/shop/Shop'));
const Categories = lazy(() => import('./pages/categories/Categories'));
const About = lazy(() => import('./pages/about/About'));
const Placeholder = lazy(() => import('./pages/Placeholder'));
const Admin = lazy(() => import('./pages/admin/Admin'));
const Brands = lazy(() => import('./pages/catalog/Brands'));
const Deals = lazy(() => import('./pages/catalog/Deals'));
const Retail = lazy(() => import('./pages/catalog/Retail'));
const ProductDetail = lazy(() => import('./pages/catalog/ProductDetail'));
const Cart = lazy(() => import('./pages/cart/Cart'));
const Checkout = lazy(() => import('./pages/cart/Checkout'));
const Profile = lazy(() => import('./pages/account/Profile'));
const Notifications = lazy(() => import('./pages/account/Notifications'));
const Assets = lazy(() => import('./pages/account/Assets'));
const OrderDetail = lazy(() => import('./pages/account/OrderDetail'));
const Repair = lazy(() => import('./pages/account/Repair'));
const Inventory = lazy(() => import('./pages/admin/Inventory'));

export default function App() {
	const { user } = useAuth();
	return (
		<Routes>
			<Route path="auth" element={<AuthLayout />}>
				{!user && <Route path="email" element={<Verification mode="email" />} />}
				<Route path="password" element={<Verification key="password" mode="password" />} />
				<Route path="login" element={<Login />} />
				<Route path="register" element={<Register />} />
			</Route>
			<Route path="login" element={<Navigate to="/auth/login" replace />} />
			<Route element={<MainLayout />}>
				<Route index element={<Home />} />
				<Route path="products/:id" element={<ProductDetail />} />
				<Route path="cart" element={<Cart />} />
				<Route path="checkout" element={<ProtectedRoute><Checkout /></ProtectedRoute>} />
				<Route element={<ProtectedRoute><AccountLayout /></ProtectedRoute>}>
					<Route path="profile" element={<Profile />} />
					<Route path="notifications" element={<Notifications />} />
					<Route path="assets" element={<Assets />} />
					<Route path="orders/:orderId" element={<OrderDetail />} />
					<Route path="repair" element={<Repair />} />
					{user && <Route path="auth/email" element={<Verification key="email" mode="email" />} />}
					<Route path="auth/phone" element={<Verification key="phone" mode="phone" />} />
				</Route>
				<Route path="shop" element={<Shop />} />
				<Route path="categories" element={<Categories />} />
				<Route path="brands" element={<Brands />} />
				<Route path="deals" element={<Deals />} />
				<Route path="support" element={<About />} />
				<Route path="retail" element={<Retail />} />
				<Route path="operations" element={<ProtectedRoute><Operations /></ProtectedRoute>} />
				<Route path="admin" element={<AdminRoute><Admin /></AdminRoute>} />
				<Route path="admin/inventory" element={<AdminRoute><Inventory /></AdminRoute>} />
				<Route path="*" element={<Placeholder title="Page not found" />} />
			</Route>
		</Routes>
	);
}

import { Link, NavLink } from 'react-router-dom';
import { useState } from 'react';
import { Bell, Moon, Search, ShoppingCart, Sun } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useCart } from '../cart/CartContext';
import { SHOP_NAME } from '../config';
import { applyTheme, getStoredTheme, type ThemeMode } from '../theme';
import './Header.css';

const TABS = [{ label: 'Home', to: '/' }, { label: 'Shop', to: '/shop' }, { label: 'Categories', to: '/categories' }, { label: 'Brands', to: '/brands' }, { label: 'Deals', to: '/deals' }, { label: 'Support', to: '/support' }, { label: 'Retail', to: '/retail' }, { label: 'Admin', to: '/admin' }];

export default function Header() {
  const { user, signOut } = useAuth(); const { count } = useCart(); const [theme, setTheme] = useState<ThemeMode>(getStoredTheme);
  const toggleTheme = () => { const next = theme === 'light' ? 'dark' : 'light'; applyTheme(next); setTheme(next); };
  return <header className="header"><div className="header__inner">
    <Link to="/" className="brand" aria-label={`${SHOP_NAME} – home`}><svg className="brand__logo" width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="currentColor" /><path d="M9 12h14l-1.4 9.2a2 2 0 0 1-2 1.8h-7.2a2 2 0 0 1-2-1.8L9 12Z" fill="var(--color-on-primary)" /><path d="M12.5 12v-1.5a3.5 3.5 0 0 1 7 0V12" fill="none" stroke="var(--color-on-primary)" strokeWidth="1.8" strokeLinecap="round" /></svg><span>{SHOP_NAME}</span></Link>
    <nav className="nav" aria-label="Main">{TABS.map((tab) => <NavLink key={tab.to} to={tab.to} end={tab.to === '/'} className={({ isActive }) => `nav__link${isActive ? ' is-active' : ''}`}>{tab.label}</NavLink>)}</nav>
    <div className="actions"><Link to="/shop" className="icon-btn" aria-label="Search products" title="Search products"><Search size={20} /></Link><Link to="/cart" className="icon-btn" aria-label={`Cart, ${count} items`} title="Cart"><ShoppingCart size={20} />{count > 0 && <span className="icon-btn__badge">{count}</span>}</Link>{user && <Link to="/notifications" className="icon-btn" aria-label="Notifications" title="Notifications"><Bell size={20} /></Link>}<button type="button" className="icon-btn" aria-label="Toggle theme" onClick={toggleTheme}>{theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}</button>{user ? <><Link to="/profile" className="sign-in-btn">{user.username}</Link><button type="button" className="icon-btn" onClick={signOut} aria-label="Sign out">↪</button></> : <Link to="/login" className="sign-in-btn">Sign in</Link>}</div>
  </div></header>;
}

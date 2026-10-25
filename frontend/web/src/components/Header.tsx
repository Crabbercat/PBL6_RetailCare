import { Link, NavLink } from 'react-router-dom';
import { useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { SHOP_NAME } from '../config';
import { applyTheme, getStoredTheme, type ThemeMode } from '../theme';
import './Header.css';

const TABS = [
  { label: 'Home', to: '/' },
  { label: 'Shop', to: '/shop' },
  { label: 'Categories', to: '/categories' },
  { label: 'Brands', to: '/brands' },
  { label: 'Deals', to: '/deals' },
  { label: 'Support', to: '/support' },
  { label: 'Retail', to: '/retail' },
  { label: 'Admin', to: '/admin' },
];

type HeaderProps = {
  cartCount?: number;
  onSearchClick?: () => void;
  onCartClick?: () => void;
};

export default function Header({
  cartCount = 0,
  onSearchClick,
  onCartClick,
}: HeaderProps) {
  const [theme, setTheme] = useState<ThemeMode>(getStoredTheme);

  const toggleTheme = () => {
    const nextTheme = theme === 'light' ? 'dark' : 'light';
    applyTheme(nextTheme);
    setTheme(nextTheme);
  };

  return (
    <header className="header">
      <div className="header__inner">
        <Link to="/" className="brand" aria-label={`${SHOP_NAME} – home`}>
          <svg className="brand__logo" width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="8" fill="currentColor" />
            <path
              d="M9 12h14l-1.4 9.2a2 2 0 0 1-2 1.8h-7.2a2 2 0 0 1-2-1.8L9 12Z"
              fill="var(--color-on-primary)"
            />
            <path
              d="M12.5 12v-1.5a3.5 3.5 0 0 1 7 0V12"
              fill="none"
              stroke="var(--color-on-primary)"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
          <span>{SHOP_NAME}</span>
        </Link>

        <nav className="nav" aria-label="Main">
          {TABS.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.to === '/'}
              className={({ isActive }) => `nav__link${isActive ? ' is-active' : ''}`}
            >
              {tab.label}
            </NavLink>
          ))}
        </nav>

        <div className="actions">
          {/* <button
            type="button"
            className="icon-btn"
            aria-label={`Cart, ${cartCount} items`}
            onClick={onCartClick}
          >
            <ShoppingCart size={20} />
            {cartCount > 0 && <span className="icon-btn__badge">{cartCount}</span>}
          </button> */}
          <button
            type="button"
            className="icon-btn"
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            onClick={toggleTheme}
          >
            {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
          </button>
          <button type="button" className="sign-in-btn">
            Sign in
          </button>
        </div>
      </div>
    </header>
  );
}

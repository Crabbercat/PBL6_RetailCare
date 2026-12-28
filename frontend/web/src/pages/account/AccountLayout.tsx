import { Suspense } from 'react';
import { PageLoader } from '../../layouts/MainLayout';
import { Bell, ShoppingBag, Tags, ChevronDown, Laptop, Package, UserRound, Wrench } from 'lucide-react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import './Account.css';

const pages = [
  { path: '/profile', label: 'My profile', icon: UserRound },
  { path: '/profile?tab=orders', label: 'Orders', icon: Package },
  { path: '/profile?tab=purchases', label: 'Purchases', icon: ShoppingBag },
  { path: '/profile?tab=discounts', label: 'Discounts', icon: Tags },
  { path: '/assets', label: 'Devices & warranties', icon: Laptop },
  { path: '/repair', label: 'Repair', icon: Wrench },
  { path: '/notifications', label: 'Notifications', icon: Bell },
];

export default function AccountLayout() {
  const { user } = useAuth();
  const { pathname, search, key } = useLocation();
  const orders = pathname.startsWith('/orders/') ||
    (pathname === '/profile' && new URLSearchParams(search).get('tab') === 'orders');
  const active = orders ? pages[1] : pages.find(page => page.path === pathname + '?tab=' + new URLSearchParams(search).get('tab')) ?? pages.find(page => page.path === pathname) ?? pages[0];
  const links = <nav aria-label="Account">
    {pages.map(({ path, label, icon: Icon }) => (
      <Link key={path} to={path} aria-current={active.path === path ? 'page' : undefined}>
        <Icon size={19} strokeWidth={1.7} aria-hidden /><span>{label}</span>
      </Link>
    ))}
  </nav>;

  return <div className="account-area">
    <div className="container account-layout">
      <aside className="account-menu">
        <div className="account-id">
          <span aria-hidden>{user?.username?.slice(0, 1).toUpperCase() || 'R'}</span>
          <div><strong>{user?.username || 'RetailCare account'}</strong><small>{user?.email}</small></div>
        </div>
        {links}
        <details key={key}>
          <summary>Account menu <ChevronDown size={18} aria-hidden /></summary>
          {links}
        </details>
      </aside>
      <div className="account-content">
        <Suspense fallback={<PageLoader />}><Outlet key={user?.userId} /></Suspense>
      </div>
    </div>
  </div>;
}

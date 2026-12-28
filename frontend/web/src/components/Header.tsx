import { listNotifications } from '../api/notifications';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Menu, Moon, Search, Settings, ShoppingCart, Sun, UserRound, X } from 'lucide-react';
import { isAdminUser, useAuth } from '../auth/AuthContext';
import { useCart } from '../cart/CartContext';
import { SHOP_NAME } from '../config';
import { applyTheme, getStoredTheme, type ThemeMode } from '../theme';
import './Header.css';

const TABS = [{ label: 'Home', to: '/' }, { label: 'Products', to: '/shop' }, { label: 'Brands', to: '/brands' }, { label: 'Deals', to: '/deals' }, { label: 'Support', to: '/support' }];

export default function Header() {
  const { user, signOut } = useAuth();
  const [badge,setBadge]=useState({userId:0,count:0});
  const unread=badge.userId===user?.userId?badge.count:0;
  useEffect(()=>{
    if(!user) { setBadge({userId:0,count:0}); return; }
    let version=0;
    const refresh=async()=>{
      const request=++version;
      try {
        const rows=await listNotifications(user.userId);
        if(request===version) setBadge({userId:user.userId,count:rows.filter(n=>!n.isRead).length});
      } catch { /* Keep the last known count offline. */ }
    };
    void refresh();
    const timer=setInterval(refresh,30000);
    window.addEventListener('focus',refresh);
    window.addEventListener('notifications-changed',refresh);
    return ()=>{version++;clearInterval(timer);window.removeEventListener('focus',refresh);window.removeEventListener('notifications-changed',refresh);};
  },[user?.userId]);
  const { count } = useCart();
  const navigate = useNavigate();
  const [theme, setTheme] = useState<ThemeMode>(getStoredTheme);
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const tabs = [...TABS, ...(isAdminUser(user) ? [{ label: 'Admin', to: '/admin' }] : [])];
  if (user && [1,2,3].includes(user.roleId)) tabs.push({ label: 'Staff', to: '/operations' });

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    applyTheme(next);
    setTheme(next);
  };

  useEffect(() => {
    const closePopovers = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!profileRef.current?.contains(target)) setProfileOpen(false);
      if (!settingsRef.current?.contains(target)) setSettingsOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProfileOpen(false);
        setSettingsOpen(false);
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', closePopovers);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closePopovers);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, []);

  const closeMenu = () => setMenuOpen(false);
  const openSearch = () => navigate('/shop?focus=search');
  const handleProfile = () => {
    setSettingsOpen(false);
    setProfileOpen((open) => !open);
  };

  return <header className="header">
    <div className="header__inner">
      <div className="header__left">
        <button type="button" className="menu-toggle icon-btn" aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} aria-controls="sidebar-navigation" onClick={() => setMenuOpen((open) => !open)}>
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
        <Link to="/" className="brand" aria-label={`${SHOP_NAME} – home`}><svg className="brand__logo" width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="currentColor" /><path d="M9 12h14l-1.4 9.2a2 2 0 0 1-2 1.8h-7.2a2 2 0 0 1-2-1.8L9 12Z" fill="var(--color-on-primary)" /><path d="M12.5 12v-1.5a3.5 3.5 0 0 1 7 0V12" fill="none" stroke="var(--color-on-primary)" strokeWidth="1.8" strokeLinecap="round" /></svg><span>{SHOP_NAME}</span></Link>
      </div>

      <nav id="main-navigation" className="nav" aria-label="Main">{tabs.map((tab) => <NavLink key={tab.to} to={tab.to} end={tab.to === '/'} className={({ isActive }) => `nav__link${isActive ? ' is-active' : ''}`}>{tab.label}</NavLink>)}</nav>

      <div className="actions">
        <button type="button" className="icon-btn" aria-label="Search products" title="Search products" onClick={openSearch}><Search size={20} /></button>
        <Link to="/cart" className="icon-btn" aria-label={`Cart, ${count} items`} title="Cart"><ShoppingCart size={20} />{count > 0 && <span className="icon-btn__badge">{count}</span>}</Link>
        <div className="popover-anchor" ref={profileRef}>
          <button type="button" className="icon-btn" aria-label="Profile" aria-expanded={profileOpen} aria-haspopup="dialog" title="Profile" onClick={handleProfile}><UserRound size={20} />{unread>0 && <span className="icon-btn__badge unread-badge" title={unread+" unread notifications"}>{unread>99?"99+":unread}</span>}</button>
          {profileOpen && <div className="popover profile-popover" role="dialog" aria-label="Profile options"><strong>{user ? user.username : 'You are not signed in'}</strong>{user ? <><Link to="/profile" onClick={() => setProfileOpen(false)}>Profile</Link><Link to="/profile?tab=orders" onClick={() => setProfileOpen(false)}>Orders</Link><Link to="/notifications" onClick={() => setProfileOpen(false)}>Notifications</Link><button type="button" onClick={() => { signOut(); setProfileOpen(false); }}>Logout</button></> : <><p>Sign in to view your orders, devices and warranty.</p><Link className="btn btn--primary btn--sm" to="/auth/login" onClick={() => setProfileOpen(false)}>Sign in</Link><Link className="btn btn--ghost btn--sm" to="/auth/register" onClick={() => setProfileOpen(false)}>Create account</Link></>}</div>}
        </div>
        <div className="popover-anchor settings-anchor" ref={settingsRef}>
          <button type="button" className="icon-btn" aria-label="Settings" aria-expanded={settingsOpen} aria-haspopup="dialog" title="Settings" onClick={() => { setProfileOpen(false); setSettingsOpen((open) => !open); }}><Settings size={20} /></button>
          {settingsOpen && <div className="popover settings-popover" role="dialog" aria-label="Settings"><strong>Settings</strong><div className="setting-row"><span>Theme</span><button type="button" className="setting-toggle" onClick={toggleTheme}>{theme === 'light' ? <><Moon size={16} /> Dark</> : <><Sun size={16} /> Light</>}</button></div></div>}
        </div>
      </div>
    </div>

    {menuOpen && <><button type="button" className="sidebar-backdrop" aria-label="Close navigation menu" onClick={closeMenu} /><aside id="sidebar-navigation" className="sidebar" aria-label="Navigation menu"><div className="sidebar__header"><strong>Menu</strong><button type="button" className="icon-btn" aria-label="Close navigation menu" onClick={closeMenu}><X size={20} /></button></div><nav className="sidebar__nav">{tabs.map((tab) => <NavLink key={tab.to} to={tab.to} end={tab.to === '/'} onClick={closeMenu} className={({ isActive }) => `sidebar__link${isActive ? ' is-active' : ''}`}>{tab.label}</NavLink>)}</nav><div className="sidebar__footer"><span>Theme</span><button type="button" className="setting-toggle" onClick={toggleTheme}>{theme === 'light' ? <><Moon size={17} /> Dark</> : <><Sun size={17} /> Light</>}</button></div></aside></>}
  </header>;
}

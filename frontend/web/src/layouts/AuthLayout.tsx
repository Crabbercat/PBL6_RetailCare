import { Outlet, Link } from 'react-router-dom';
import { SHOP_NAME } from '../config';
import './AuthLayout.css';

export default function AuthLayout() {
  return <main className="auth-page"><section className="auth-brand-panel"><Link to="/" className="auth-brand"><span className="auth-brand__mark">R</span><span>{SHOP_NAME}</span></Link><div><p className="auth-brand-panel__eyebrow">RetailCare account</p><h1>Everything you need for a better shopping experience.</h1><p>Manage your profile, orders, warranties and notifications in one place.</p></div><Link to="/" className="auth-brand-panel__back">← Back to store</Link></section><section className="auth-form-panel"><div className="auth-form-wrap"><Outlet /></div></section></main>;
}

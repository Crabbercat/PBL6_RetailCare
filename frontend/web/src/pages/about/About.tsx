import { ArrowRight, Clock3, MessageCircle, PackageCheck, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import './About.css';

const supportOptions = [
  { icon: PackageCheck, title: 'Orders, returns and delivery', text: 'Review your order history and get help with an existing purchase.', action: 'View account', to: '/profile' },
  { icon: ShieldCheck, title: 'Warranty and repair', text: 'Sign in to register a device, create a repair request or track its status.', action: 'Open warranty center', to: '/assets' },
  { icon: MessageCircle, title: 'Product questions', text: 'Browse the catalog and product details before you decide what to buy.', action: 'Browse products', to: '/shop' },
];

export default function About() {
  return (
    <div className="container page support-page">
      <p className="eyebrow">RetailCare help center</p>
      <h1 className="page__title">How can we help?</h1>
      <p className="page__lead">Choose the path that matches your question. Account-specific requests require sign-in so we can show the right orders, devices and warranty records.</p>
      <section className="support-grid" aria-label="Support options">
        {supportOptions.map(({ icon: Icon, title, text, action, to }) => <article className="support-card" key={title}><Icon size={24} aria-hidden="true" /><h2>{title}</h2><p>{text}</p><Link className="text-link" to={to}>{action} <ArrowRight size={16} /></Link></article>)}
      </section>
      <section className="support-panel">
        <div><Clock3 size={22} aria-hidden="true" /><div><h2>Need to talk to the team?</h2><p>Sign in first for order and warranty support. For in-person product help, visit a RetailCare location.</p></div></div>
        <div className="support-panel__actions"><Link className="btn btn--primary" to="/auth/login">Sign in</Link><Link className="btn btn--ghost" to="/retail">Find a store</Link></div>
      </section>
    </div>
  );
}

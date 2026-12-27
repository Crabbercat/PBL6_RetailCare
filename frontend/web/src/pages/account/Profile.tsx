import {call} from '../../api/workflows';
import Sessions from './Sessions';
import { FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { createCustomer, listCustomers, listOrders, updateCustomer, type Customer, type Order } from '../../api/sales';
import { useAuth } from '../../auth/AuthContext';
const money = (value: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value);
export default function Profile() { const { user } = useAuth();
  const [contacts,setContacts]=useState<{emailVerified:boolean;verifiedPhone:string|null}>();
  useEffect(()=>{
    let current=true;
    setContacts(undefined);
    if(user) call<{emailVerified:boolean;verifiedPhone:string|null}>('identity','/auth/contacts').then(data=>{if(current)setContacts(data)}).catch(()=>{});
    return ()=>{current=false};
  },[user]); const [params] = useSearchParams(); const [customer, setCustomer] = useState<Customer | null>(null); const [orders, setOrders] = useState<Order[]>([]); const [form, setForm] = useState({ fullname: '', phone: '', address: '', email: '' }); const [message, setMessage] = useState(''); const [error, setError] = useState(''); const [saving, setSaving] = useState(false);
  useEffect(() => { if (!user) return; listCustomers().then((all) => { const found = all.find((item) => item.userId === user.userId); if (found) { setCustomer(found); setForm({ fullname: found.fullname, phone: found.phone, address: found.address ?? '', email: found.email ?? '' }); return listOrders(found.customerId); } return []; }).then(setOrders).catch((e) => setError(e instanceof Error ? e.message : 'Unable to load profile')); }, [user]);
  const save = async (event: FormEvent) => { event.preventDefault(); setError(''); setMessage(''); setSaving(true); try { const updated = customer ? await updateCustomer(customer.customerId, form) : await createCustomer(form); setCustomer(updated); setMessage(customer ? 'Profile updated successfully.' : 'Profile created successfully.'); } catch (e) { setError(e instanceof Error ? e.message : 'Unable to update profile'); } finally { setSaving(false); } };
  if (!user) return <div className="container page"><p>Please sign in to view your profile.</p><Link to="/login" className="btn btn--primary">Sign in</Link></div>;
  return <div className="container page"><h1 className="page__title">{params.get('tab') === 'orders' ? 'Orders' : 'My profile'}</h1>{params.get('setup')==='required' && !customer && <p role="alert">Account created. Complete your contact details to finish setup.</p>}{error && <p className="form-error" role="alert">{error}</p>}{params.get('tab') === 'orders' ? <section className="account-section"><h2>Order history ({orders.length})</h2>{orders.length ? orders.map((order) => <article className="order-row" key={order.orderId}><Link to={`/orders/${order.orderId}`}><strong>Order #{order.orderId}</strong></Link><span>{new Date(order.createdAt).toLocaleString('en-US')}</span><span className="status-pill">{order.status}</span><strong>{money(Number(order.totalAmount))}</strong></article>) : <p>No orders yet. <Link to="/shop">Browse products</Link></p>}</section> : <><form className="profile-form" onSubmit={save}><h2>Contact information</h2>{contacts && <p>Email: {contacts.emailVerified?'Verified':'Unverified'} · Phone: {contacts.verifiedPhone??'Unverified'}</p>}<label>Full name<input required value={form.fullname} onChange={(e) => setForm({ ...form, fullname: e.target.value })} /></label><label>Phone number<input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label><label>Address<input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label><label>Email<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label><button className="btn btn--primary" disabled={saving}>{saving ? 'Saving...' : customer ? 'Save changes' : 'Create profile'}</button>{message && <p className="form-success" role="status">{message}</p>}</form>
    <section className="account-section">
      <h2>Account verification</h2>
      <div className="account-links">
        <Link to="/auth/email">Verify email <span aria-hidden>&rsaquo;</span></Link>
        <Link to="/auth/phone">Verify phone <span aria-hidden>&rsaquo;</span></Link>
      </div>
    </section><Sessions /></>}</div>; }

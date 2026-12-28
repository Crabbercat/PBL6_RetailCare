import Purchases from './Purchases';
import {call} from '../../api/workflows';
import Sessions from './Sessions';
import { FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { createCustomer, listCustomers, listOrders, updateCustomer, type Customer, type Order } from '../../api/sales';
import { useAuth } from '../../auth/AuthContext';
export default function Profile() { const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [contacts,setContacts]=useState<{emailVerified:boolean;verifiedPhone:string|null}>();
  useEffect(()=>{
    let current=true;
    setContacts(undefined);
    if(user) call<{emailVerified:boolean;verifiedPhone:string|null}>('identity','/auth/contacts').then(data=>{if(current)setContacts(data)}).catch(()=>{});
    return ()=>{current=false};
  },[user]); const [params] = useSearchParams(); const [customer, setCustomer] = useState<Customer | null>(null); const [orders, setOrders] = useState<Order[]>([]); const [form, setForm] = useState({ fullname: '', phone: '', address: '', email: '' }); const [message, setMessage] = useState(''); const [error, setError] = useState(''); const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => { if (!user) return; listCustomers().then((all) => { const found = all.find((item) => item.userId === user.userId); if (found) { setCustomer(found); setForm({ fullname: found.fullname, phone: found.phone, address: found.address ?? '', email: found.email ?? '' }); return listOrders(found.customerId); } return []; }).then(setOrders).catch((e) => setError(e instanceof Error ? e.message : 'Unable to load profile')).finally(() => setLoading(false)); }, [user]);
  const save = async (event: FormEvent) => { event.preventDefault(); setError(''); setMessage(''); setSaving(true); try { const updated = customer ? await updateCustomer(customer.customerId, form) : await createCustomer(form); setCustomer(updated); setEditing(false); setMessage(customer ? 'Profile updated successfully.' : 'Profile created successfully.'); } catch (e) { setError(e instanceof Error ? e.message : 'Unable to update profile'); } finally { setSaving(false); } };
  const tab = params.get('tab');
  if (user && loading) return <p role="status">Loading account…</p>;
  if (user && (tab === 'purchases' || tab === 'discounts')) return <div className="container page">
    <h1 className="page__title">{tab === 'discounts' ? 'Discounts' : 'My purchases'}</h1>
    {error && <p role="alert">{error}</p>}
    <Purchases orders={orders} discounts={tab === 'discounts'} />
  </div>;
  if (!user) return <div className="container page"><p>Please sign in to view your profile.</p><Link to="/login" className="btn btn--primary">Sign in</Link></div>;
  return <div className="container page"><h1 className="page__title">{params.get('tab') === 'orders' ? 'Orders' : 'My profile'}</h1>{params.get('setup')==='required' && !customer && <p role="alert">Account created. Complete your contact details to finish setup.</p>}{error && <p className="form-error" role="alert">{error}</p>}{params.get('tab') === 'orders' ? <Purchases orders={orders} discounts={false} history/> : <>
    <section className="profile-details">
      <div className="profile-heading">
        <h2>Contact information</h2>
        {customer && !editing && <button type="button" onClick={() => {
          setForm({ fullname: customer.fullname, phone: customer.phone, email: customer.email ?? '', address: customer.address ?? '' });
          setEditing(true); setMessage('');
        }}>Edit</button>}
      </div>
      {customer && !editing ? <dl>
        <div><dt>Full name</dt><dd>{customer.fullname}</dd></div>
        <div><dt>Email</dt><dd>{customer.email || 'Not added'}</dd></div>
        <div><dt>Phone number</dt><dd>{customer.phone}</dd></div>
        <div><dt>Address</dt><dd>{customer.address || 'Not added'}</dd></div>
      </dl> : <form className="profile-form" onSubmit={save}>
        {(['fullname', 'email', 'phone', 'address'] as const).map(field => (
          <label key={field}>{({ fullname:'Full name', email:'Email', phone:'Phone number', address:'Address' })[field]}
            <input required={field === 'fullname' || field === 'phone'} type={field === 'email' ? 'email' : field === 'phone' ? 'tel' : 'text'}
              autoComplete={({fullname:'name', email:'email', phone:'tel', address:'street-address'})[field]}
              value={form[field]} onChange={e => setForm({ ...form, [field]: e.target.value })} />
          </label>
        ))}
        <div className="profile-actions">
          <button className="btn btn--primary" disabled={saving}>{saving ? 'Saving…' : customer ? 'Save changes' : 'Create profile'}</button>
          {customer && <button type="button" className="btn btn--ghost" disabled={saving} onClick={() => { setEditing(false); setError(''); }}>Cancel</button>}
        </div>
      </form>}
      {message && <p className="form-success" role="status">{message}</p>}
    </section>
    <section className="profile-details">
      <h2>Sign-in & security</h2>
      <dl>
        <div><dt>Account email</dt><dd>{user.email} {contacts?.emailVerified ? <small>Verified</small> : <Link to="/auth/email">Verify email</Link>}</dd></div>
        <div><dt>Phone verification</dt><dd>{contacts?.verifiedPhone || 'Not verified'} <Link to="/auth/phone">{contacts?.verifiedPhone ? 'Change' : 'Verify phone'}</Link></dd></div>
      </dl>
      <Sessions />
    </section>
  </>}</div>;
}

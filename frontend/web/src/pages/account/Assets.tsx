import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getWarrantyBySerial, listCustomers, listProductUnits, listWarranties, type ProductUnit, type Warranty } from '../../api/sales';
import { useAuth } from '../../auth/AuthContext';

const date = (value: string | null) => value ? new Date(value).toLocaleDateString('en-US') : '—';

export default function Assets() {
  const { user } = useAuth();
  const [units, setUnits] = useState<ProductUnit[]>([]);
  const [warranties, setWarranties] = useState<Warranty[]>([]);
  const [error, setError] = useState('');
  const [serial, setSerial] = useState('');
  const [serialWarranty, setSerialWarranty] = useState<Warranty | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [lookupSaving, setLookupSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    listCustomers().then((customers) => {
      const customer = customers.find((item) => item.userId === user.userId);
      if (!customer) throw new Error('No customer profile is linked to this account');
      return Promise.all([listProductUnits(customer.customerId), listWarranties(customer.customerId)] as const);
    }).then(([nextUnits, nextWarranties]) => {
      setUnits(nextUnits); setWarranties(nextWarranties);
    }).catch((e) => setError(e instanceof Error ? e.message : 'Unable to load assets'));
  }, [user]);

  const lookupWarranty = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = serial.trim();
    if (!value) return;
    setLookupSaving(true); setLookupError(''); setSerialWarranty(null);
    try { setSerialWarranty(await getWarrantyBySerial(value)); }
    catch (e) { setLookupError(e instanceof Error ? e.message : 'Unable to look up warranty'); }
    finally { setLookupSaving(false); }
  };

  if (!user) return <div className="container page"><p>Please sign in to view your assets.</p><Link to="/auth/login" className="btn btn--primary">Sign in</Link></div>;

  return <div className="container page">
    <h1 className="page__title">My devices &amp; warranties</h1>
    {error && <p className="form-error" role="alert">{error}</p>}
    <section className="account-section"><h2>Registered devices</h2>{units.length ? <div className="data-list">{units.map((unit) => <article className="data-row" key={unit.unitId}><div><strong>{unit.serialNumber}</strong><small>Order item #{unit.orderItemId} · Sold {date(unit.soldAt)}</small></div><span className="status-pill">{unit.status}</span></article>)}</div> : <p>No registered devices.</p>}</section>
    <section className="account-section"><h2>Look up warranty by serial</h2><form className="inline-form" onSubmit={lookupWarranty}><label htmlFor="asset-serial">Serial number</label><input id="asset-serial" value={serial} onChange={(event) => setSerial(event.target.value)} placeholder="Enter serial number" /><button className="btn btn--secondary" type="submit" disabled={lookupSaving || !serial.trim()}>{lookupSaving ? 'Checking…' : 'Check warranty'}</button></form>{lookupError && <p className="form-error" role="alert">{lookupError}</p>}{serialWarranty && <p role="status">{serialWarranty.type || 'Standard warranty'} · {serialWarranty.status} · {date(serialWarranty.startDate)} – {date(serialWarranty.endDate)}</p>}</section>
    <section className="account-section"><h2>Warranties</h2>{warranties.length ? <div className="data-list">{warranties.map((warranty) => <article className="data-row" key={warranty.warrantyId}><div><strong>{warranty.type || 'Standard warranty'}</strong><small>Device #{warranty.unitId} · {date(warranty.startDate)} – {date(warranty.endDate)}</small></div><span className="status-pill">{warranty.status}</span></article>)}</div> : <p>No warranties found.</p>}</section>
  </div>;
}

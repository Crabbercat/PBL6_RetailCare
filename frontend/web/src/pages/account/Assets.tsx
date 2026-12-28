import { StaffTable as AccountTable, StatusBadge } from '../admin/StaffTable';
import { AccountProduct, useCatalogIndex } from './Purchases';
import { accountTime } from './accountTime';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getWarrantyBySerial, listCustomers, listProductUnits, listWarranties, type ProductUnit, type Warranty } from '../../api/sales';
import { useAuth } from '../../auth/AuthContext';

const date = accountTime;

export default function Assets() {
  const catalog = useCatalogIndex();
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
    <section className="account-section"><h2>Registered devices</h2>{units.length ? <AccountTable columns={['Device','Serial','Sold','Status','Actions']}>
      {units.map(unit=><tr key={unit.unitId}>
        <td><AccountProduct product={catalog.get(unit.variantId??-1)} fallback={'Device #'+unit.unitId}/><small>Order item #{unit.orderItemId}</small></td>
        <td>{unit.serialNumber}</td><td>{date(unit.soldAt)}</td><td><StatusBadge value={unit.status}/></td>
        <td>{unit.variantId && <Link className="btn btn--ghost" to={'/repair?unit='+unit.unitId}>Request repair</Link>}</td>
      </tr>)}
    </AccountTable> : <p>No registered devices.</p>}</section>
    <section className="account-section"><h2>Look up warranty by serial</h2><form className="inline-form" onSubmit={lookupWarranty}><label htmlFor="asset-serial">Serial number</label><input id="asset-serial" value={serial} onChange={(event) => setSerial(event.target.value)} placeholder="Enter serial number" /><button className="btn btn--primary" type="submit" disabled={lookupSaving || !serial.trim()}>{lookupSaving ? 'Checking…' : 'Check warranty'}</button></form>{lookupError && <p className="form-error" role="alert">{lookupError}</p>}{serialWarranty && <div role="status"><AccountProduct product={catalog.get(units.find(u=>u.unitId===serialWarranty.unitId)?.variantId??-1)} fallback={'Device #'+serialWarranty.unitId}/>{serialWarranty.type || 'Standard warranty'} · {serialWarranty.status} · {date(serialWarranty.startDate)} – {date(serialWarranty.endDate)}</div>}</section>
    <section className="account-section"><h2>Warranties</h2>{warranties.length ? <AccountTable columns={['Device','Warranty','Starts','Ends','Status']}>
      {warranties.map(w=>{
        const unit=units.find(u=>u.unitId===w.unitId);
        return <tr key={w.warrantyId}>
          <td><AccountProduct product={catalog.get(unit?.variantId??-1)} fallback={'Device #'+w.unitId}/><small>{unit?.serialNumber}</small></td>
          <td>{w.type || 'Standard warranty'}</td><td>{date(w.startDate)}</td><td>{date(w.endDate)}</td><td><StatusBadge value={w.status}/></td>
        </tr>;
      })}
    </AccountTable> : <p>No warranties found.</p>}</section>
  </div>;
}

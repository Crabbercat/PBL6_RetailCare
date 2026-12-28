import { StatusBadge, StaffTable } from '../admin/StaffTable';
import { useEffect, useState, type FormEvent } from 'react';
import { call } from '../../api/workflows';
import { accountTime } from '../account/accountTime';

type Product = {product_id:number; name:string; status:string; brand:string};
type Deal = Product & {id:number; percent:number; variants:number; start_at:string; end_at:string; scheduled:boolean};
const path='/admin/product-deals';
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date());

export default function ProductDeals() {
  const [products,setProducts]=useState<Product[]>([]);
  const [rows,setRows]=useState<Deal[]>([]);
  const [filter,setFilter]=useState('');
  const [stage,setStage]=useState('');
  const [query,setQuery]=useState('');
  const [start,setStart]=useState(today);
  const [busy,setBusy]=useState(true);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const [revision,refresh]=useState(0);
  useEffect(()=>{
    let current=true;
    setBusy(true);
    setError('');
    Promise.all([call<Product[]>('catalog','/products'),call<Deal[]>('catalog',path)])
      .then(([items,deals])=>{
        if(!current) return;
        setProducts(items.filter(p=>p.status==='ACTIVE').sort((a,b)=>a.name.localeCompare(b.name)));
        setRows(deals);
      }).catch(e=>{if(current)setError(e.message);})
      .finally(()=>{if(current)setBusy(false);});
    return ()=>{current=false;};
  },[revision]);

  async function save(deal?:Deal, data?:object) {
    if(busy || (deal && !window.confirm((deal.scheduled?'Cancel':'Stop')+' discount for '+deal.name+'?'))) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const count=await call<number>('catalog',deal?path+'/'+deal.id:path,deal?'DELETE':'POST',data);
      setNotice((deal?'Discount removed':'Discount saved')+' for '+count+' variants.');
      refresh(n=>n+1);
    } catch(e) {setError((e as Error).message);setBusy(false);}
  }
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    void save(undefined,{productId:Number(form.get('product')),percent:Number(form.get('percent')),starts:start,ends:form.get('ends')});
  }
  const visible=products.filter(p=>(p.brand+' '+p.name+' #'+p.product_id).toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <form className="profile-form" onSubmit={submit}>
      <h2>New product discount</h2>
      <p>Applies to all active variants through the end date (GMT+7). Each variant needs a regular price and no overlapping promotion.</p>
      <label>Find product<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Brand, name or #ID"/></label>
      <label>Product<select key={query} required name="product" defaultValue="">
        <option value="">{visible.length?'Choose product':'No matches'}</option>
        {visible.map(p=><option key={p.product_id} value={p.product_id}>{p.name} · #{p.product_id}</option>)}
      </select></label>
      <label>Discount (%)<input required name="percent" type="number" min="1" max="99"/></label>
      <label>Start date<input required type="date" min={today()} value={start} onChange={e=>setStart(e.target.value)}/></label>
      <label>End date<input required name="ends" type="date" min={start}/></label>
      <button disabled={busy || !visible.length} className="btn btn--primary">Create discount</button>
    </form>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    <div className="ops-heading"><h2>Active & scheduled discounts</h2>
      <button className="btn btn--ghost" disabled={busy} onClick={()=>refresh(n=>n+1)}>Refresh</button></div>
    {busy ? <p role="status">Loading…</p> : !error && !rows.length && <p>No discounts.</p>}
    <div className="ops-tools">
      <input type="search" aria-label="Search discounts" placeholder="Product name or ID" value={filter} onChange={e=>setFilter(e.target.value)}/>
      <select value={stage} aria-label="Discount status" onChange={e=>setStage(e.target.value)}><option value="">All statuses</option><option value="active">Active</option><option value="scheduled">Scheduled</option></select>
    </div>
    <StaffTable key={JSON.stringify([filter,stage])} columns={['Product','Variants','Discount','Starts','Ends','Status','Actions']}>
    {rows.filter(d=>(!stage || (d.scheduled?'scheduled':'active')===stage) && (d.name+' #'+d.product_id).toLowerCase().includes(filter.trim().toLowerCase())).map(d=><tr key={d.id}>
      <td>{d.name}<small>#{d.product_id}</small></td><td>{d.variants}</td><td>{d.percent}%</td>
      <td>{accountTime(d.start_at)}</td><td>{accountTime(d.end_at)}</td><td><StatusBadge value={d.scheduled?'Scheduled':'Active'}/></td><td>
      <button disabled={busy} className="btn" data-tone="danger" onClick={()=>void save(d)}>{d.scheduled?'Cancel discount':'Stop discount'}</button>
    </td></tr>)}</StaffTable>
  </>;
}

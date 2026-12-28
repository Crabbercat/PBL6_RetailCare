import { StatusBadge, StaffTable } from '../admin/StaffTable';
import { accountTime } from '../account/accountTime';
import { Link } from 'react-router-dom';
import { useEffect, useState, type FormEvent } from 'react';
import { call } from '../../api/workflows';
import ProductDeals from './ProductDeals';
import { useAuth } from '../../auth/AuthContext';

type Kind = 'offers' | 'brands' | 'stores';
type Entry = {
  id:number; name:string; description:string; hours:string; active:boolean;
  code:string; mode:string; amount:number; minimum:number; quota:number;
  used:number; starts:string; ends:string;
};
const titles = {offers:'Deals', brands:'Brands', stores:'Retail locations'};
const money = (n:number) => Number(n).toLocaleString('vi-VN')+' ₫';

export default function Directory({kind,manage=false,account=false,children}:{kind:Kind;account?:boolean;manage?:boolean;children?:React.ReactNode}) {
  const {user}=useAuth();
  const [feedback,setFeedback]=useState('');
  async function copy(code:string){
    try { await navigator.clipboard.writeText(code); setFeedback('Copied '+code); }
    catch { setFeedback('Copy this code manually: '+code); }
  }
  const [search,setSearch]=useState('');
  const [visibility,setVisibility]=useState('');
  async function toggle(row:Entry){
    setBusy(true);setError('');
    try {
      await call('sales',path+'/'+row.id+'/visibility','PATCH',{active:!row.active});
      if(edit?.id===row.id)setEdit(undefined);
      refresh(v=>v+1);
    } catch(e){setError((e as Error).message);setBusy(false)}
  }
  const [rows,setRows]=useState<Entry[]>([]);
  const [edit,setEdit]=useState<Entry>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(true);
  const path='/directory/'+(manage?'manage/':'')+kind;
  const [revision,refresh]=useState(0);
  useEffect(()=>{
    let current=true;
    setBusy(true);
    call<Entry[]>('sales',path).then(data=>{if(current)setRows(data)})
      .catch(e=>{if(current)setError(e.message)})
      .finally(()=>{if(current)setBusy(false)});
    return ()=>{current=false};
  },[path,revision]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget;
    const data=Object.fromEntries(new FormData(form));
    setError(''); setBusy(true);
    try {
      await call('sales',path,'POST',{...data,id:edit?.id,active:data.active==='on'});
      setEdit(undefined); form.reset(); refresh(v=>v+1);
    } catch(e) {setError((e as Error).message); setBusy(false)}
  }
  return <div className={manage?'':'container page'}>
    <h1 className="page__title">{titles[kind]}</h1>
    {children}
    {children && rows.length > 0 && <h2>Coupons</h2>}
    {error && <p role="alert" className="form-error">{error}</p>}
    {manage && <form key={edit?.id??'new'} className="profile-form" onSubmit={submit}>
      <label>Name<input required name="name" maxLength={120} defaultValue={edit?.name}/></label>
      <label>{kind==='stores'?'Address':'Description'}<input required={kind==='stores'} name="description" maxLength={500} defaultValue={edit?.description}/></label>
      {kind==='stores' && <label>Opening hours<input required name="hours" maxLength={200} defaultValue={edit?.hours}/></label>}
      {kind==='offers' && <>
        <label>Coupon / voucher code<input name="code" required pattern="[A-Za-z0-9_\-]{1,40}" readOnly={!!edit} defaultValue={edit?.code}/></label>
        <label>Discount type<select name="mode" defaultValue={edit?.mode}><option value="PERCENT">Percentage</option><option value="FIXED">Fixed amount (VND)</option></select></label>
        <label>Discount<input required type="number" min="0.01" step="0.01" name="amount" defaultValue={edit?.amount}/></label>
        <label>Minimum order (VND)<input required type="number" min="0" name="minimum" defaultValue={edit?.minimum??0}/></label>
        <label>Total uses allowed<input required type="number" min="1" name="quota" defaultValue={edit?.quota}/></label>
        <label>Start date<input type="date" required name="starts" defaultValue={edit?.starts}/></label>
        <label>End date<input type="date" required name="ends" defaultValue={edit?.ends}/></label>
      </>}
      <label><input type="checkbox" name="active" defaultChecked={edit?.active??true}/> Published</label>
      <button className="btn btn--primary" disabled={busy}>{edit?'Save changes':'Create'}</button>
      {edit && <button type="button" className="btn btn--ghost" onClick={()=>setEdit(undefined)}>Cancel</button>}
    </form>}
    {busy ? <p role="status">Loading…</p> : !children && !rows.length && !error && <p>No listings available.</p>}
    {manage && <div className="ops-tools"><input type="search" aria-label="Search directory" placeholder="Name, description or code" value={search} onChange={e=>setSearch(e.target.value)}/>
      <select aria-label="Visibility" value={visibility} onChange={e=>setVisibility(e.target.value)}><option value="">All listings</option><option value="true">Published</option><option value="false">Hidden</option></select></div>}
    {feedback && <p role="status">{feedback}</p>}
    {account ? <StaffTable columns={['Offer','Code','Discount','Minimum','Valid dates','Usage','Actions']}>
      {rows.map(r=><tr key={r.id}><td>{r.name}<small>{r.description}</small></td><td>{r.code}</td>
        <td>{r.mode==='PERCENT'?r.amount+'%':money(r.amount)}</td><td>{money(r.minimum)}</td><td>{r.starts} – {r.ends}</td>
        <td>{r.used!=null && r.quota!=null ? <>{r.used} / {r.quota}<small>{Math.max(0,r.quota-r.used)} left</small></>:'Unavailable'}</td>
        <td><div className="staff-actions"><button className="btn btn--ghost" onClick={()=>copy(r.code)}>Copy</button>
          <Link className="btn btn--primary" to="/checkout" onClick={()=>sessionStorage.setItem('retailcare.coupon.'+user?.userId,r.code)}>Use now</Link></div></td></tr>)}
    </StaffTable> : manage ? <StaffTable key={JSON.stringify([search,visibility])} columns={['Name','Description',...(kind==='offers'?['Discount','Minimum','Period','Usage']:kind==='stores'?['Opening hours']:[]),'Status','Actions']}>
      {rows.filter(r=>(!visibility || String(r.active)===visibility) && [r.name,r.description,r.code,r.hours].join(' ').toLowerCase().includes(search.trim().toLowerCase())).map(r=><tr key={r.id}><td>{r.name}</td><td>{r.description}</td>
        {kind==='stores' && <td>{r.hours}</td>}
        {kind==='offers' && <><td>{r.mode==='PERCENT'?r.amount+'%':money(r.amount)}<small>{r.code}</small></td>
          <td>{money(r.minimum)}</td><td>{r.starts} – {r.ends}</td><td>{r.used} / {r.quota}</td></>}
        <td><StatusBadge value={r.active?'Published':'Hidden'}/></td>
        <td><button className="btn btn--ghost" disabled={busy} onClick={()=>{setEdit(r);window.scrollTo(0,0)}}>Edit</button> <button className="btn" data-tone={r.active?'warning':'positive'} disabled={busy} onClick={()=>toggle(r)}>{r.active?'Hide':'Publish'}</button></td>
      </tr>)}
    </StaffTable> : <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,290px),1fr))',gap:20,marginTop:24}}>
      {rows.map(r=><article key={r.id} style={{background:'var(--surface, #f5f5f7)',borderRadius:20,padding:24,overflowWrap:'anywhere'}}>
        <h2>{r.name}</h2>
        {kind==='brands' && !manage && <Link to={'/shop?brand='+encodeURIComponent(r.name)}>View products</Link>}<p>{r.description}</p>
        {kind==='stores' && <p>Opening hours: {r.hours}</p>}
        {kind==='offers' && <>
          <strong>{r.mode==='PERCENT'?r.amount+'%':money(r.amount)} off · {r.code}</strong>
          <p>Minimum order: {money(r.minimum)}</p><p>{r.starts} – {r.ends}</p>
        </>}
      </article>)}
    </div>}
  </div>
}

export function DirectoryAdmin() {
  const [kind,setKind]=useState<Kind>('offers');
  const [discount,setDiscount]=useState(true);
  const {user}=useAuth();
  if(user?.roleId!==1) return null;
  return <><label>Manage <select value={kind} onChange={e=>setKind(e.target.value as Kind)}>
    <option value="offers">Deals</option><option value="brands">Brands</option><option value="stores">Stores</option>
  </select></label>
  {kind==='offers' && <nav className="ops-tabs" aria-label="Deal type">
    <button aria-current={discount?'page':undefined} onClick={()=>setDiscount(true)}>Product Discount</button>
    <button aria-current={!discount?'page':undefined} onClick={()=>setDiscount(false)}>Coupon / Voucher</button>
  </nav>}
  {kind==='offers' && discount ? <ProductDeals/> : <Directory key={kind} kind={kind} manage/>}</>
}

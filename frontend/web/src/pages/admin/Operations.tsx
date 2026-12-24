import { DirectoryAdmin } from '../catalog/Directory';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { call } from '../../api/workflows';
import { completeRepair, listServiceRequests, recordDiagnosis, updateRepairStatus, type RepairStatus, type ServiceRequest } from '../../api/repair';
import CaseActivityPanel from '../account/CaseActivityPanel';
import type { PaymentCase } from '../../api/sales';
import '../account/Account.css';

type Row = Record<string,string|number>;
type Receipt = {order:Row; items:Row[]; history:Row[]};
const sections = ['Repairs','Cases','Receiving','Access','Directory'];
export default function Operations() {
  const {user} = useAuth();
  const [section,setSection] = useState('Repairs');
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [repairs,setRepairs] = useState<ServiceRequest[]>([]);
  const [cases,setCases] = useState<PaymentCase[]>([]);
  const [orders,setOrders] = useState<Row[]>([]);
  const [receipt,setReceipt] = useState<Receipt>();
  const [users,setUsers] = useState<Row[]>([]);
  const [roles,setRoles] = useState<Row[]>([]);
  const [permissions,setPermissions] = useState<Row[]>([]);
  const [assigned,setAssigned] = useState<Row[]>([]);
  const [role,setRole] = useState('');
  const [operations,setOperations] = useState<Record<number,Row[]>>({});
  const admin=user?.roleId===1;
  async function reload(tab:string) {
    if(tab==='Repairs') setRepairs(await listServiceRequests());
    if(tab==='Cases') setCases(await call<PaymentCase[]>('sales','/payment-cases'));
    if(tab==='Receiving') setOrders(await call<Row[]>('catalog','/procurement/purchase-orders'));
    if(tab==='Access') {
      setUsers(await call<Row[]>('identity','/users'));
      setRoles(await call<Row[]>('identity','/roles'));
      setPermissions(await call<Row[]>('identity','/permissions'));
    }
  }
  async function run(task:()=>Promise<unknown>, refresh=false) {
    setBusy(true); setNotice('');
    try { await task(); if(refresh) { await reload(section); setNotice('Changes saved.'); } }
    catch(e) {setNotice((e as Error).message);}
    finally {setBusy(false);}
  }
  useEffect(()=>{if(user && [1,2,3].includes(user.roleId)) void run(()=>reload(section));},[section]);
  if(!user || ![1,2,3].includes(user.roleId)) return <p>Staff access required.</p>;
  const actor=user.userId;
  function repair(e:FormEvent<HTMLFormElement>,id:number) {
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    const action=String(f.get('action')), note=String(f.get('note')).trim();
    void run(()=>{
      if(action==='DIAGNOSIS') return recordDiagnosis(id,actor,note,f.get('type')==='WARRANTY'?'WARRANTY':'REPAIR',Number(f.get('cost')));
      if(action==='COMPLETED') return completeRepair(id,actor,note);
      return updateRepairStatus(id,actor,action as RepairStatus,note);
    },true);
  }
  function receive(id:number, data?:object) {
    void run(async()=>{setReceipt(await call<Receipt>('catalog','/admin/receiving/'+id,data?'POST':'GET',data));},!!data);
  }
  function sync(id:number,retry=false) {
    void run(async()=>{
      const rows=await call<Row[]>('sales','/payment-cases/'+id+'/inventory-operations'+(retry?'/retry':''),retry?'POST':'GET');
      setOperations(old=>({...old,[id]:rows}));
    });
  }
  function access(path:string,method:string,data?:object) {
    void run(async()=>{
      await call('identity',path,method,data);
      if(method==='DELETE' && path==='/roles/'+role){setRole('');setAssigned([]);}else if(role) setAssigned(await call<Row[]>('identity','/roles/'+role+'/permissions'));
    },true);
  }
  return <div className="account-area"><div className="container page"><div className="account-content">
    <h1 className="page__title">Staff workspace</h1>
    <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{sections.slice(0,admin?5:2).map(tab=>
      <button key={tab} disabled={busy} className={'btn '+(tab===section?'btn--primary':'btn--ghost')} onClick={()=>setSection(tab)}>{tab}</button>)}</div>
    {busy && <p role="status">Working…</p>}{notice && <p role="alert">{notice}</p>}
    {section==='Repairs' && <>
      {!busy && !repairs.length && <p>No repair requests.</p>}
      {repairs.flatMap(r=>r.items.map(item=><form key={item.repairId} className="profile-form" onSubmit={e=>repair(e,item.repairId)}>
        <h2>Repair #{item.repairId} · {item.status}</h2><p>{r.description} · {item.condition}</p>
        <label>Next action<select name="action">{['DIAGNOSING','DIAGNOSIS','REPAIRING','UNREPAIRABLE','COMPLETED','RETURNED','CANCELLED'].map(a=><option key={a} value={a}>{a==='DIAGNOSING'?'Take job':a}</option>)}</select></label>
        <label>Diagnosis type<select name="type"><option>WARRANTY</option><option>REPAIR</option></select></label>
        <label>Quoted cost<input name="cost" type="number" min="0" defaultValue="0"/></label>
        <label>Diagnosis, result or note<input name="note" required/></label>
        <button disabled={busy} className="btn btn--primary">Update repair</button>
      </form>))}
    </>}
    {section==='Cases' && cases.map(c=><section key={c.caseId} className="account-section">
      <h2>#{c.caseId} · {c.type} · {c.status}</h2><p>Order #{c.orderId} · {c.amount} · {c.reason}</p>
      <CaseActivityPanel id={c.caseId} staff open={['REQUESTED','PENDING'].includes(c.status)}/>
      {['REQUESTED','PENDING'].includes(c.status) && <form className="inline-form" onSubmit={e=>{
        e.preventDefault();const f=new FormData(e.currentTarget);
        void run(()=>call('sales','/payment-cases/'+c.caseId+'/approval','PATCH',{approved:f.get('decision')==='Approve',decisionReason:f.get('reason')}),true);
      }}><input name="reason" aria-label="Decision reason" placeholder="Decision reason" required/>
      <select name="decision" aria-label="Decision"><option>Reject</option><option>Approve</option></select><button disabled={busy} className="btn btn--primary">Save decision</button></form>}
      <button disabled={busy} className="btn btn--ghost" onClick={()=>sync(c.caseId)}>Check inventory sync</button>
      {operations[c.caseId]?.map(o=><p key={o.operationId}>#{o.operationId} · {o.status} · {o.lastError}</p>)}
      {operations[c.caseId]?.length===0 && <p>No inventory operations.</p>}
      {c.status==='APPROVED' && !!operations[c.caseId]?.length && <button disabled={busy} className="btn btn--ghost" onClick={()=>sync(c.caseId,true)}>Retry inventory sync</button>}
    </section>)}
    {section==='Receiving' && admin && <section className="account-section">
      <h2>Purchase orders</h2>
      <details><summary>New purchase order</summary>
        <form className="profile-form" onSubmit={e=>{
          e.preventDefault(); const form=e.currentTarget; const f=new FormData(form);
          void run(async()=>{
            await call('catalog','/procurement/purchase-orders','POST',{supplierId:Number(f.get('supplier')),createdBy:actor,
              items:[{variantId:Number(f.get('variant')),quantity:Number(f.get('quantity')),unitPrice:Number(f.get('price'))}]});
            form.reset();
          },true);
        }}>
          <label>Supplier ID<input name="supplier" required type="number" min="1"/></label>
          <label>Variant ID<input name="variant" required type="number" min="1"/></label>
          <label>Quantity<input name="quantity" required type="number" min="1"/></label>
          <label>Unit price<input name="price" required type="number" min="0.01" step="0.01"/></label>
          <button disabled={busy} className="btn btn--primary">Create draft</button>
        </form>
      </details>
      <select aria-label="Purchase order" disabled={busy} value={receipt?.order.purchase_order_id??''} onChange={e=>receive(Number(e.target.value))}>
        <option disabled value="">Select a purchase order</option>{orders.map(o=><option key={o.purchase_order_id} value={o.purchase_order_id}>#{o.purchase_order_id} · {o.status}</option>)}
      </select>
      {receipt && <>
        {({'DRAFT':['SUBMIT'],'SUBMITTED':['APPROVE','REJECT']}[String(receipt.order.status)]??[]).map(action=>
          <button className="btn btn--ghost" disabled={busy} key={action} onClick={()=>receive(Number(receipt.order.purchase_order_id),{action})}>{action}</button>)}
        {receipt.items.map(item=><form key={receipt.order.purchase_order_id+':'+item.variant_id} className="profile-form" onSubmit={e=>{
          e.preventDefault();const f=new FormData(e.currentTarget);
          receive(Number(receipt.order.purchase_order_id),{action:'RECEIVE',variantId:item.variant_id,warehouseId:Number(f.get('warehouse')),quantity:Number(f.get('quantity')),receiptKey:f.get('receipt')});
        }}><h2>Variant #{item.variant_id} · {item.received}/{item.ordered} received</h2>
          {['APPROVED','PARTIAL'].includes(String(receipt.order.status)) && Number(item.received)<Number(item.ordered) && <>
            <label>Warehouse ID<input type="number" min="1" required name="warehouse"/></label>
            <label>Quantity<input type="number" min="1" max={Number(item.ordered)-Number(item.received)} required name="quantity"/></label>
            <label>Unique receipt line reference<input name="receipt" required maxLength={100}/></label>
            <button disabled={busy} className="btn btn--primary">Receive stock</button></>}
        </form>)}
        {receipt.history.map(h=><p key={h.id}>{h.created_at} · User #{h.actor_id} · {h.action} {h.quantity} {h.variant_id && '× variant #'+h.variant_id}</p>)}
      </>}
    </section>}
    {section==='Directory' && admin && <DirectoryAdmin/>}
    {section==='Access' && admin && <>
      <section className="account-section"><h2>Users</h2>
        <form className="profile-form" onSubmit={e=>{
          e.preventDefault();
          const form=e.currentTarget;
          const data=new FormData(form);
          const message=String(data.get('message')).trim();
          if(message && window.confirm('Send notification to the selected user?')){
            void run(async()=>{await call('identity','/users/'+data.get('recipient')+'/notifications','POST',{message});form.reset()});
          }
        }}>
          <label>Recipient<select required defaultValue="" name="recipient"><option disabled value="">Choose user</option>{users.map(u=><option key={u.userId} value={u.userId}>{u.username}</option>)}</select></label>
          <label>Notification<textarea required name="message"/></label>
          <button className="btn btn--primary" disabled={busy}>Send notification</button>
        </form>{users.map(u=><p key={u.userId}>{u.username} · {u.email} · Role #{u.roleId}</p>)}
        <form className="profile-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);access('/users','POST',{username:f.get('username'),email:f.get('email'),password:f.get('password'),roleId:Number(f.get('role'))});e.currentTarget.reset();}}>
          <label>Username<input name="username" required/></label><label>Email<input name="email" type="email" required/></label>
          <label>Password<input name="password" type="password" required minLength={8}/></label>
          <label>Role<select name="role" required defaultValue=""><option disabled value="">Choose role</option>{roles.map(r=><option key={r.roleId} value={r.roleId}>{r.roleName}</option>)}</select></label>
          <button disabled={busy} className="btn btn--primary">Create user</button>
        </form>
      </section>
      <section className="account-section"><h2>Roles & permissions</h2>
        {['role','permission'].map(k=><form className="inline-form" key={k} onSubmit={e=>{e.preventDefault();access('/'+k+'s','POST',{[k+'Name']:new FormData(e.currentTarget).get('name')});}}>
          <input name="name" required placeholder={'New '+k+' name'} aria-label={k+' name'}/><button disabled={busy} className="btn btn--ghost">Create {k}</button></form>)}
        {(['role','permission'] as const).map(kind=><details key={kind}>
          <summary>Manage {kind}s</summary>
          {(kind==='role'?roles:permissions).map(row=>{
            const id=row[kind+'Id'], field=kind+'Name', path='/'+kind+'s/'+id;
            return <form key={id+':'+row[field]} className="inline-form" onSubmit={e=>{
              e.preventDefault();
              const value=String(new FormData(e.currentTarget).get('name')).trim();
              if(value) access(path,'PUT',{[field]:value});
            }}>
              <input required aria-label={kind+' #'+id} name="name" defaultValue={row[field]}/>
              <button className="btn btn--ghost" disabled={busy}>Save</button>
              <button type="button" className="btn btn--ghost" disabled={busy} onClick={()=>{
                if(window.confirm('Delete '+kind+' '+row[field]+'?')) access(path,'DELETE');
              }}>Delete</button>
            </form>
          })}
        </details>)}
        <select aria-label="Edit role permissions" disabled={busy} value={role} onChange={e=>{const id=e.target.value;setRole('');setAssigned([]);void run(async()=>{setAssigned(await call<Row[]>('identity','/roles/'+id+'/permissions'));setRole(id);});}}>
          <option value="" disabled>Choose a role</option>{roles.map(r=><option key={r.roleId} value={r.roleId}>{r.roleName}</option>)}</select>
        {role && permissions.map(p=>{const has=assigned.some(a=>a.permissionId===p.permissionId);return <button key={p.permissionId} className="btn btn--ghost" disabled={busy} onClick={()=>access('/roles/'+role+'/permissions/'+p.permissionId,has?'DELETE':'PUT')}>{has?'Remove':'Grant'} · {p.permissionName}</button>})}
      </section>
    </>}
  </div></div></div>;
}
